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
const Xkb = load("settings/js/xkb.js")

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
  // a new keymap starts on its first layout: the one in use before is put back
  const kb = o => ["kb_layout", "kb_variant", "kb_options"].map(k => Values.getPath(o || {}, ["input", k])).join("\n")
  const before = name === "hypr" && reloads() && kb(readObject(userFile(name))) !== kb(object) ? mainKeyboard() : null
  writeAtomic(userFile(name), JSON.stringify(object, null, 2) + "\n")
  if (name === "hypr" || name === "settings") writeHypr(name, object)
  if (before) keepLayout(before)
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
    if (old === null ? Values.workspaceRules(merged.workspaces) + Values.displayRules(merged.displays, merged.workspaces) === "" : old === text) return
  }
  writeAtomic(file, text)
  if (reloads()) spawnSync("hyprctl", ["reload"], { stdio: "ignore" })
}

// reload only a Hyprland that loads the file: Nagi's base config (NAGI_HYPR, set by
// default/hypr/env.lua) or the nested session
function reloads() {
  return process.env.NAGI_HYPR === "1" || process.env.NAGI_NESTED === "1"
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

// does this machine have it (a page's, section's or row's `hardware`)? Read from /sys: no process. The
// fake system has everything, unless its test brings a /sys of its own (NAGI_SYSROOT)
function has(hardware) {
  if (!hardware || (process.env.NAGI_FAKE_SYSTEM && !process.env.NAGI_SYSROOT)) return true
  const sys = path.join(process.env.NAGI_SYSROOT || "/", "sys/class")
  const list = d => { try { return fs.readdirSync(path.join(sys, d)) } catch (e) { return [] } }
  const read = f => { try { return fs.readFileSync(path.join(sys, f), "utf8").trim() } catch (e) { return "" } }
  switch (hardware) {
  // the computer's own: a mouse's battery says scope "Device"
  case "battery": return list("power_supply").some(n => read("power_supply/" + n + "/type") === "Battery" && read("power_supply/" + n + "/scope") !== "Device")
  case "bluetooth": return list("bluetooth").some(n => n.startsWith("hci"))
  case "wifi": return list("net").some(n => fs.existsSync(path.join(sys, "net", n, "phy80211")) || fs.existsSync(path.join(sys, "net", n, "wireless")))
  case "camera": return list("video4linux").some(n => n.startsWith("video"))
  }
  return true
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
  return why ? { error: why } : { options: list.map(o => Object.assign({ value: o.value, label: o.label }, typeof o.icon === "string" ? { icon: o.icon } : {})) }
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

// ── keyboard layouts (js/xkb.js) ────────────────────────────────────────

const KB = { layout: ["input", "kb_layout"], variant: ["input", "kb_variant"], options: ["input", "kb_options"] }
// tests: NAGI_XKB_DIR (rules/evdev.lst, symbols/), NAGI_GREETER_SHARE (the installed greeter)
const xkbDir = process.env.NAGI_XKB_DIR || "/usr/share/X11/xkb"
const greeterDir = process.env.NAGI_GREETER_SHARE || "/usr/local/share/nagi-greeter"

function tryRead(file) {
  try { return fs.readFileSync(file, "utf8") } catch (e) { return "" }
}

const xkbRules = () => Xkb.parseRules(tryRead(path.join(xkbDir, "rules", "evdev.lst")))

// { pairs, index } of the main keyboard as it is now, or null
function mainKeyboard() {
  const r = spawnSync("hyprctl", ["devices", "-j"], { encoding: "utf8", timeout: 5000 })
  try {
    const all = JSON.parse(r.stdout).keyboards
    const k = all.find(k => k.main) || all[0]
    return { pairs: Xkb.pairsOf(k.layout, k.variant), index: k.active_layout_index || 0 }
  } catch (e) { return null }
}

// after a reload: the layout that was in use, wherever it is now
function keepLayout(before) {
  const now = mainKeyboard()
  if (!now) return
  const index = Xkb.follow(before.pairs, before.index, now.pairs)
  if (index !== now.index) spawnSync("hyprctl", ["switchxkblayout", "all", String(index)], { stdio: "ignore" })
}

// an input.kb_* string as it applies: hypr.json's, else Hyprland's (user.lua's); null: neither
function kbValue(p) {
  const v = effective({ file: "hypr", path: p }, { type: "text" })
  return typeof v === "string" ? v : null
}

function kbPairs() {
  const layout = kbValue(KB.layout)
  if (layout === null) die("keyboard: can't read the layouts (no Hyprland answers)")
  return Xkb.pairsOf(layout, kbValue(KB.variant) || "")
}

// both keys in one write, always as many variants as layouts
function writePairs(pairs) {
  const text = Xkb.written(pairs)
  let object = userOf("hypr", true)
  for (const k of ["layout", "variant"]) {
    const next = Values.setPath(object, KB[k], text[k])
    if (next.error) die(userFile("hypr") + ": " + next.error)
    object = next.object
  }
  writeUser("hypr", object)
}

// the greeter keeps the keyboard it was installed with: a line when it isn't today's
function greeterNote(pairs) {
  const line = tryRead(path.join(greeterDir, "machine.lua")).split("\n").find(l => l.indexOf("kb_layout") >= 0) || ""
  const field = k => (new RegExp(k + '\\s*=\\s*"([^"]*)"').exec(line) || ["", ""])[1]
  if (field("kb_layout") === "") return ""
  const same = (a, b) => JSON.stringify(Xkb.written(a)) === JSON.stringify(Xkb.written(b))
  return same(Xkb.pairsOf(field("kb_layout"), field("kb_variant")), pairs) ? ""
    : "The login screen keeps its old layouts until you reinstall the greeter: nagi greeter install"
}

// layout and variant exist: in the rules, or as a section of the layout's symbols file
// (br's abnt2 is only there); without either file nothing can be said, so yes
function xkbHas(rules, layout, variant) {
  if (Xkb.knows(rules, layout, variant)) return true
  const symbols = tryRead(path.join(xkbDir, "symbols", layout))
  if (symbols === "") return Object.keys(rules.layouts).length === 0
  return !variant || symbols.indexOf('xkb_symbols "' + variant + '"') >= 0
}

// { layout: the section it is without a variant } ("br": "abnt2"), for the search
function defaultSections(rules) {
  const out = {}
  for (const l of Object.keys(rules.layouts)) {
    const m = /^\s*default\s+(?:\w+\s+)*xkb_symbols\s+"([^"]+)"/m.exec(tryRead(path.join(xkbDir, "symbols", l)))
    if (m && m[1] !== "basic") out[l] = m[1]
  }
  return out
}

// the shortcut that uses Super + Space, or ""
function spaceHolder() {
  const r = spawnSync(path.join(root, "bin", "nagi"), ["keys", "who", "SUPER + SPACE"], { encoding: "utf8" })
  return r.status === 0 ? r.stdout.trim() : ""
}

// `nagi keyboard init <layouts> [variants] [options]` (install.sh, once): the system installer's
// keyboard, "br" or "us,br" "intl,", only while nobody chose one, in the pages or in user.lua. No Hyprland asked
function keyboardInit(rules, [layouts, variants, options]) {
  const object = userOf("hypr", true)
  const userLua = tryRead(path.join(process.env.NAGI_HYPR_USER_DIR
    || path.join(process.env.XDG_CONFIG_HOME || path.join(process.env.HOME, ".config"), "hypr"), "user.lua"))
  if (Values.getPath(object, KB.layout) !== undefined || /^(?!\s*--).*\bkb_layout\b/m.test(userLua))
    return console.log("nagi: keyboard: yours, left alone")
  const pairs = Xkb.pairsOf(layouts, variants).slice(0, Xkb.MAX)
  const bad = pairs.find(p => !/^[A-Za-z0-9_-]+$/.test(p.layout) || !/^[A-Za-z0-9_-]*$/.test(p.variant) || !xkbHas(rules, p.layout, p.variant))
  if (bad || pairs.length === 0) die("keyboard: no layout '" + (bad ? bad.layout + (bad.variant ? " " + bad.variant : "") : layouts) + "' (nagi keyboard available)")
  const text = Xkb.written(pairs)
  let next = object
  for (const [key, value] of [[KB.layout, text.layout], [KB.variant, text.variant]].concat(options ? [[KB.options, options]] : [])) {
    const r = Values.setPath(next, key, value)
    if (r.error) die(userFile("hypr") + ": " + r.error)
    next = r.object
  }
  // us as it comes is Hyprland's own default: nothing to write
  if (text.layout !== "us" || text.variant !== "" || options) writeUser("hypr", next)
  console.log("nagi: keyboard " + pairs.map(p => Xkb.nameOf(rules, p.layout, p.variant)).join(" · "))
}

const KEYBOARD_USAGE = "usage: nagi keyboard list [--json] | available [--json] | add <layout> [variant] | remove <layout> [variant]"
  + " | move <layout> [variant] up|down | switch-key [none|alt+alt|super+space] | switch-key --list [--json]"
  + " | init <layouts> [variants] [options]"

function cmdKeyboard(args) {
  const json = args[args.length - 1] === "--json"
  const [verb, ...rest] = json ? args.slice(0, -1) : args
  const usage = () => die(KEYBOARD_USAGE)
  if (json && !(["list", "available"].includes(verb) || (verb === "switch-key" && rest[0] === "--list"))) usage()
  const rules = xkbRules()
  const named = p => Object.assign({ name: Xkb.nameOf(rules, p.layout, p.variant) }, p)
  const lines = list => list.map(p => (p.layout + (p.variant ? " " + p.variant : "")).padEnd(24) + p.name).join("\n")

  if (verb === "list" && rest.length === 0) {
    const pairs = kbPairs()
    const list = pairs.map(named)
    const note = greeterNote(pairs)
    if (json) return console.log(JSON.stringify({ layouts: list, max: Xkb.MAX, note: note }))
    console.log(lines(list))
    if (note) console.error("nagi: " + note)
    return
  }
  if (verb === "available" && rest.length === 0) {
    const list = Xkb.available(rules, defaultSections(rules))
    return console.log(json ? JSON.stringify(list) : lines(list))
  }
  if (verb === "add" || verb === "remove" || verb === "move") {
    const dir = verb === "move" ? rest.pop() : ""
    if (rest.length < 1 || rest.length > 2 || (verb === "move" && dir !== "up" && dir !== "down")) usage()
    const [layout, variant] = rest
    if (!rest.every((w, i) => /^[A-Za-z0-9_-]+$/.test(w) || (i === 1 && w === ""))) usage()
    const pairs = kbPairs()
    if (verb === "add" && !xkbHas(rules, layout, variant))
      die("keyboard: no layout '" + layout + (variant ? " " + variant : "") + "' (nagi keyboard available)")
    const next = verb === "add" ? Xkb.added(pairs, layout, variant)
      : verb === "remove" ? Xkb.removed(pairs, layout, variant) : Xkb.moved(pairs, layout, variant, dir)
    if (next.error) die("keyboard: " + next.error)
    writePairs(next.pairs)
    return console.log("nagi: keyboard layouts " + next.pairs.map(p => named(p).name).join(" · "))
  }
  if (verb === "init" && rest.length >= 1 && rest.length <= 3) return keyboardInit(rules, rest)
  if (verb !== "switch-key" || rest.length > 1) usage()
  const options = kbValue(KB.options)
  if (options === null) die("keyboard: can't read the options (no Hyprland answers)")
  if (rest.length === 0) return console.log(Xkb.switchKey(options))
  if (rest[0] === "--list") {
    const list = Xkb.switchChoices(rules, options, spaceHolder() !== "")
    return console.log(json ? JSON.stringify(list) : list.map(o => o.value.padEnd(24) + o.label).join("\n"))
  }
  const word = rest[0]
  if (word !== Xkb.switchKey(options)) {
    if (!Xkb.SWITCH.some(s => s.value === word)) die("keyboard: '" + word + "' is not one of " + Xkb.SWITCH.map(s => s.value).join(", "))
    const holder = word === "super+space" ? spaceHolder() : ""
    if (holder) die("keyboard: Super + Space is used by " + holder)
    const next = Values.setPath(userOf("hypr", true), KB.options, Xkb.withSwitchKey(options, word))
    if (next.error) die(userFile("hypr") + ": " + next.error)
    writeUser("hypr", next.object)
  }
  console.log("nagi: keyboard switch key " + word)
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
    // layouts and variants are pairs: setting one writes both
    const kb = key.file === "hypr" ? key.path.join(".") : ""
    if (kb === "input.kb_layout" || kb === "input.kb_variant") {
      const pairs = kbPairs()
      const next = kb === "input.kb_layout" ? Xkb.withLayouts(pairs, parsed.value) : Xkb.withVariants(pairs, parsed.value)
      if (next.error) die(name + ": " + next.error)
      writePairs(next.pairs)
      console.log("nagi: " + name + " = " + (Xkb.written(next.pairs)[kb === "input.kb_layout" ? "layout" : "variant"] || "\"\""))
      return
    }
    const next = Values.setPath(userOf(key.file, true), key.path, parsed.value)
    if (next.error) die(userFile(key.file) + ": " + next.error)
    if (key.file === "settings") {
      const merged = Merge.deepMerge(defaultsOf("settings"), next.object)
      const why = Values.idleOrderError(merged)
      if (why) die(name + ": idle " + why)
      const time = key.path.length === 3 && key.path[0] === "appearance" && key.path[1] === "auto" ? Values.autoTimeError(merged, key.path[2]) : ""
      if (time) die(name + ": " + time)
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
      // the layouts and their variants go together
      const paths = [key.path]
      if (row.key === "hypr.input.kb_layout") paths.push(KB.variant)
      if (row.key === "hypr.input.kb_variant") paths.push(KB.layout)
      for (const p of paths) {
        const r = Values.unsetPath(f.object, p)
        if (!r.changed) continue
        f.object = r.object
        f.changed = true
        done.push([key.file].concat(p).join("."))
      }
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

// a folder row's path as shown: home as "~"
function tilde(p) {
  return home && (p === home || p.startsWith(home + "/")) ? "~" + p.slice(home.length) : p
}
function isFolder(p) {
  try { return fs.statSync(p.replace(/^~(?=\/|$)/, home)).isDirectory() } catch (e) { return false }
}

function cmdPages(json) {
  // what this machine doesn't have is not in the window, nor an `optional` row whose tool isn't here
  const all = pages().filter(p => has(p.hardware))
  for (const p of all) {
    // a page's view is drawn after its first section, and its command is about it: they go with it
    if (p.sections.length && !has(p.sections[0].hardware) && p.view) { delete p.view; delete p.command }
    p.sections = p.sections.filter(s => has(s.hardware))
    for (const s of p.sections) s.rows = s.rows.filter(r => has(r.hardware) && !(r.optional && missing(r)))
  }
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
    // (its detail, or how many things it acts on)
    const button = (row.type === "button" || row.type === "link") && (row.detailCommand || row.count)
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
    const count = row.count ? runNagiAsync(row.count.command) : Promise.resolve(null)
    // automaticCommand: what applies while nothing is chosen
    const auto = row.automaticCommand ? runNagiAsync(row.automaticCommand) : Promise.resolve(null)
    jobs.push(Promise.all([job, opts, detail, count, auto]).then(([r, o, d, n, a]) => {
      if (a && a.value) r = Object.assign({}, r, { automatic: a.value.split("\n")[0] })
      if (n && /^\d+$/.test(n.value)) r = Object.assign({}, r, { count: Number(n.value) })
      if (d && d.value) r = Object.assign({}, r, { detail: d.value.split("\n")[0] })
      // a folder: where it is (its detailCommand's output, else the value), and whether it is there
      if (row.type === "folder" && r.error === undefined) {
        const at = r.detail || r.value || ""
        if (at) r = Object.assign({}, r, { detail: tilde(at) }, isFolder(at) ? {} : { absent: true })
      }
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
    workspaces: Object.entries(Values.workspaceChoices(merged.displays, merged.workspaces)).filter(e => e[1] === "main").map(e => Number(e[0]))
  }
  if (json) console.log(JSON.stringify(out))
  else if (!out.primary) console.log("nagi: no main display (workspaces: today's rule)")
  else console.log("nagi: main display " + (m ? [m.make, m.model, "(" + m.name + (out.primary.active ? "" : ", off") + ")"].filter(Boolean).join(" ") : "not connected")
    + ", workspaces " + out.workspaces.join(", "))
}

// `nagi workspace monitor [<id>] [main|second|<monitor>] [--json]` (task 47c): each workspace's
// monitor, in the user's settings.json only (`displays.workspaceMonitors`; a monitor is kept by
// make, model and serial, and neither the output nor --json ever shows the serial)
const Spaces = load("windows/js/workspaces.js")

// its own text (style "custom"), the bar's name for it, the one Hyprland has (`hypr`: id → a
// name of the user's config), else the style's; "": just its number
function workspaceName(id, merged, hypr) {
  const style = merged.workspaces || {}
  const own = Spaces.label(id, "", style)
  if (style.style === "custom" && own !== String(id)) return own
  const names = {}
  const bar = readObject(userFile("bar")) || defaultsOf("bar")
  for (const part of ["left", "center", "right"])
    for (const e of bar[part] || []) if (e && e.id === "workspaces" && e.names) Object.assign(names, e.names)
  if (typeof names[id] === "string" && names[id]) return names[id]
  if (hypr[id]) return hypr[id]
  return own === String(id) ? "" : own
}

function hyprJson(what) {
  const r = spawnSync("hyprctl", ["-j", what], { encoding: "utf8", timeout: 5000 })
  try {
    const v = JSON.parse(r.stdout)
    return Array.isArray(v) ? v : []
  } catch (e) { return [] }
}

// `nagi workspace add [<id>]` (no id: the lowest free one) and `remove <id>`: settings.json
// `workspaces.ids`. A removed one keeps its label and monitor for when it comes back, and its
// windows: it is only no longer kept, listed or placed
function cmdWorkspaceList(verb, args) {
  const usage = verb === "add" ? "usage: nagi workspace add [<1-99>]" : "usage: nagi workspace remove <id>"
  if (args.length > 1 || (verb === "remove" && !args.length) || (args.length && !/^[1-9][0-9]?$/.test(args[0]))) die(usage)
  const obj = userOf("settings", true)
  const merged = Merge.deepMerge(defaultsOf("settings"), obj)
  const ids = Values.workspaceIds(merged.workspaces, merged.displays)
  let id = args.length ? Number(args[0]) : 1
  if (!args.length) while (ids.includes(id)) id++
  if (id > 99) die("no free workspace: 1 to 99 are all there")
  if (verb === "add" && ids.includes(id)) die("workspace " + id + " is already there")
  if (verb === "remove" && !ids.includes(id)) die("no workspace " + id + " (nagi workspace monitor)")
  if (verb === "remove" && ids.length === 1) die("workspace " + id + " is the last one")
  writeIds(obj, verb === "add" ? ids.concat(id) : ids.filter(x => x !== id))
  console.log("nagi: workspace " + id + (verb === "add" ? " added" : " removed"))
}

// settings.json with `workspaces.ids`; the default list isn't written
function withIds(obj, ids) {
  const list = ids.slice().sort((a, b) => a - b)
  const displays = Merge.deepMerge(defaultsOf("settings"), obj).displays
  const next = JSON.stringify(list) === JSON.stringify(Values.workspaceIds(null, displays)) ? Values.unsetPath(obj, ["workspaces", "ids"])
    : Values.setPath(obj, ["workspaces", "ids"], list)
  if (next.error) die(userFile("settings") + ": " + next.error)
  return next.object
}
function writeIds(obj, ids) {
  writeUser("settings", withIds(obj, ids))
}

// `nagi workspace label <id> [<text>]`: no text clears it
function cmdWorkspaceLabel(args) {
  if (args.length < 1 || args.length > 2 || !/^[1-9][0-9]?$/.test(args[0])) die("usage: nagi workspace label <1-99> [text]")
  const text = String(args[1] || "").trim()
  if (text.length > 32) die("a label has at most 32 characters")
  if (/[\u0000-\u001f\u007f]/.test(text)) die("a label is one line of text")
  const obj = userOf("settings", true)
  const at = ["workspaces", "labels", args[0]]
  const next = text === "" ? Values.unsetPath(obj, at) : Values.setPath(obj, at, text)
  if (next.error) die(userFile("settings") + ": " + next.error)
  if (next.changed !== false) writeUser("settings", next.object)
  console.log("nagi: workspace " + args[0] + (text === "" ? ": label cleared" : ": " + text))
}

// the lid, read as default/hypr/displays.lua does (NAGI_LID_FILE: nested only)
function lidClosed() {
  const file = process.env.NAGI_NESTED === "1" ? process.env.NAGI_LID_FILE : ""
  const base = "/proc/acpi/button/lid"
  try {
    const files = file ? [file] : fs.readdirSync(base).map(d => path.join(base, d, "state"))
    return files.some(f => fs.readFileSync(f, "utf8").includes("closed"))
  } catch (e) { return false }
}

function cmdWorkspaceMonitor(args) {
  const usage = "usage: nagi workspace monitor [<id> [main|second|<monitor>]] [--json]"
  const json = args.includes("--json")
  const rest = args.filter(a => a !== "--json")
  if (rest.length > 2 || (rest.length && !/^[1-9][0-9]?$/.test(rest[0]))) die(usage)
  const r = spawnSync("hyprctl", ["-j", "monitors", "all"], { encoding: "utf8", timeout: 5000 })
  let monitors = []
  try { monitors = JSON.parse(r.stdout) } catch (e) {}
  if (!Array.isArray(monitors)) monitors = []
  const id = rest.length ? Number(rest[0]) : 0
  if (rest.length === 2) {
    const word = rest[1]
    const obj = userOf("settings", true)
    const now = Merge.deepMerge(defaultsOf("settings"), obj)
    const main = Values.primaryWorkspaces(now.displays)
    const ids = Values.workspaceIds(now.workspaces, now.displays)
    let value = word
    if (word !== "main" && word !== "second") {
      if (word.startsWith("-")) die(usage)
      if (r.status !== 0) die("hyprctl monitors failed: " + String(r.stderr || r.stdout || "").trim())
      const m = Monitors.findOutput(monitors, word)
      if (!m) die("no monitor '" + word + "' (nagi monitor list)")
      value = { monitor: Monitors.primarySelector(m), port: m.name, model: String(m.model || "") }
    }
    // what the workspace would be without an entry of its own: then none is kept
    const implied = main.includes(id) ? "main" : "second"
    const next = value === implied ? Values.unsetPath(obj, ["displays", "workspaceMonitors", String(id)])
      : Values.setPath(obj, ["displays", "workspaceMonitors", String(id)], value)
    if (next.error) die(userFile("settings") + ": " + next.error)
    // a monitor for one that isn't there adds it
    if (!ids.includes(id)) writeIds(next.object, ids.concat(id))
    else if (next.changed !== false) writeUser("settings", next.object)
  }

  const merged = Merge.deepMerge(defaultsOf("settings"), userOf("settings", false))
  const displays = merged.displays || {}
  const choices = Values.workspaceChoices(displays, merged.workspaces)
  const own = displays.workspaceMonitors || {}
  const spaces = hyprJson("workspaces")
  const names = {}
  for (const w of hyprJson("workspacerules")) if (w.defaultName) names[w.workspaceString] = String(w.defaultName)
  for (const w of spaces) if (w.id > 0 && w.name && w.name !== String(w.id)) names[w.id] = String(w.name)
  const labels = merged.workspaces.labels || {}
  const internal = process.env.NAGI_NESTED === "1" ? process.env.NAGI_INTERNAL || "" : ""
  const closed = lidClosed()
  const on = monitors.filter(m => !m.disabled).map(m => Object.assign({}, m, { mirror: !!m.mirrorOf && m.mirrorOf !== "none" }))
  const primary = typeof displays.primary === "string" ? displays.primary.trim() : ""
  const entry = n => {
    const c = choices[n]
    const at = spaces.find(w => w.id === n)
    let monitor = null
    if (c && c !== "main" && c !== "second") {
      const m = Monitors.primaryOf(monitors, c)
      const kept = own[n] || {}
      monitor = { port: m ? m.name : String(kept.port || ""), model: m ? String(m.model || "") : String(kept.model || ""),
        connected: !!m && !m.disabled }
    }
    return { id: n, name: workspaceName(n, merged, names), label: labels[n] === undefined ? "" : String(labels[n]), choice: !c ? "none" : c === "main" || c === "second" ? c : "monitor", monitor: monitor,
      port: Monitors.workspacePort(on, c, primary, closed, internal),
      on: at ? at.monitor : null }
  }
  const listed = id ? [id] : Object.keys(choices).map(Number)
  const out = {
    workspaces: listed.sort((a, b) => a - b).map(entry),
    monitors: Monitors.litMonitors(on, closed, internal).map(m => ({ port: m.name, model: String(m.model || "") })),
    primary: primary !== "",
    custom: merged.workspaces.style === "custom"
  }
  if (json) return console.log(JSON.stringify(out))
  // where each one is now: the monitor chosen, or the one that stands in for it
  const where = w => {
    const m = out.monitors.find(x => x.port === w.port)
    return m ? [m.port, m.model].filter(Boolean).join(" · ") : "Not set"
  }
  console.log(out.workspaces.map(w => "nagi: workspace " + w.id + (w.name ? " (" + w.name + ")" : "") + ": " + where(w)).join("\n"))
}

const [verb, ...rest] = process.argv.slice(2)
if (verb === "workspace-add" || verb === "workspace-remove") {
  cmdWorkspaceList(verb.slice(10), rest)
  process.exit(0)
}
if (verb === "workspace-label") {
  cmdWorkspaceLabel(rest)
  process.exit(0)
}
if (verb === "workspace-monitor") {
  cmdWorkspaceMonitor(rest)
  process.exit(0)
}
if (verb === "primary") {
  cmdPrimary(rest)
  process.exit(0)
}
if (verb === "keyboard") {
  cmdKeyboard(rest)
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
