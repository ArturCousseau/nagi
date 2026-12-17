#!/usr/bin/env node
// The trashes (freedesktop): the home trash and the ones of the mounted disks
// ($topdir/.Trash/$UID and $topdir/.Trash-$UID). Used by `nagi trash count|list|empty` and
// by the dock (docs/agents/dock.md).
//   nagi-trash.mjs count
//   nagi-trash.mjs list [--json]
//   nagi-trash.mjs watch                              list's JSON, a line now and per change
//   nagi-trash.mjs empty [<disk> | home | --all]     (nothing: the home trash)
// The home trash is $NAGI_TRASH_DIR, else $XDG_DATA_HOME/Trash, else ~/.local/share/Trash.
// The disks are read from $NAGI_TRASH_MOUNTS (tests: a file as /proc/self/mounts), else
// from /proc/self/mounts only when the home trash is the user's real one: a test trash
// never brings the real disks with it. NAGI_NESTED=1 refuses to empty the real trash or a
// real disk's; NAGI_DRY_RUN=1 only prints.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import vm from "node:vm"
import { spawn } from "node:child_process"

const root = process.env.NAGI_PATH || path.resolve(import.meta.dirname, "..")

function lib(file) {
  const ctx = vm.createContext({})
  vm.runInContext(fs.readFileSync(path.join(root, "shell/dock/js", file), "utf8"), ctx)
  return ctx
}
const T = lib("trash.js")
const F = lib("folders.js")

function fail(m) {
  console.error("nagi: " + m)
  process.exit(1)
}

const HOME = process.env.HOME || os.homedir()
const homeTrash = path.resolve(process.env.NAGI_TRASH_DIR
  || path.join(process.env.XDG_DATA_HOME || path.join(HOME, ".local/share"), "Trash"))
const real = p => { try { return fs.realpathSync(p) } catch (e) { return path.resolve(p) } }
// the account's own, whatever $HOME says
const realHomeTrash = real(path.join(os.userInfo().homedir, ".local/share/Trash"))
const isRealHome = real(homeTrash) === realHomeTrash
const mountsFile = process.env.NAGI_TRASH_MOUNTS || (isRealHome ? "/proc/self/mounts" : "")
const realMounts = mountsFile !== "" && !process.env.NAGI_TRASH_MOUNTS
const uid = process.getuid()

const lstat = p => { try { return fs.lstatSync(p) } catch (e) { return null } }
const entries = p => { try { return fs.readdirSync(p) } catch (e) { return [] } }
// a folder itself: a symlink to one doesn't count (it could point anywhere)
const isDir = p => lstat(p)?.isDirectory() === true

// the trash folders of the disk mounted at `top`, as the freedesktop spec allows them
function topTrashes(top) {
  const out = []
  const shared = path.join(top, ".Trash")
  const s = lstat(shared)
  // the shared one only with its sticky bit
  if (s?.isDirectory() && s.mode & 0o1000 && isDir(path.join(shared, String(uid)))) out.push(path.join(shared, String(uid)))
  const own = path.join(top, ".Trash-" + uid)
  if (isDir(own) && lstat(own).uid === uid) out.push(own)
  return out.filter(d => real(d) !== real(homeTrash) && real(d) !== realHomeTrash)
}

// → [{ id, name, mount, dirs }]: the home trash first, then each mounted disk with a trash
function locations() {
  const out = [{ id: "home", name: "Home", mount: "", dirs: [homeTrash] }]
  if (!mountsFile) return { list: out, mounts: [] }
  let text = ""
  try { text = fs.readFileSync(mountsFile, "utf8") } catch (e) {}
  const mounts = T.disks(text)
  const seen = new Set()
  const found = []
  for (const mount of mounts) {
    // one folder mounted twice (a bind mount) counts once
    const dirs = topTrashes(mount).filter(d => {
      const s = fs.statSync(d)
      const key = s.dev + ":" + s.ino
      return seen.has(key) ? false : seen.add(key)
    })
    if (dirs.length) found.push({ mount, dirs })
  }
  const names = T.names(found.map(f => f.mount))
  found.forEach((f, i) => out.push({ id: f.mount, name: names[i], mount: f.mount, dirs: f.dirs }))
  return { list: out, mounts }
}

function items(loc) {
  const out = []
  for (const dir of loc.dirs) {
    for (const name of entries(path.join(dir, "files"))) {
      const full = path.join(dir, "files", name)
      const s = lstat(full)
      if (!s) continue
      let info = null
      try { info = F.parseTrashInfo(fs.readFileSync(path.join(dir, "info", name + ".trashinfo"), "utf8")) } catch (e) {}
      // a disk's trash writes paths from the disk's top
      const original = info ? (path.isAbsolute(info.path) || !loc.mount ? info.path : path.join(loc.mount, info.path)) : ""
      const deleted = info && Number.isFinite(info.deleted) ? info.deleted : 0
      out.push({ name: original ? F.baseName(original) || name : name, path: full, original,
        isDir: s.isDirectory(), size: s.size, modified: deleted || Math.round(s.mtimeMs) })
    }
  }
  return out
}

const countOf = loc => loc.dirs.reduce((n, d) => n + entries(path.join(d, "files")).length, 0)

// → { total, locations: [{ id, name, mount, dirs, count, items }], watch, realMounts }
function snapshot() {
  const { list: locs, mounts } = locations()
  const full = locs.map(l => ({ ...l, items: items(l) })).map(l => ({ ...l, count: l.items.length }))
  // what to watch for changes: each trash, and each disk's top (a first trash appearing)
  const watch = new Set([path.dirname(homeTrash), homeTrash, path.join(homeTrash, "files")])
  for (const m of mounts) watch.add(m)
  for (const l of full) for (const d of l.dirs) { watch.add(d); watch.add(path.join(d, "files")) }
  if (process.env.NAGI_TRASH_MOUNTS) watch.add(path.resolve(mountsFile))
  return { total: full.reduce((n, l) => n + l.count, 0), locations: full, watch: [...watch], realMounts }
}

function list(json) {
  const s = snapshot()
  if (json) return console.log(JSON.stringify(s))
  for (const l of s.locations) console.log([l.name, l.count, l.dirs.join(" ")].join("\t"))
}

// the dock's stream: the snapshot as one JSON line now and after each change (inotify on
// the watched paths; with the real disks, `findmnt --poll` for mounts too). Only changes
// are printed. Ends with its reader
function watch() {
  let last = "", watchers = [], pending = null, child = null
  const stop = () => { if (child) child.kill("SIGTERM"); process.exit(0) }
  const soon = () => { clearTimeout(pending); pending = setTimeout(emit, 150) }
  function emit() {
    const s = snapshot()
    // watched again each time: a folder made anew is a new one
    for (const w of watchers) w.close()
    watchers = []
    for (const p of s.watch) {
      try { watchers.push(fs.watch(p, soon).on("error", () => {})) } catch (e) {}
    }
    const line = JSON.stringify(s)
    if (line !== last) { last = line; process.stdout.write(line + "\n") }
  }
  process.on("SIGTERM", stop)
  process.on("SIGINT", stop)
  process.stdout.on("error", stop)
  const parent = process.ppid
  setInterval(() => { if (process.ppid !== parent) stop() }, 5000)
  if (realMounts) {
    child = spawn("setpriv", ["--pdeathsig", "TERM", "--", "stdbuf", "-oL", "findmnt", "--poll", "--noheadings", "--output", "ACTION,TARGET"], { stdio: ["ignore", "pipe", "ignore"] })
    child.stdout.on("data", soon)
    child.on("error", () => {})
  }
  emit()
}

function refusal(loc) {
  if (process.env.NAGI_NESTED !== "1") return ""
  if (!loc.mount) return isRealHome ? "nested: refusing to empty the real trash (set NAGI_TRASH_DIR to a test folder)" : ""
  return realMounts ? "nested: refusing to empty a real disk's trash (set NAGI_TRASH_MOUNTS)" : ""
}

// → how many items went; throws what couldn't be deleted
function emptyOne(loc) {
  let gone = 0
  const failed = []
  for (const dir of loc.dirs) {
    const files = path.join(dir, "files")
    if (!isDir(files)) continue
    if (!loc.mount && !process.env.NAGI_TRASH_DIR && path.basename(dir) !== "Trash") fail("refusing: '" + dir + "' doesn't look like a trash folder")
    for (const sub of ["files", "info"]) {
      const folder = path.join(dir, sub)
      if (!isDir(folder)) continue
      for (const name of entries(folder)) {
        // a symlink is removed itself, never followed
        try {
          fs.rmSync(path.join(folder, name), { recursive: true, force: true })
          if (sub === "files") gone++
        } catch (e) {
          failed.push(path.join(folder, name) + " (" + e.code + ")")
        }
      }
    }
    try { fs.rmSync(path.join(dir, "directorysizes"), { force: true }) } catch (e) {}
  }
  return { gone, failed }
}

function empty(args) {
  if (args.length > 1) fail("usage: nagi trash empty [<disk> | home | --all]")
  const { list: locs } = locations()
  const what = args[0] || "home"
  const chosen = what === "--all" ? locs : [T.find(locs, what)]
  if (!chosen[0]) fail("no trash '" + what + "' (nagi trash list)")
  for (const l of chosen) if (refusal(l)) fail(refusal(l))
  const full = chosen.filter(l => countOf(l) > 0)
  if (!full.length) return console.log("nagi: the trash is already empty")
  if (process.env.NAGI_DRY_RUN === "1") {
    for (const l of full) console.log("would empty: " + l.dirs.join(" ") + " (" + countOf(l) + " items)")
    return
  }
  let total = 0
  const failed = []
  for (const l of full) {
    const r = emptyOne(l)
    total += r.gone
    failed.push(...r.failed)
  }
  console.log("nagi: emptied the trash (" + total + " items)")
  if (failed.length) fail("couldn't delete " + failed.length + ": " + failed.slice(0, 3).join(", "))
}

const [verb, ...args] = process.argv.slice(2)
if (verb === "count") console.log(locations().list.reduce((n, l) => n + countOf(l), 0))
else if (verb === "list") list(args[0] === "--json")
else if (verb === "empty") empty(args)
else if (verb === "watch") watch()
else fail("usage: nagi trash count | list [--json] | empty [<disk> | home | --all]")
