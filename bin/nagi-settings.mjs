#!/usr/bin/env node
// The files and commands behind `nagi settings` (docs/agents/settings.md); the rules are
// in shell/settings/js/ (pure).
//   nagi-settings.mjs pages [--json] | values <page> | get <name> | set <name> <value> | reset <name|page>
// NAGI_PATH: the repo; NAGI_CONFIG_DIR: the user's config folder (bin/nagi passes both).
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { spawnSync, execFile } from "node:child_process"

const root = process.env.NAGI_PATH || path.resolve(import.meta.dirname, "..")
const home = process.env.HOME || ""
const configDir = process.env.NAGI_CONFIG_DIR
  || path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "nagi")

function load(rel) {
  const ctx = vm.createContext({})
  vm.runInContext(fs.readFileSync(path.join(root, "shell", rel), "utf8"), ctx, { filename: rel })
  return ctx
}
const Pages = load("settings/js/pages.js")
const Values = load("settings/js/values.js")
const Merge = load("js/merge.js")
const Command = load("js/command.js")
const Monitors = load("js/monitors.js")

const warn = m => console.error("nagi: settings: " + m)
function die(m) {
  console.error("nagi: " + m)
  process.exit(1)
}

// ── files ───────────────────────────────────────────────────────────────

function readText(file) {
  try {
    return fs.readFileSync(file, "utf8")
  } catch (e) {
    if (e.code === "ENOENT") return null
    die("can't read " + file + ": " + e.message)
  }
}

// a JSON object file → the object ({} when missing), or null when it isn't valid
function readObject(file) {
  const text = readText(file)
  if (text === null || text.trim() === "") return {}
  try {
    const v = JSON.parse(text)
    return v !== null && typeof v === "object" && !Array.isArray(v) ? v : null
  } catch (e) {
    return null
  }
}

// where a write to `file` goes: through symlinks (a config kept in a dotfiles repo stays a
// link), even to a file that doesn't exist yet
function target(file) {
  let f = file
  for (let i = 0; i < 16; i++) {
    let link
    try {
      link = fs.readlinkSync(f)
    } catch (e) {
      return f
    }
    f = path.resolve(path.dirname(f), link)
  }
  die("too many links: " + file)
}

// a temp file in the same folder, renamed over the old one
function writeAtomic(file, text) {
  const to = target(file)
  const tmp = path.join(path.dirname(to), "." + path.basename(to) + "." + process.pid + ".tmp")
  try {
    fs.mkdirSync(path.dirname(to), { recursive: true })
    let mode = 0o644
    try { mode = fs.statSync(to).mode & 0o777 } catch (e) {}
    fs.writeFileSync(tmp, text, { mode: mode })
    fs.renameSync(tmp, to)
  } catch (e) {
    fs.rmSync(tmp, { force: true })
    die("can't write " + file + ": " + e.message)
  }
}

const userFile = name => path.join(configDir, name + ".json")

function defaultsOf(name) {
  return readObject(path.join(root, "default", "nagi", name + ".json")) || {}
}

// the user's object of a config file; for a write an invalid one is refused, never replaced
function userOf(name, forWrite) {
  const v = readObject(userFile(name))
  if (v !== null) return v
  if (forWrite) die(userFile(name) + " is not valid JSON: fix it first")
  warn(userFile(name) + " is not valid JSON (ignored)")
  return {}
}

function writeUser(name, object) {
  writeAtomic(userFile(name), JSON.stringify(object, null, 2) + "\n")
  if (name === "hypr" || name === "settings") writeHypr(name, object)
}

// <config>/hypr/settings.lua from hypr.json and settings.json's workspaces; `name` is the
// file just written, `object` its content. A settings.json change that leaves the file as it
// was writes and reloads nothing.
function writeHypr(name, object) {
  const hypr = name === "hypr" ? object : readObject(userFile("hypr"))
  if (hypr === null) {
    warn(userFile("hypr") + " is not valid JSON: " + path.join(configDir, "hypr", "settings.lua") + " left as it was")
    return
  }
  const settings = name === "settings" ? object : readObject(userFile("settings")) || {}
  const merged = Merge.deepMerge(defaultsOf("settings"), settings)
  const file = path.join(configDir, "hypr", "settings.lua")
  const text = Values.hyprLua(hypr, merged.workspaces, merged.displays)
  if (name === "settings") {
    let old = null
    try { old = fs.readFileSync(file, "utf8") } catch (e) {}
    if (old === null ? Values.workspaceRules(merged.workspaces) + Values.displayRules(merged.displays) === "" : old === text) return
  }
  writeAtomic(file, text)
  // reload only a Hyprland that loads the file: Nagi's base config (NAGI_HYPR, set by
  // default/hypr/env.lua) or the nested session
  if (process.env.NAGI_HYPR === "1" || process.env.NAGI_NESTED === "1") spawnSync("hyprctl", ["reload"], { stdio: "ignore" })
}

// ── pages ───────────────────────────────────────────────────────────────

function readPages(dir) {
  let names = []
  try {
    names = fs.readdirSync(dir).filter(n => n.endsWith(".json") && !n.startsWith(".")).sort()
  } catch (e) {
    if (e.code !== "ENOENT") warn("can't read " + dir + ": " + e.message)
  }
  const out = []
  for (const n of names) {
    const page = readObject(path.join(dir, n))
    if (page === null) warn(path.join(dir, n) + " is not valid JSON (ignored)")
    else out.push(Object.assign({ id: n.slice(0, -5) }, page))
  }
  return out
}

const pages = () => Pages.build(
  readPages(path.join(root, "default", "nagi", "settings-pages")),
  readPages(path.join(configDir, "settings-pages")), warn)

// ── commands of a row ───────────────────────────────────────────────────

// a row's `nagi …` line, {value} replaced as one argument (no shell) → its output
function runNagi(line, value) {
  const words = Command.split(line)
  if (!words || words[0] !== "nagi") die("not a nagi command: " + line)
  const args = words.slice(1).map(w => w === "{value}" ? value : w)
  const r = spawnSync(path.join(root, "bin", "nagi"), args, { encoding: "utf8" })
  if (r.status !== 0) die("`" + line + "` failed: " + String(r.stderr || r.error || "").trim().replace(/^nagi: /, ""))
  return r.stdout.trim()
}

// ── what a row needs, its options, Hyprland's live values ───────────────

// the first command of the row's `requires` that isn't in PATH, or ""
function missing(row) {
  const dirs = String(process.env.PATH || "").split(":").filter(Boolean)
  for (const cmd of row.requires || []) {
    const found = dirs.some(d => {
      try {
        fs.accessSync(path.join(d, cmd), fs.constants.X_OK)
        return fs.statSync(path.join(d, cmd)).isFile()
      } catch (e) { return false }
    })
    if (!found) return cmd
  }
  return ""
}

function needs(row, name) {
  const cmd = missing(row)
  if (cmd) die(name + ": needs " + cmd + " (not in PATH)")
}

// an optionsCommand's output → { options } or { error }
function parseOptions(text) {
  let list
  try { list = JSON.parse(text) } catch (e) { return { error: "the options are not JSON" } }
  const why = Pages.optionsError(list)
  return why ? { error: why } : { options: list.map(o => ({ value: o.value, label: o.label })) }
}

// a select's options with the current value added when it isn't one of them
function withCurrent(options, value) {
  if (value === null || value === undefined || value === "") return options
  if (options.some(o => String(o.value) === String(value))) return options
  return options.concat([{ value: value, label: value + " (current)" }])
}

// a row whose options come from a command: the row with them (sync, for `set`)
function rowWithOptions(row) {
  if (!row.optionsCommand) return row
  const r = parseOptions(runNagi(row.optionsCommand))
  if (r.error) die("`" + row.optionsCommand + "`: " + r.error)
  return Object.assign({}, row, { options: r.options })
}

// Hyprland's value of a hypr key nobody set (read only: hyprctl getoption)
function hyprArgs(key) {
  return ["getoption", Values.hyprOption(key.path), "-j"]
}
function hyprParse(row, text) {
  try { return Values.hyprValue(row, JSON.parse(text)) } catch (e) { return undefined }
}
function hyprLive(row, key) {
  const r = spawnSync("hyprctl", hyprArgs(key), { encoding: "utf8", timeout: 5000 })
  return r.status === 0 ? hyprParse(row, r.stdout) : undefined
}
function hyprLiveAsync(row, key) {
  return new Promise(done => execFile("hyprctl", hyprArgs(key), { encoding: "utf8", timeout: 5000 },
    (err, stdout) => done(err ? undefined : hyprParse(row, stdout))))
}

// ── get, set, reset ─────────────────────────────────────────────────────

// the value as it applies: the user's over the repo's; a hypr key nobody set: Hyprland's own
function configured(key) {
  return Values.getPath(Merge.deepMerge(defaultsOf(key.file), userOf(key.file, false)), key.path)
}

function effective(key, row) {
  const v = configured(key)
  return v === undefined && key.file === "hypr" ? hyprLive(row, key) : v
}

function cmdGet(name) {
  const found = Pages.findRow(pages(), name)
  const row = found && found.row
  const key = Pages.parseKey(row && row.key ? row.key : name)
  if (row) needs(row, name)
  if (row && !row.key) {
    const line = row.get || row.command
    if (!line) die(name + " holds no value")
    console.log(runNagi(line))
    return
  }
  if (!key) die("no setting '" + name + "' (nagi settings pages)")
  const v = effective(key, row)
  if (v === undefined) {
    if (!row) die("no setting '" + name + "' (nagi settings pages)")
    console.error("nagi: " + name + " is not set")
    return
  }
  console.log(Values.formatValue(row, v))
}

function cmdSet(name, text) {
  const found = Pages.findRow(pages(), name)
  if (!found) die("no settings row for '" + name + "' (nagi settings pages)")
  if (Pages.VALUE_TYPES.indexOf(found.row.type) < 0) die(name + " is a " + found.row.type + " row: it holds no value to set")
  needs(found.row, name)
  const row = rowWithOptions(found.row)
  if (row.type === "select" && row.options.length === 0) die(name + ": " + (row.emptyLabel || "nothing to choose from"))
  const parsed = Values.parseValue(row, text)
  if (parsed.error) die(name + ": " + parsed.error)
  const shown = Values.formatValue(row, parsed.value)
  if (row.key) {
    const key = Pages.parseKey(row.key)
    const next = Values.setPath(userOf(key.file, true), key.path, parsed.value)
    if (next.error) die(userFile(key.file) + ": " + next.error)
    if (key.file === "settings") {
      const why = Values.idleOrderError(Merge.deepMerge(defaultsOf("settings"), next.object))
      if (why) die(name + ": idle " + why)
    }
    writeUser(key.file, next.object)
  } else {
    runNagi(row.set, shown)
  }
  console.log("nagi: " + name + " = " + (shown === "" ? "\"\"" : shown))
}

// rows → their keys leave the user's files (the default applies again); a command row goes
// back to its `default`, when it has one
function resetRows(rows) {
  const files = {}
  const done = []
  for (const row of rows) {
    if (row.key && Pages.VALUE_TYPES.indexOf(row.type) >= 0) {
      const key = Pages.parseKey(row.key)
      if (!files[key.file]) files[key.file] = { object: userOf(key.file, true), changed: false }
      const f = files[key.file]
      const r = Values.unsetPath(f.object, key.path)
      if (!r.changed) continue
      f.object = r.object
      f.changed = true
      done.push(row.key)
    }
  }
  for (const name of Object.keys(files))
    if (files[name].changed) writeUser(name, files[name].object)
  for (const row of rows) {
    if (row.key || row.default === undefined || Pages.VALUE_TYPES.indexOf(row.type) < 0) continue
    const parsed = Values.parseValue(row, Values.formatValue(row, row.default))
    if (parsed.error) { warn(row.id + ": default: " + parsed.error); continue }
    runNagi(row.set, Values.formatValue(row, parsed.value))
    done.push(row.id)
  }
  return done
}

function cmdReset(name) {
  const all = pages()
  const page = Pages.findPage(all, name)
  let rows
  if (page) rows = Pages.rowsOf(page)
  else {
    const found = Pages.findRow(all, name)
    if (!found) die("no settings page or row '" + name + "' (nagi settings pages)")
    if (!found.row.key && found.row.default === undefined) die(name + " has no default to go back to")
    rows = [found.row]
  }
  const done = resetRows(rows)
  console.log(done.length ? "nagi: reset " + done.join(", ") : "nagi: " + name + ": already the default")
}

function cmdPages(json) {
  const all = pages()
  if (json) {
    console.log(JSON.stringify(all, null, 2))
    return
  }
  for (const p of all) {
    console.log([p.id, p.title, p.parent ? "in " + p.parent : "", p.view ? "view " + p.view : ""].filter(Boolean).join("  "))
    for (const r of Pages.rowsOf(p))
      console.log("  " + (r.key || p.id + "." + r.id) + "  " + r.type)
  }
}

// a row's `nagi …` line run without waiting → a promise of { value } or { error }
function runNagiAsync(line) {
  const words = Command.split(line)
  if (!words || words[0] !== "nagi") return Promise.resolve({ error: "not a nagi command" })
  return new Promise(done => execFile(path.join(root, "bin", "nagi"), words.slice(1), { encoding: "utf8", timeout: 10000 },
    (err, stdout, stderr) => done(err
      ? { error: String(stderr || err.message).trim().replace(/^nagi: /, "") || "failed" }
      : { value: String(stdout).trim() })))
}

// every row of a page that holds or shows a value (or a button's or link's state), at once (the window reads a page with
// one call): { "<row id>": { value } | { value: null } (not set) | { error } }, with
// `detail` when the row has a detailCommand that printed one
async function cmdValues(id) {
  const page = Pages.findPage(pages(), id)
  if (!page) die("no page '" + id + "' (nagi settings pages)")
  const out = {}
  const jobs = []
  for (const row of Pages.rowsOf(page)) {
    // a button or a link with a detailCommand shows a state beside its action
    const button = (row.type === "button" || row.type === "link") && row.detailCommand
    if (Pages.VALUE_TYPES.indexOf(row.type) < 0 && row.type !== "info" && row.type !== "keys" && !button) continue
    const cmd = missing(row)
    if (cmd) {
      out[row.id] = { unavailable: cmd }
      continue
    }
    let job
    if (row.key) {
      const key = Pages.parseKey(row.key)
      const v = configured(key)
      job = (v === undefined && key.file === "hypr" ? hyprLiveAsync(row, key) : Promise.resolve(v))
        .then(v => ({ value: v === undefined ? null : Values.formatValue(row, v) }))
    } else job = button ? Promise.resolve({ value: null }) : runNagiAsync(row.get || row.command)
    // a select: its options (an optionsCommand's, or the static ones) and the current value
    // among them
    const opts = row.optionsCommand
      ? runNagiAsync(row.optionsCommand).then(r => r.error ? r : parseOptions(r.value))
      : Promise.resolve(row.type === "select" ? { options: row.options } : null)
    // detailCommand: its output is the row's detail (failing or empty: the static detail)
    const detail = row.detailCommand ? runNagiAsync(row.detailCommand) : Promise.resolve(null)
    jobs.push(Promise.all([job, opts, detail]).then(([r, o, d]) => {
      if (d && d.value) r = Object.assign({}, r, { detail: d.value.split("\n")[0] })
      if (o && o.error) r = Object.assign({}, r, { optionsError: o.error, options: [] })
      else if (o && r.error === undefined) {
        // an empty list stays empty: the row is off with its emptyLabel
        const list = o.options.length ? withCurrent(o.options, r.value) : []
        if (row.optionsCommand || list.length !== row.options.length) r = Object.assign({}, r, { options: list })
      }
      out[row.id] = r
    }))
  }
  await Promise.all(jobs)
  console.log(JSON.stringify(out))
}

// `nagi display primary [<monitor>|--clear] [--json]` (task 41b): the main display, in the
// user's settings.json only (`displays.primary`; it holds the serial: never in the repo).
// Written: settings.lua is regenerated and Hyprland reloaded (writeHypr), and
// default/hypr/displays.lua moves the main workspaces
function cmdPrimary(args) {
  const usage = "usage: nagi display primary [<monitor>|--clear] [--json]"
  const json = args.includes("--json")
  const rest = args.filter(a => a !== "--json")
  if (rest.length > 1) die(usage)
  const r = spawnSync("hyprctl", ["-j", "monitors", "all"], { encoding: "utf8", timeout: 5000 })
  let monitors = []
  try { monitors = JSON.parse(r.stdout) } catch (e) {}
  if (!Array.isArray(monitors)) monitors = []
  if (rest.length === 1) {
    const obj = userOf("settings", true)
    if (rest[0] === "--clear") {
      const u = Values.unsetPath(obj, ["displays", "primary"])
      if (u.changed) writeUser("settings", u.object)
    } else {
      if (rest[0].startsWith("-")) die(usage)
      if (r.status !== 0) die("hyprctl monitors failed: " + String(r.stderr || r.stdout || "").trim())
      const m = Monitors.findOutput(monitors, rest[0])
      if (!m) die("no monitor '" + rest[0] + "' (nagi monitor list)")
      const displays = Object.assign({}, obj.displays && typeof obj.displays === "object" ? obj.displays : {})
      displays.primary = Monitors.primarySelector(m)
      writeUser("settings", Object.assign({}, obj, { displays: displays }))
    }
  }
  const merged = Merge.deepMerge(defaultsOf("settings"), userOf("settings", false))
  const selector = merged.displays && typeof merged.displays.primary === "string" ? merged.displays.primary : ""
  const m = Monitors.primaryOf(monitors, selector)
  const out = {
    primary: selector === "" ? null : {
      port: m ? m.name : null, make: m ? m.make : null, model: m ? m.model : null,
      active: !!m && !m.disabled
    },
    workspaces: Values.primaryWorkspaces(merged.displays)
  }
  if (json) console.log(JSON.stringify(out))
  else if (!out.primary) console.log("nagi: no main display (workspaces: today's rule)")
  else console.log("nagi: main display " + (m ? [m.make, m.model, "(" + m.name + (out.primary.active ? "" : ", off") + ")"].filter(Boolean).join(" ") : "not connected")
    + ", workspaces " + out.workspaces.join(", "))
}

const [verb, ...rest] = process.argv.slice(2)
if (verb === "primary") {
  cmdPrimary(rest)
  process.exit(0)
}
const arity = { pages: [0, 1], values: [1, 1], get: [1, 1], set: [2, 2], reset: [1, 1] }
const usage = "usage: nagi settings open [page] | close | status [--json] | pages [--json] | values <page> | get <key> | set <key> <value> | reset <key|page>"
if (!arity[verb] || rest.length < arity[verb][0] || rest.length > arity[verb][1]) die(usage)
if (verb === "pages") {
  if (rest.length && rest[0] !== "--json") die(usage)
  cmdPages(rest.length === 1)
} else if (verb === "values") cmdValues(rest[0])
else if (verb === "get") cmdGet(rest[0])
else if (verb === "set") cmdSet(rest[0], rest[1])
else cmdReset(rest[0])
