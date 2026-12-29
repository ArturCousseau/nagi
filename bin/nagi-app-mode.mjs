#!/usr/bin/env node
// ╔══════════════════════════════════════════════════════════════════════╗
// ║                            NAGI APP MODE                             ║
// ╠══════════════════════════════════════════════════════════════════════╣
// ║  mode <id> [float|tile|auto] [--size WxH]    the choice of an app    ║
// ║  mode --active float|tile|auto [--size WxH]  of the focused window   ║
// ║  modes [--json]     every choice                                     ║
// ║  modes apply        writes <config>/hypr/app-modes.lua from the file ║
// ║  learn <id> <class> a class one of its windows showed (the shell)    ║
// ║  modes check [--json]   what `nagi doctor` says                      ║
// ║  Format: shell/services/js/appmodes.js. docs/agents/hypr.md,         ║
// ║  "Floating or tiling per app".                                       ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Env (tests): NAGI_CONFIG_DIR, XDG_CONFIG_HOME, XDG_DATA_HOME, XDG_DATA_DIRS, NAGI_PATH.
// Written: <config>/app-modes.json and <config>/hypr/app-modes.lua. Hyprland is asked
// (clients, the focused window) and told (the new rules, float) only in a session that runs
// Nagi's config (NAGI_HYPR, or nested).
import { readFileSync, writeFileSync, mkdirSync, renameSync, realpathSync, readdirSync, statSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { join, dirname, basename } from "node:path"
import { fileURLToPath } from "node:url"
import { homedir } from "node:os"
import vm from "node:vm"
import { webappClass } from "./nagi-shortcuts.mjs"

const REPO = process.env.NAGI_PATH || join(dirname(fileURLToPath(import.meta.url)), "..")
const HOME = process.env.HOME || homedir()
const CONFIG = process.env.NAGI_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(HOME, ".config"), "nagi")
const FILE = join(CONFIG, "app-modes.json")
const LUA_FILE = join(CONFIG, "hypr/app-modes.lua")
const MINIMIZED = "special:minimized"
const USAGE = "usage: nagi app mode <id> [float|tile|auto] [--size WxH] | nagi app mode --active float|tile|auto [--size WxH] | nagi app modes [--json|apply]"

const M = vm.createContext({})
vm.runInContext(readFileSync(join(REPO, "shell/services/js/appmodes.js"), "utf8"), M, { filename: "appmodes.js" })
const plain = v => JSON.parse(JSON.stringify(v))

class Stop extends Error {}
const die = text => { throw new Stop(text) }
const low = s => String(s).toLowerCase()
const overlaps = (a, b) => a.some(x => b.some(y => low(x) === low(y)))

// ── desktop entries ─────────────────────────────────────────────────────

function mainGroup(text) {
  const keys = {}
  let inside = false
  for (const line of text.split("\n")) {
    if (line[0] === "[") { inside = line.trim() === "[Desktop Entry]"; continue }
    const at = line.indexOf("=")
    if (!inside || at <= 0 || line[0] === "#") continue
    const key = line.slice(0, at).trim()
    if (!(key in keys)) keys[key] = line.slice(at + 1).trim()
  }
  return keys
}

// the class a `--app=URL` command line gives its window, when the entry names none
function webClass(exec) {
  const m = /(?:^|\s)"?--app="?(https?:\/\/[^\s"]+)/.exec(exec)
  if (!m) return ""
  try { return webappClass(m[1].replace(/%%/g, "%"), basename(exec.trim().split(/\s+/)[0].replace(/"/g, ""))) } catch { return "" }
}

// id → { id, name, terminal, listed, wmClass, web, webClass }, the user's folder first
let cache
function entries() {
  if (cache) return cache
  cache = new Map()
  const dirs = [process.env.XDG_DATA_HOME || join(HOME, ".local/share"),
    ...(process.env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(":")].filter(Boolean)
  for (const d of dirs) {
    const root = join(d, "applications")
    let files
    try { files = readdirSync(root, { recursive: true }) } catch { continue }
    for (const rel of files.sort()) {
      if (!rel.endsWith(".desktop")) continue
      const id = rel.slice(0, -8).replace(/\//g, "-")
      if (cache.has(id)) continue
      let keys
      try {
        if (!statSync(join(root, rel)).isFile()) continue
        keys = mainGroup(readFileSync(join(root, rel), "utf8"))
      } catch { continue }
      const exec = keys.Exec || ""
      const wmClass = keys.StartupWMClass || ""
      cache.set(id, {
        id, name: keys.Name || id, terminal: keys.Terminal === "true",
        listed: keys.NoDisplay !== "true" && keys.Hidden !== "true",
        wmClass, webClass: wmClass ? "" : webClass(exec),
        web: /(^|\s)"?--app=|\bnagi launch webapp\b/.test(exec)
      })
    }
  }
  return cache
}

// the entry a window class belongs to, as the shell's lookup does: a whole id or
// StartupWMClass, with the same capitals before any. Never a part of a name
function owner(cls) {
  const all = [...entries().values()].filter(e => !e.terminal)
  const tests = [e => e.id === cls, e => e.wmClass === cls || e.webClass === cls,
    e => low(e.id) === low(cls), e => low(e.wmClass) === low(cls) || low(e.webClass) === low(cls)]
  for (const t of tests) {
    const found = all.find(t)
    if (found) return found
  }
  return null
}

// a window no entry claims, but whose process runs in the scope uwsm made for one (its whole
// desktop id in the unit's name): that app's, unless it has a window under a class of its own
// (then this one is something it started)
function scopeOwner(pid, windows) {
  let unit
  try { unit = readFileSync(join(process.env.NAGI_CGROUP_PROC || "/proc", String(Number(pid)), "cgroup"), "utf8").trim().split("/").pop() } catch { return null }
  const m = /^app-[^-]+-(.+)-[0-9a-f]{8}\.scope$/.exec(unit)
  if (!m) return null
  const e = entries().get(m[1].replace(/\\x([0-9a-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))))
  return e && !e.terminal && !windows.some(w => owner(w.class)?.id === e.id) ? e : null
}

// every class a choice for this app goes by
function classesOf(id, stored, windows) {
  const e = entries().get(id)
  const open = windows.filter(w => owner(w.class)?.id === id).map(w => w.class)
  let list = [...open, ...(stored || []), e?.wmClass, e?.webClass, id]
  // a web app never takes another program's class (a browser's), only its own
  if (e?.web) {
    const others = [...entries().values()].filter(o => !o.web && o.id !== id).flatMap(o => [o.id, o.wmClass].filter(Boolean))
    list = list.filter(c => !c || !overlaps([c], others))
  }
  return plain(M.unique(list))
}

// the other listed apps with one of these classes: the choice is theirs too
function sharing(id, classes, data) {
  return [...entries().values()]
    .filter(e => e.id !== id && e.listed && M.offered(e.id, e.terminal, e.wmClass))
    .filter(e => overlaps(classes, classesOf(e.id, data.apps[e.id]?.classes, [])))
    .map(e => e.id)
}

// ── Hyprland ────────────────────────────────────────────────────────────

const inSession = () => process.env.NAGI_HYPR === "1" || process.env.NAGI_NESTED === "1"

function ask(what) {
  if (!inSession()) return null
  const r = spawnSync("hyprctl", [what, "-j"], { encoding: "utf8", timeout: 5000 })
  try { return JSON.parse(r.stdout) } catch { return null }
}

const clients = () => (ask("clients") || []).filter(w => w.mapped !== false && w.class)

// the open windows of these classes, to the mode: not the full screen, maximized, minimized
// or pinned ones, never a dialog Hyprland floated, and no focus or workspace moves
function changeWindows(classes, mode, size) {
  const calls = []
  for (const w of clients()) {
    if (!overlaps([w.class], classes) || w.fullscreen || w.pinned || w.workspace?.name === MINIMIZED) continue
    const target = `window = ${M.luaString("address:" + w.address)}`
    if (mode === "float" && !w.floating) calls.push(`nagi_app_float(${M.luaString(w.address)}, ${size?.width || 0}, ${size?.height || 0})`)
    if (mode === "tile" && w.floating && !(w.tags || []).some(t => t.replace(/\*$/, "") === "nagi-dialog"))
      calls.push(`hl.dispatch(hl.dsp.window.float({ ${target}, action = "disable" }))`)
  }
  if (calls.length) spawnSync("hyprctl", ["eval", calls.join("\n")], { stdio: "ignore", timeout: 5000 })
}

// ── files ───────────────────────────────────────────────────────────────

const read = file => {
  try { return readFileSync(file, "utf8") } catch (e) {
    if (e.code === "ENOENT") return ""
    die("can't read " + file + " (" + e.code + ")")
  }
}

const load = () => plain(M.parse(read(FILE)))

// atomic, through a symlink (a config kept in dotfiles stays a link)
function write(file, text) {
  let target = file
  try { target = realpathSync(file) } catch {}
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target + ".tmp", text)
  renameSync(target + ".tmp", target)
}

function luaText(data) {
  // a choice by class alone first: an app's, registered after, wins over it
  const list = [
    ...Object.entries(data.classes).map(([cls, e]) => ({ ...e, classes: [cls, ...e.classes] })),
    ...Object.entries(data.apps).map(([id, e]) => ({ ...e, classes: classesOf(id, e.classes, []) }))
  ]
  return M.lua(list, FILE)
}

function apply(data) {
  const text = luaText(data)
  let before = ""
  try { before = readFileSync(LUA_FILE, "utf8") } catch {}
  if (text === before || (!before && !Object.keys(data.apps).length && !Object.keys(data.classes).length)) return false
  write(LUA_FILE, text)
  if (inSession()) spawnSync("hyprctl", ["eval", `dofile(${M.luaString(LUA_FILE)})`], { stdio: "ignore", timeout: 5000 })
  return true
}

function editable() {
  const data = load()
  if (data.broken) die(FILE + " is " + data.problems[0] + ": fix it first (nothing was changed)")
  return data
}

function save(data) {
  write(FILE, M.serialize(data))
  apply(data)
}

// ── commands ────────────────────────────────────────────────────────────

function known(id, data) {
  const e = entries().get(id)
  if (!e) {
    if (data.apps[id]) return { id, terminal: false, wmClass: "", name: id }
    die("no app '" + id + "' (nagi app paths lists the ids)")
  }
  if (e.terminal) die("'" + id + "' runs in a terminal: its window is the terminal's, and a rule would take every terminal. For a window of its own: nagi install tui")
  if (!M.offered(e.id, false, e.wmClass)) die("'" + id + "' is one of Nagi's own windows")
  return e
}

const describe = mode => mode === "float" ? "opens floating" : mode === "tile" ? "opens tiled" : "auto (the app decides)"

// the choice for an app (and every app with one of its classes); extra: a class just seen
function choose(id, mode, size, extra) {
  const data = editable()
  const e = known(id, data)
  const open = clients()
  const classes = plain(M.unique([...(extra ? [extra] : []), ...classesOf(id, data.apps[id]?.classes, open)]))
  const ids = [id, ...sharing(id, classes, data)]
  for (const one of ids) {
    const old = data.apps[one]
    if (mode === "auto") { delete data.apps[one]; continue }
    const own = one === id ? classes : classesOf(one, old?.classes, open)
    data.apps[one] = { mode, size: mode === "float" ? size || old?.size || "" : "", classes: own.filter(c => c !== one && c !== entries().get(one)?.wmClass) }
  }
  for (const c of Object.keys(data.classes)) if (overlaps([c], classes)) delete data.classes[c]
  save(data)
  changeWindows(classes, mode === "auto" ? M.normal(e.wmClass) : mode, M.parseSize(data.apps[id]?.size))
  console.log("nagi: " + id + ": " + describe(mode))
  if (ids.length > 1) console.log("nagi: the same window class, so also: " + ids.slice(1).join(", "))
}

function show(id) {
  const data = load()
  if (data.broken) die(FILE + " is " + data.problems[0])
  known(id, data)
  const e = data.apps[id]
  console.log((e ? e.mode : "auto") + (e?.size ? " " + e.size : ""))
  console.log("classes: " + classesOf(id, e?.classes, clients()).join(", "))
}

function chooseActive(mode, size) {
  if (!inSession()) die("--active needs Nagi's Hyprland session")
  const w = ask("activewindow")
  if (!w || !w.class) die("no focused window with a class")
  if (M.isOwn(w.class)) die("that is one of Nagi's own windows")
  const e = owner(w.class) || scopeOwner(w.pid, clients())
  if (e) return choose(e.id, mode, size, w.class)
  if (!M.usable(w.class)) die("the focused window's class has control characters")
  const data = editable()
  for (const c of Object.keys(data.classes)) if (low(c) === low(w.class)) delete data.classes[c]
  if (mode !== "auto") data.classes[w.class] = { mode, size: size || "", classes: [] }
  save(data)
  changeWindows([w.class], mode === "auto" ? M.normal(w.class) : mode, M.parseSize(size))
  console.log("nagi: windows of class " + w.class + " (no app of its own): " + describe(mode))
}

function list(json) {
  const data = load()
  if (data.broken) die(FILE + " is " + data.problems[0])
  const rows = [
    ...Object.entries(data.apps).map(([id, e]) => ({ app: id, mode: e.mode, size: e.size, installed: entries().has(id), classes: classesOf(id, e.classes, []) })),
    ...Object.entries(data.classes).map(([cls, e]) => ({ app: "", mode: e.mode, size: e.size, installed: true, classes: [cls] }))
  ]
  if (json) return console.log(JSON.stringify(rows))
  if (!rows.length) return console.log("no choices: every app opens as it decides")
  for (const r of rows)
    console.log([r.app || "(class " + r.classes[0] + ")", r.mode, r.size || "-", r.installed ? "" : "not installed"].join("\t").trimEnd())
}

// the shell saw a window of a chosen app under a class the rules don't have: from the next
// window on they do
function learn(id, cls) {
  const data = editable()
  const e = data.apps[id]
  if (!e || !M.usable(cls) || M.isOwn(cls) || overlaps([cls], classesOf(id, e.classes, []))) return
  e.classes.push(cls)
  save(data)
}

function check(json) {
  let data
  try { data = load() } catch (e) { data = { problems: [e.message] } }
  const problems = data.problems
  const report = { ok: problems.length === 0, problems, fix: "edit " + FILE + ", then: nagi app modes apply" }
  if (json) console.log(JSON.stringify(report))
  else console.log(report.ok ? "ok" : problems.join("\n"))
  process.exitCode = report.ok ? 0 : 1
}

function main(argv) {
  const [verb, ...rest] = argv
  let size = ""
  const at = rest.indexOf("--size")
  if (at >= 0) {
    size = rest[at + 1] || ""
    if (!M.parseSize(size)) die("--size is written 1000x700")
    rest.splice(at, 2)
  }
  const modes = ["float", "tile", "auto"]
  const needs = mode => {
    if (!modes.includes(mode)) die(USAGE)
    if (size && mode !== "float") die("--size goes with float")
    return mode
  }
  if (verb === "mode" && rest[0] === "--active" && rest.length === 2) return chooseActive(needs(rest[1]), size)
  if (verb === "mode" && rest.length && rest[0] !== "--active") {
    const id = rest[0].replace(/\.desktop$/, "")
    if (rest.length === 1 && !size) return show(id)
    if (rest.length === 2) return choose(id, needs(rest[1]), size)
  }
  if (verb === "modes" && rest.join() === "apply" && !size) {
    const data = editable()
    for (const p of data.problems) console.error("nagi: app modes: " + p)
    apply(data)
    return
  }
  if (verb === "modes" && ["", "--json"].includes(rest.join()) && !size) return list(rest[0] === "--json")
  if (verb === "learn" && rest.length === 2 && !size) return learn(rest[0], rest[1])
  if (verb === "modes" && rest[0] === "check" && !size) return check(rest[1] === "--json")
  die(USAGE)
}

try { main(process.argv.slice(2)) } catch (e) {
  if (!(e instanceof Stop)) throw e
  console.error("nagi: " + e.message)
  process.exitCode = 1
}
