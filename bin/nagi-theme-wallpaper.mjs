// `nagi theme wallpaper [<file>|none|default] [--json] | --add|--remove <file|folder> | --list
// [--json] | thumbs`: the picture behind the windows. State: <config>/theme.json `wallpaper` (the
// shell watches it, so it applies at once and at the next login) and `wallpaperRefs`;
// settings.json `wallpaper` is the older place, read only while theme.json has none. Either is
// the user's own choice and stays when the theme changes. With none (`default` removes both),
// the active theme's own (themes/<id>/theme.json `wallpaper`, a name of Nagi's: `nagi theme set`
// switches it), else the default of default/nagi/settings.json. "" is the plain color. The
// shell draws it (shell/wallpaper). Pictures offered, by origin:
//   nagi       the repo's default/wallpapers/<name>/<width>x<height>.png: one entry a name,
//              by its 1920x1080; the shell takes the size that fits each screen
//   custom     ~/.local/share/nagi/wallpapers, if the user made it (Nagi never does)
//   reference  files and folders from anywhere (--add): only their paths are kept
// Nothing is ever copied, moved or deleted, and no folder is made in the home for pictures.
// Thumbnails (ffmpeg) in ~/.cache/nagi/wallpapers.
import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"
import { spawn } from "node:child_process"
import { home, root, xdgData, xdgCache, configDir, fail, print, readJson, writeFile, readState, writeState } from "./nagi-theme-lib.mjs"
import { activeTheme } from "./nagi-theme-select.mjs"
import { load as loadTheme } from "./nagi-theme-user.mjs"

const IMAGE = /\.(png|jpe?g|webp)$/i
const settingsFile = path.join(configDir, "settings.json")
const cacheDir = path.join(xdgCache, "nagi/wallpapers")
// twice the grid's tile (theme.json settings.thumbWidth x thumbHeight), for a scaled screen
const THUMB = { width: 288, height: 162 }

const nagiDir = path.join(root, "default/wallpapers")
const customDir = path.join(xdgData, "nagi/wallpapers")
const CANONICAL = "1920x1080.png"
const nagiFile = name => path.join(nagiDir, name, CANONICAL)
// the wallpaper when the user has chosen none: the active theme's, else the defaults'
function defaultName() {
  const own = loadTheme(activeTheme())?.tokens.wallpaper ?? loadTheme("nagi-shizuka")?.tokens.wallpaper
  return typeof own === "string" ? own : readJson(path.join(root, "default/nagi/settings.json")).wallpaper || ""
}

// the name of Nagi's wallpaper a path is a size of, or ""
function nagiName(file) {
  const dir = path.dirname(file)
  return path.dirname(dir) === path.resolve(nagiDir) && /^\d+x\d+\.png$/.test(path.basename(file)) ? path.basename(dir) : ""
}

// "nagi-horizon-ocean" → "Horizon · Ocean"
const title = name => name.replace(/^nagi-/, "").split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" · ")

function nagiImages() {
  let names = []
  try { names = fs.readdirSync(nagiDir) } catch (e) { return [] }
  return names.sort((a, b) => a.localeCompare(b)).map(nagiFile).filter(isFile)
}

const expand = p => p === "~" ? home : p.startsWith("~/") ? home + p.slice(1) : p

function stat(file) {
  try { return fs.statSync(file) } catch (e) { return null }
}
const isFile = file => !!stat(file)?.isFile()
const isFolder = dir => !!stat(dir)?.isDirectory()

// the pictures right in a folder (not in its subfolders)
function images(dir) {
  let names = []
  try { names = fs.readdirSync(dir) } catch (e) { return [] }
  return names.filter(n => IMAGE.test(n)).sort((a, b) => a.localeCompare(b)).map(n => path.join(dir, n))
}

function refs() {
  const v = readState().wallpaperRefs
  return Array.isArray(v) ? v.filter(r => r && typeof r.path === "string" && path.isAbsolute(r.path)) : []
}

function writeRefs(list) {
  const state = readState()
  state.wallpaperRefs = list
  writeState(state)
}

const originOf = file => nagiName(file) ? "nagi" : path.dirname(file) === path.resolve(customDir) ? "custom" : "reference"

function current() {
  const state = readState()
  const v = [state.wallpaper, readJson(settingsFile).wallpaper, defaultName()].find(x => typeof x === "string") ?? ""
  // a name alone is one of Nagi's
  return v && !v.includes("/") ? nagiFile(v) : v
}

// the one in use as the list has it: any size of Nagi's is its entry
function inUse() {
  const now = expand(current())
  const name = now && nagiName(now)
  return name ? nagiFile(name) : now
}

// file: the user's choice; null: none (back to the theme's own)
function set(file) {
  const state = readState()
  if (file === null) delete state.wallpaper
  else state.wallpaper = file
  writeState(state)
  // one place from now on
  const settings = readJson(settingsFile)
  if (settings.wallpaper !== undefined) {
    delete settings.wallpaper
    writeFile(settingsFile, JSON.stringify(settings, null, 2) + "\n")
  }
}

function thumbPath(file) {
  let stat
  try { stat = fs.statSync(file) } catch (e) { return "" }
  const key = crypto.createHash("sha1").update([file, stat.mtimeMs, stat.size, THUMB.width, THUMB.height].join("\n")).digest("hex")
  return path.join(cacheDir, key + ".jpg")
}

// What there is to show: the pictures (a missing one is a reference, or the one in use, whose
// file is gone), then the referenced folders. `removable`: an entry of the user's own list.
function entries() {
  const list = refs()
  const files = new Set(list.filter(r => !r.folder).map(r => r.path))
  const seen = new Set()
  const out = []
  const entry = (file, origin, folder, missing, removable) => ({ path: file, origin, folder, missing, removable })
  const add = (file, origin) => {
    if (seen.has(file)) return
    seen.add(file)
    out.push(entry(file, origin, false, !isFile(file), files.has(file)))
  }
  for (const f of nagiImages()) add(f, "nagi")
  for (const f of images(customDir)) add(f, "custom")
  for (const r of list) {
    if (!r.folder) add(r.path, "reference")
    else for (const f of images(r.path)) add(f, "reference")
  }
  // one set by its path is still the one in use
  const now = inUse()
  if (now && !seen.has(now)) out.unshift(entry(now, originOf(now), false, !isFile(now), false))
  for (const r of list) if (r.folder) out.push(entry(r.path, "reference", true, !isFolder(r.path), true))
  return out
}

function list() {
  const now = inUse()
  const standard = defaultName()
  return entries().map(e => {
    const thumb = e.folder ? "" : thumbPath(e.path)
    const nagi = e.folder ? "" : nagiName(e.path)
    return { ...e, name: nagi ? title(nagi) : e.folder ? path.basename(e.path) : path.basename(e.path).replace(IMAGE, ""),
      default: !!nagi && nagi === standard,
      thumb: thumb && fs.existsSync(thumb) ? thumb : "", current: !e.folder && e.path === now }
  })
}

function add(word) {
  const file = path.resolve(expand(word))
  const s = stat(file)
  if (!s) fail("wallpaper: no such file or folder: " + word)
  const folder = s.isDirectory()
  if (!folder && !(s.isFile() && IMAGE.test(file))) fail("wallpaper: not a png, jpg or webp image: " + word)
  const own = folder ? [nagiDir, customDir].some(d => path.resolve(d) === file) || path.dirname(file) === path.resolve(nagiDir) : originOf(file) !== "reference"
  if (own) return print("nagi: theme: wallpaper: already offered, it is in Nagi's own folders")
  const all = refs()
  if (!all.some(r => r.path === file)) writeRefs([...all, { path: file, folder }])
}

// only the list: the file stays where it is
function remove(word) {
  const file = path.resolve(expand(word))
  const all = refs()
  const ref = all.find(r => r.path === file)
  if (!ref) {
    const parent = all.find(r => r.folder && r.path === path.dirname(file))
    fail("wallpaper: not in your list: " + word + (parent ? " (it comes with the folder " + parent.path + ": remove that)" : ""))
  }
  writeRefs(all.filter(r => r !== ref))
  // the one in use, already gone: nothing left to point at
  const now = expand(current())
  if ((now === file || (ref.folder && path.dirname(now) === file)) && !isFile(now)) set("")
}

function thumbnail(file, out) {
  return new Promise(done => {
    const tmp = out + ".tmp" + process.pid + ".jpg"
    const size = THUMB.width + ":" + THUMB.height
    const p = spawn("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", file, "-frames:v", "1",
      "-vf", "scale=" + size + ":force_original_aspect_ratio=increase,crop=" + size, tmp], { stdio: "ignore", timeout: 20000 })
    p.on("error", () => done(false))
    p.on("close", code => {
      try {
        if (code === 0) fs.renameSync(tmp, out)
        else fs.rmSync(tmp, { force: true })
      } catch (e) { return done(false) }
      done(code === 0)
    })
  })
}

// the missing ones, a few at a time
async function thumbs() {
  fs.mkdirSync(cacheDir, { recursive: true })
  const todo = entries().filter(e => !e.folder && !e.missing).map(e => [e.path, thumbPath(e.path)]).filter(([, t]) => t && !fs.existsSync(t))
  let made = 0
  const worker = async () => {
    for (let job; (job = todo.shift());)
      if (await thumbnail(job[0], job[1])) made++
      else console.error("nagi: theme: wallpaper: no thumbnail for " + job[0])
  }
  await Promise.all([worker(), worker(), worker()])
  print(String(made))
}

export async function wallpaper(args) {
  const usage = "usage: nagi theme wallpaper [<file>|none|default] [--json] | --add|--remove <file|folder> | --list [--json] | thumbs"
  const json = args.includes("--json")
  const words = args.filter(a => a !== "--json")
  if (words.length === 0) return print(json ? { wallpaper: current() } : current())
  const word = words[0]
  if (word === "--add" || word === "--remove") {
    if (words.length !== 2 || !words[1]) fail(usage)
    return (word === "--add" ? add : remove)(words[1])
  }
  if (words.length > 1) fail(usage)
  if (word === "--list") {
    const all = list()
    return print(json ? all : all.map(p => (p.current ? "* " : "  ") + p.origin.padEnd(11) + (p.origin === "nagi" ? (p.name + (p.default ? " (default)" : "")).padEnd(28) : "") + p.path + (p.folder ? "/" : "") + (p.missing ? "  (missing)" : "")).join("\n"))
  }
  if (word.startsWith("-")) fail(usage)
  if (word === "thumbs") return thumbs()
  if (word === "default") {
    set(null)
    return json ? print({ wallpaper: current() }) : undefined
  }
  let file = ""
  if (word !== "none") {
    // a full path, a link kept as it is (a "current" one can be pointed elsewhere)
    file = path.resolve(expand(word))
    let isFile = false
    try { isFile = fs.statSync(file).isFile() } catch (e) { /* not there */ }
    if (!isFile) fail("wallpaper: no such file: " + word)
    if (!IMAGE.test(file)) fail("wallpaper: not a png, jpg or webp image: " + word)
  }
  set(file)
  if (json) print({ wallpaper: file })
}
