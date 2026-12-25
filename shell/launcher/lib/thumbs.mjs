#!/usr/bin/env node
// A grid's thumbnails (47b2, docs/agents/launcher-extensions.md): one small PNG per picture, made
// apart from the backend's answer, which never waits for one. A command with `thumbnails` has a
// store, <cache>/thumbs/<ext>-<cmd>/:
//   box.json            { width, height, folder }: the one size its thumbnails have (it only grows)
//   <hash>.png          the thumbnail; the hash is of the picture's path, size and mtime
//   <hash>.src          a link to the picture: tells whether the thumbnail is still of use
// thumbs.mjs serve <store> <width>x<height> [<folder>]   the shell (LauncherThumbs) writes a line
//   per request, { "pictures": [paths, the wanted order] } or { "first": [paths] } (what is on
//   screen now); answers a line per picture, { "p": path, "t": thumbnail or "" (can't be made) }.
//   Ends a few seconds after the last one, at once when its stdin closes (the shell is gone).
// thumbs.mjs add <picture>   a picture just saved: its thumbnail in every store that lists its
//   folder (`nagi capture`). Both clean what is of no use when they are done.
// Env: NAGI_THUMBNAIL_DIR (the launcher's cache folder), NAGI_THUMBS_IDLE (tests, ms)

import { readdirSync, statSync, lstatSync, readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync, symlinkSync, readlinkSync, realpathSync } from "node:fs"
import { join, dirname } from "node:path"
import { createHash } from "node:crypto"
import { spawn, spawnSync } from "node:child_process"
import { availableParallelism } from "node:os"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import * as paths from "./paths.mjs"

const DAY = 86400000

function root() {
  return join(paths.cacheDir("launcher", "NAGI_THUMBNAIL_DIR"), "thumbs")
}

function readBox(dir) {
  try {
    const b = JSON.parse(readFileSync(join(dir, "box.json"), "utf8"))
    return b.width > 0 && b.height > 0 ? b : null
  } catch {
    return null
  }
}

// a store to read: { dir, box } (box null: nothing was made yet)
export function peek(name) {
  const dir = join(root(), String(name || "").replace(/[^a-z0-9-]/g, "_"))
  return { dir, box: readBox(dir) }
}

// a store to write, for tiles of this size. One size: what is there serves a smaller tile (another
// monitor); a bigger one makes them all again
export function open(name, size, folder) {
  const s = peek(name)
  const fits = s.box && s.box.width >= size.width && s.box.height >= size.height
  if (fits && s.box.folder === (folder || s.box.folder)) return s
  if (!fits) rmSync(s.dir, { recursive: true, force: true })
  mkdirSync(s.dir, { recursive: true })
  s.box = { width: fits ? s.box.width : size.width, height: fits ? s.box.height : size.height, folder: folder || "" }
  const tmp = join(s.dir, "box." + process.pid + ".tmp")
  writeFileSync(tmp, JSON.stringify(s.box) + "\n")
  renameSync(tmp, join(s.dir, "box.json"))
  return s
}

function pathOf(store, file) {
  const h = createHash("sha1").update(file.path + "\0" + file.size + "\0" + Math.round(file.mtime)).digest("hex")
  return join(store.dir, h + ".png")
}

function stat(path) {
  try {
    const st = statSync(path)
    return st.isFile() ? { path, size: st.size, mtime: st.mtimeMs } : null
  } catch {
    return null
  }
}

// the thumbnail a picture ({ path, size, mtime }) has already, "" none
export function ready(store, file) {
  if (!store.box) return ""
  const t = pathOf(store, file)
  return existsSync(t) ? t : ""
}

let tool
function maker() {
  if (tool === undefined)
    tool = ["vipsthumbnail", "magick", "convert"].find(t => spawnSync("sh", ["-c", `command -v ${t}`], { stdio: "ignore" }).status === 0) || ""
  return tool
}

// → the thumbnail's path, "" when the picture can't be read, the picture itself without a tool
export async function make(store, path) {
  const file = stat(path)
  if (!file) return ""
  const out = pathOf(store, file)
  if (existsSync(out)) return out
  const t = maker()
  if (t === "") return path
  const box = store.box.width + "x" + store.box.height + ">"
  const tmp = out + "." + process.pid + ".tmp.png"
  const args = t === "vipsthumbnail" ? [path, "--size", box, "-o", tmp + "[strip]"] : [path + "[0]", "-thumbnail", box, "-strip", tmp]
  const ok = await new Promise(res => {
    const p = spawn(t, args, { stdio: "ignore", timeout: 20000 })
    p.on("error", () => res(false))
    p.on("close", c => res(c === 0))
  })
  try {
    if (!ok) throw new Error("not made")
    const src = out.slice(0, -4) + ".src"
    rmSync(src, { force: true })
    symlinkSync(path, src)
    renameSync(tmp, out)
    return out
  } catch {
    rmSync(tmp, { force: true })
    return ""
  }
}

// what is of no use any more: the picture is gone or has changed; what a killed run left; the
// folders of before 47b2 (thumbs/<2 hex>/). A folder that is away (a disk) keeps its own for 30 days
export function clean(store, now = Date.now()) {
  let names = []
  try { names = readdirSync(store.dir) } catch {}
  for (const n of names) {
    const file = join(store.dir, n)
    try {
      if (/\.tmp(\.png)?$/.test(n)) {
        if (now - lstatSync(file).mtimeMs > 600000) rmSync(file, { force: true })
        continue
      }
      if (!n.endsWith(".png")) continue
      const src = file.slice(0, -4) + ".src"
      let picture = ""
      try { picture = readlinkSync(src) } catch {}
      const there = picture === "" ? null : stat(picture)
      if (there && pathOf(store, there) === file) continue
      if (picture !== "" && !existsSync(dirname(picture)) && now - lstatSync(file).mtimeMs < 30 * DAY) continue
      rmSync(file, { force: true })
      rmSync(src, { force: true })
    } catch {}
  }
  try {
    for (const n of readdirSync(root())) if (/^[0-9a-f]{2}$/.test(n)) rmSync(join(root(), n), { recursive: true, force: true })
  } catch {}
}

function serve(name, size, folder) {
  const store = open(name, size, folder)
  const parallel = Math.max(1, Math.min(6, availableParallelism() >> 1))
  const idle = Number(process.env.NAGI_THUMBS_IDLE) || 4000
  let queue = []
  const seen = new Set()
  let running = 0
  let cleaned = false
  let ending = null
  const answer = (p, t) => process.stdout.write(JSON.stringify({ p, t }) + "\n")

  const next = async () => {
    if (running >= parallel) return
    const p = queue.shift()
    if (p === undefined) {
      if (running > 0) return
      if (!cleaned) {
        cleaned = true
        clean(store)
      }
      clearTimeout(ending)
      ending = setTimeout(() => process.exit(0), idle)
      return
    }
    running++
    const t = await make(store, p)
    seen.delete(p)
    answer(p, t)
    running--
    next()
  }

  const input = createInterface({ input: process.stdin })
  input.on("line", line => {
    let r
    try { r = JSON.parse(line) } catch { return }
    clearTimeout(ending)
    for (const p of Array.isArray(r.pictures) ? r.pictures : []) {
      if (typeof p !== "string" || p[0] !== "/" || seen.has(p)) continue
      const file = stat(p)
      const t = file ? ready(store, file) : ""
      if (!file || t !== "") {
        answer(p, t)
        continue
      }
      seen.add(p)
      queue.push(p)
    }
    if (Array.isArray(r.first)) {
      const first = r.first.filter(p => queue.includes(p))
      queue = first.concat(queue.filter(p => !first.includes(p)))
    }
    for (let i = 0; i < parallel; i++) next()
  })
  input.on("close", () => process.exit(0))
}

async function add(picture) {
  let stores = []
  try { stores = readdirSync(root()) } catch {}
  for (const n of stores) {
    const s = peek(n)
    if (!s.box || s.box.folder !== dirname(picture)) continue
    await make(s, picture)
    clean(s)
  }
}

let main = false
try { main = realpathSync(process.argv[1]) === fileURLToPath(import.meta.url) } catch {}
if (main) {
  const [op, a, size, folder] = process.argv.slice(2)
  const m = /^(\d+)x(\d+)$/.exec(size || "")
  if (op === "serve" && a && m) serve(a, { width: Number(m[1]), height: Number(m[2]) }, folder || "")
  else if (op === "add" && a && a[0] === "/") await add(a)
  else {
    process.stderr.write("usage: thumbs.mjs serve <store> <width>x<height> [<folder>] | add <picture>\n")
    process.exit(2)
  }
}
