#!/usr/bin/env node
// ╔══════════════════════════════════════════════════════════════════════╗
// ║                              NAGI KEYS                               ║
// ╠══════════════════════════════════════════════════════════════════════╣
// ║  [--json|--markdown [--defaults]|--caps <description>]               ║
// ║      the described binds of the running Hyprland (or the defaults)   ║
// ║  list [--json]      every shortcut: Nagi's, the launcher's, user.lua ║
// ║  set <id> <keys|none> · on|off <id> · reset <id|--all>               ║
// ║  scheme [super|hyper]   the launcher's six keys: SUPER, or HYPR      ║
// ║  who <keys>         what uses a combination ("": free)               ║
// ║  opens <id>…        "Opens with <keys>" of the ones that are on      ║
// ║  apply              writes <config>/hypr/keys.lua from keys.json     ║
// ║  check [--json]     what `nagi doctor` says                          ║
// ║  Format: docs/agents/hypr.md, "The user's keys".                     ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Env (tests): NAGI_CONFIG_DIR, XDG_CONFIG_HOME, NAGI_PATH, NAGI_LAUNCHER_BINDS (a file with
// `hyprctl binds -j`'s answer, instead of asking Hyprland).
// The repo's files are only read; written: <config>/keys.json and <config>/hypr/keys.lua.
import { readFileSync, writeFileSync, mkdirSync, renameSync, realpathSync, existsSync, statSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { homedir } from "node:os"
import vm from "node:vm"

const REPO = process.env.NAGI_PATH || join(dirname(fileURLToPath(import.meta.url)), "..")
const HOME = process.env.HOME || homedir()
const CONFIG = process.env.NAGI_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(HOME, ".config"), "nagi")
const USER_FILE = join(CONFIG, "keys.json")
const LUA_FILE = join(CONFIG, "hypr/keys.lua")
const LAUNCHER_FILE = join(CONFIG, "launcher.json")
const LAUNCHER_TAG = "Nagi launcher: "

// `nagi keys scheme hyper`: the six keys for who has HYPR (CTRL + ALT + SUPER) on one key.
// The other scheme, "super", is Nagi's defaults (bindings.lua, default/nagi/launcher.json).
const HYPER = {
  "launcher": "HYPR + SPACE",
  "nagi-menu": "HYPR + SHIFT + SPACE",
  "apps/apps": "HYPR + A",
  "clipboard/clipboard": "HYPR + SHIFT + V",
  "downloads/downloads": "HYPR + SHIFT + D",
  "screenshots/screenshots": "HYPR + SHIFT + S"
}

function fail(text, code = 1) {
  console.error("nagi: keys: " + text)
  process.exit(code)
}

const ctx = vm.createContext({})
for (const f of ["js/combo.js", "services/js/keys.js"])
  vm.runInContext(readFileSync(join(REPO, "shell", f), "utf8"), ctx, { filename: f })

const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v)
const plain = v => JSON.parse(JSON.stringify(v))
const readComb = spec => ctx.read(spec)
const capsFor = spec => Array.from(ctx.capsFor(spec)).map(c => c.replace(/^XF86/, ""))
const same = (a, b) => ctx.same(a, b)

// ------------------------------------------------------------------ the three sources

// every bind of bindings.lua with its default key (bin/nagi-binds.lua runs the file)
let registryCache
function registry() {
  if (registryCache) return registryCache
  const r = spawnSync("lua", [join(REPO, "bin/nagi-binds.lua"), REPO], { encoding: "utf8" })
  if (r.error) fail("needs 'lua' (not in PATH; package: lua)")
  if (r.status !== 0) fail("default/hypr/bindings.lua cannot be read: " + r.stderr.trim().split("\n")[0])
  return (registryCache = JSON.parse(r.stdout))
}
const editable = () => registry().filter(b => b.id !== "")

// keys.json: { "<id>": { "keys": "SUPER + X" | "" (none), "on": false } }
function readUser() {
  let text
  try { text = readFileSync(USER_FILE, "utf8") } catch { return { entries: {}, problems: [], valid: true } }
  let v
  try { v = JSON.parse(text) } catch { v = null }
  if (!isObject(v)) return { entries: {}, problems: [USER_FILE + " is not a JSON object: the default keys are used"], valid: false }
  return { entries: v, problems: [], valid: true }
}

// id → { keys ("" none), on } as it applies, and what was wrong in keys.json
function resolve(entries) {
  const list = editable()
  const byId = new Map(list.map(b => [b.id, b]))
  const problems = []
  const eff = new Map(list.map(b => [b.id, { keys: b.keys, on: true }]))
  for (const [id, e] of Object.entries(entries)) {
    if (!byId.has(id)) { problems.push(`${id}: no such bind, ignored`); continue }
    if (!isObject(e)) { problems.push(`${id}: not an object, ignored`); continue }
    const own = eff.get(id)
    if (e.keys !== undefined) {
      if (e.keys === "" || e.keys === "none") own.keys = ""
      else {
        const c = ctx.parse(e.keys)
        const why = ctx.problem(c)
        if (why) problems.push(`${id}: "${e.keys}" ${why}, the default is used`)
        else own.keys = c.combo
      }
    }
    if (e.on !== undefined) {
      if (typeof e.on === "boolean") own.on = e.on
      else problems.push(`${id}: "on" is true or false`)
    }
  }
  // two of Nagi's binds on one key: the changed one goes back to its default
  for (let again = true; again;) {
    again = false
    const seen = []
    for (const [id, own] of eff) {
      if (!own.on || !own.keys) continue
      const c = readComb(own.keys)
      const twin = seen.find(s => same(s.c, c))
      if (!twin) { seen.push({ id, c }); continue }
      const moved = [id, twin.id].find(x => !same(readComb(eff.get(x).keys), readComb(byId.get(x).keys)))
      if (!moved) continue
      problems.push(`${moved}: ${eff.get(moved).keys} is used by ${byId.get(moved === id ? twin.id : id).description}, the default is used`)
      eff.get(moved).keys = byId.get(moved).keys
      again = true
      break
    }
  }
  return { eff, problems }
}

function liveBinds() {
  let list
  if (process.env.NAGI_LAUNCHER_BINDS) {
    try { list = JSON.parse(readFileSync(process.env.NAGI_LAUNCHER_BINDS, "utf8")) } catch { return null }
  } else {
    const r = spawnSync("hyprctl", ["binds", "-j"], { encoding: "utf8" })
    try { list = r.status === 0 ? JSON.parse(r.stdout) : null } catch { list = null }
  }
  if (!Array.isArray(list)) return null
  return list.filter(b => (b.submap || "") === "").map(b => ({
    mods: b.modmask || 0, key: b.keycode > 0 && !b.key ? "CODE:" + b.keycode : String(b.key || "").toUpperCase(),
    raw: b.keycode > 0 && !b.key ? "code:" + b.keycode : String(b.key || ""),
    description: String(b.description || ""), mouse: !!b.mouse, release: !!b.release
  }))
}

const spelled = b => ctx.written(b.mods, b.raw)

// which live binds are Nagi's (by name and by key: the one in force or the default) and
// which are the user's; the launcher's own are neither
function classify(live, eff) {
  const out = { claimed: new Map(), user: [], loaded: false, live: live !== null }
  if (live === null) return out
  const rest = live.filter(b => !b.description.startsWith(LAUNCHER_TAG))
  for (const r of registry()) {
    const wanted = [r.keys]
    if (r.id && eff.get(r.id).keys) wanted.unshift(eff.get(r.id).keys)
    for (const spec of wanted) {
      const c = readComb(spec)
      const i = rest.findIndex(b => b.description === r.description && same(b, c))
      if (i < 0) continue
      if (!out.claimed.has(r)) out.claimed.set(r, [])
      out.claimed.get(r).push(rest.splice(i, 1)[0])
      break
    }
  }
  out.user = rest
  // Hyprland runs Nagi's config: most of its binds are there (a few bound by hand, as the
  // visual shots do, are not)
  out.loaded = out.claimed.size > registry().length / 2
  return out
}

function launcherTable() {
  const r = spawnSync(process.execPath, [join(REPO, "bin/nagi-launcher.mjs"), "shortcuts", "table", "--json"],
    { encoding: "utf8", env: Object.assign({}, process.env, { NAGI_PATH: REPO, NAGI_CONFIG_DIR: CONFIG }) })
  try { return JSON.parse(r.stdout).commands } catch { return [] }
}

function state() {
  const user = readUser()
  const { eff, problems } = resolve(user.entries)
  return { user, eff, problems: user.problems.concat(problems), at: classify(liveBinds(), eff) }
}

// ------------------------------------------------------------------ the list

// one row per bind that may change, one per fixed action, per launcher command, per user bind
function rows(s) {
  const out = []
  const user = s.at.user.slice()
  const launcher = launcherTable()
  const fixed = new Map()
  for (const r of registry()) {
    if (r.id === "") {
      const id = r.group || "fixed." + r.description.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
      if (!fixed.has(id)) fixed.set(id, [])
      fixed.get(id).push(r)
      continue
    }
    const own = s.eff.get(r.id)
    const row = { id: r.id, name: r.description, category: r.category, origin: "nagi", keys: own.keys, default: r.keys,
                  enabled: own.on && own.keys !== "", editable: true, reason: "",
                  changed: !own.on || !same(readComb(own.keys), readComb(r.keys)) }
    if (s.at.loaded && own.on && own.keys) {
      const got = s.at.claimed.get(r)
      if (!got) {
        const moved = user.findIndex(b => b.description === r.description)
        const c = readComb(own.keys)
        const over = user.find(b => same(b, c))
        Object.assign(row, { editable: false, changed: false, enabled: moved >= 0 })
        if (moved >= 0) Object.assign(row, { keys: spelled(user.splice(moved, 1)[0]), reason: "Set in user.lua" })
        else Object.assign(row, { keys: "", reason: over ? "Replaced in user.lua" : "Removed in user.lua" })
      } else if (!same(got[0], readComb(own.keys))) {
        Object.assign(row, { keys: spelled(got[0]), reason: "Not applied yet: nagi keys apply" })
      } else if (user.some(b => !b.release && same(b, got[0]))) row.reason = "Also bound in user.lua"
    }
    out.push(row)
  }
  for (const [id, list] of fixed) {
    const first = readComb(list[0].keys)
    let keys = list[0].keys, caps = capsFor(list[0].keys)
    if (list.length > 1) {
      const digits = list.every(r => /^\d$/.test(readComb(r.keys).key))
      caps = caps.slice(0, -1).concat([digits ? "1 … 0" : "Arrows"])
      keys = ctx.written(first.mods, digits ? "1…0" : "arrows")
    }
    const missing = s.at.loaded && list.some(r => !s.at.claimed.get(r))
    out.push({ id, name: list[0].name || list[0].description, category: list[0].category, origin: "nagi", keys, caps,
               default: keys, enabled: true, editable: false, changed: false,
               reason: missing ? "Changed in user.lua" : list[0].reason })
  }
  for (const c of launcher)
    out.push({ id: c.key, name: c.name, category: c.extension, origin: "launcher", icon: c.icon, tint: c.tint, alias: c.alias,
               keys: c.shortcut, default: c.default, enabled: c.on && c.shortcut !== "", editable: true,
               changed: c.changed, reason: c.reason })
  user.forEach((b, i) => out.push({
    id: "user." + (i + 1), name: b.description || "Unnamed bind", category: "user.lua", origin: "user",
    keys: spelled(b), default: "", enabled: true, editable: false, changed: false, reason: "Set in user.lua"
  }))
  for (const row of out) {
    if (row.caps === undefined) row.caps = row.keys ? capsFor(row.keys) : []
    row.defaultCaps = row.default ? capsFor(row.default) : []
    if (row.alias === undefined) row.alias = ""
  }
  return out
}

// ------------------------------------------------------------------ who holds a key

// every key in use but those of `id` (one or a list): [{ mods, key, name }]
function taken(s, id) {
  const out = []
  const skip = [].concat(id).filter(i => i !== "")
  for (const r of registry()) {
    if (skip.includes(r.id)) continue
    const got = s.at.claimed.get(r)
    if (got) for (const b of got) out.push({ mods: b.mods, key: b.key, name: r.name || r.description })
    const own = r.id ? s.eff.get(r.id) : { keys: r.keys, on: true }
    // not in Hyprland (not asked, not Nagi's, not applied yet): what the files say
    if (own.on && own.keys && !(s.at.loaded && !got)) {
      const c = readComb(own.keys)
      out.push({ mods: c.mods, key: c.key, name: r.name || r.description })
    }
  }
  for (const b of s.at.user)
    if (!b.release) out.push({ mods: b.mods, key: b.key, name: (b.description || "a bind") + " (user.lua)" })
  for (const c of launcherTable()) {
    if (skip.includes(c.key) || !c.on || c.state !== "ok") continue
    const k = readComb(c.shortcut)
    out.push({ mods: k.mods, key: k.key, name: c.name + " (launcher)" })
  }
  return out
}

function mustBeFree(s, id, spec) {
  const held = ctx.holder(readComb(spec), taken(s, id))
  if (held) fail(`${id}: ${spec} is used by ${held.name}`)
}

// ------------------------------------------------------------------ writing

// atomic, through a symlink (a config kept in dotfiles stays a link)
function write(file, text) {
  let target = file
  try { target = realpathSync(file) } catch {}
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target + ".tmp", text)
  renameSync(target + ".tmp", target)
}

function luaText(eff) {
  const lines = []
  for (const b of editable()) {
    const own = eff.get(b.id)
    const parts = []
    if (!same(readComb(own.keys), readComb(b.keys))) parts.push("keys = " + JSON.stringify(own.keys))
    if (!own.on) parts.push("off = true")
    if (parts.length) lines.push(`  [${JSON.stringify(b.id)}] = { ${parts.join(", ")} },`)
  }
  return "-- Written by `nagi keys` from " + USER_FILE + ". Don't edit: use\n" +
    "-- `nagi keys set|on|off|reset`, or `nagi keys apply` after editing keys.json.\n" +
    "return {\n" + lines.map(l => l + "\n").join("") + "}\n"
}

function launcher(...args) {
  spawnSync(process.execPath, [join(REPO, "bin/nagi-launcher.mjs"), "shortcuts", ...args],
    { stdio: ["ignore", "ignore", "inherit"], env: Object.assign({}, process.env, { NAGI_PATH: REPO, NAGI_CONFIG_DIR: CONFIG }) })
}

function apply(entries) {
  const { eff, problems } = resolve(entries)
  write(LUA_FILE, luaText(eff))
  // reload only a Hyprland that loads the file: Nagi's base config, or nested
  if (process.env.NAGI_HYPR === "1" || process.env.NAGI_NESTED === "1") spawnSync("hyprctl", ["reload"], { stdio: "ignore" })
  // a key freed or taken changes which launcher shortcuts fit
  launcher("apply", "--if-changed")
  return problems
}

// ------------------------------------------------------------------ commands

function change(verb, id, value) {
  if (id && id.includes("/")) {   // a launcher command: launcher.json's
    const args = verb === "set" ? ["set", id, value] : [verb, id]
    const r = spawnSync(process.execPath, [join(REPO, "bin/nagi-launcher.mjs"), "shortcuts", ...args],
      { encoding: "utf8", env: Object.assign({}, process.env, { NAGI_PATH: REPO, NAGI_CONFIG_DIR: CONFIG }) })
    if (r.status !== 0) fail((r.stderr.trim() || r.stdout.trim()).replace(/^nagi: (launcher: )?/, ""))
    process.stdout.write(r.stdout)
    return
  }
  const s = state()
  if (!s.user.valid) fail(USER_FILE + " is not a JSON object: fix it first")
  const entries = Object.assign({}, s.user.entries)

  if (verb === "reset" && id === "--all") {
    apply({})
    write(USER_FILE, "{}\n")
    console.log("nagi: keys: every Nagi bind is back to its default")
    return
  }

  const bind = editable().find(b => b.id === id)
  if (!bind) fail(registry().some(b => b.group === id) || id.startsWith("fixed.") || id.startsWith("user.")
    ? `${id} is read only` : `no bind '${id}' (nagi keys list)`)
  if (s.at.loaded) {
    const row = rows(s).find(r => r.id === id)
    if (row && !row.editable) fail(`${id}: ${row.reason.toLowerCase()}`)
  }
  const own = Object.assign({}, isObject(entries[id]) ? entries[id] : {})
  const eff = s.eff.get(id)

  if (verb === "set") {
    const none = ["", "none", "-"].includes(String(value).trim().toLowerCase())
    if (none) own.keys = ""
    else {
      const c = ctx.parse(value)
      const why = ctx.problem(c)
      if (why) fail(`${id}: ${value} ${why}`)
      mustBeFree(s, id, c.combo)
      if (same(c, readComb(bind.keys))) delete own.keys
      else own.keys = c.combo
    }
    delete own.on
  } else if (verb === "off") own.on = false
  else if (verb === "on") {
    if (!eff.keys) fail(`${id} has no key`)
    mustBeFree(s, id, eff.keys)
    delete own.on
  } else {   // reset
    mustBeFree(s, id, bind.keys)
    delete own.keys
    delete own.on
  }
  if (Object.keys(own).length) entries[id] = own
  else delete entries[id]
  write(USER_FILE, JSON.stringify(entries, null, 2) + "\n")
  apply(entries)
  const now = resolve(entries).eff.get(id)
  console.log(`nagi: ${id}: ${now.keys || "no key"}${now.on ? "" : " (off)"}`)
}

// ------------------------------------------------------------------ the scheme

// Hyprland still runs an older bindings.lua (an update without a reload): its launcher key
// would look like one of user.lua's. As `nagi doctor`'s hypr-loaded
function reloadIfBehind() {
  if (process.env.NAGI_LAUNCHER_BINDS || (process.env.NAGI_HYPR !== "1" && process.env.NAGI_NESTED !== "1")) return
  const r = spawnSync("hyprctl", ["eval", 'error("nagi_loaded=" .. tostring(nagi_loaded))'], { encoding: "utf8" })
  const m = /nagi_loaded=(\d+)/.exec((r.stdout || "") + (r.stderr || ""))
  if (m && Number(m[1]) < Math.floor(statSync(join(REPO, "default/hypr/bindings.lua")).mtimeMs / 1000))
    spawnSync("hyprctl", ["reload"], { stdio: "ignore" })
}

// the six, each { id, name, keys, at: super | hyper | custom, why: "" or what keeps it out }
function schemeRows(s) {
  const list = rows(s)
  return Object.keys(HYPER).map(id => {
    const row = list.find(r => r.id === id)
    const own = s.eff.get(id) || { keys: row.keys, on: row.enabled || row.keys === "" }
    const c = own.keys ? readComb(own.keys) : null
    const at = c && same(c, readComb(row.default)) ? "super" : c && same(c, readComb(HYPER[id])) ? "hyper" : "custom"
    const why = !row.editable ? row.reason.toLowerCase() : !own.keys ? "has no key" : !own.on ? "turned off"
      : at === "custom" ? "changed by hand" : ""
    return { id, name: row.name, keys: row.editable ? own.keys : row.keys, default: row.default, at: why ? "custom" : at, why }
  })
}

const shown = keys => keys ? keys.replace("CTRL + ALT + SUPER", "HYPR") : "-"

function scheme(name) {
  if (name) reloadIfBehind()
  const s = state()
  const six = schemeRows(s)
  if (!name) {
    const now = ["super", "hyper"].find(n => six.every(r => r.at === n)) || "custom"
    console.log(now)
    if (now === "custom") for (const r of six)
      console.log(`  ${r.name.padEnd(18)}  ${shown(r.keys).padEnd(20)}  ${r.why || r.at}`)
    return
  }

  // both files are read before either is written
  if (!s.user.valid) fail(USER_FILE + " is not a JSON object: fix it first")
  let own = {}
  if (existsSync(LAUNCHER_FILE)) {
    try { own = JSON.parse(readFileSync(LAUNCHER_FILE, "utf8")) } catch { own = null }
    if (!isObject(own)) fail(LAUNCHER_FILE + " is not a JSON object: fix it first")
  }
  const entries = Object.assign({}, s.user.entries)
  const shortcuts = isObject(own.shortcuts) ? Object.assign({}, own.shortcuts) : {}

  const movers = six.filter(r => !r.why && r.at !== name)
  const held = taken(s, movers.map(r => r.id))
  const moved = [], refused = []
  for (const r of movers) {
    const to = name === "hyper" ? HYPER[r.id] : r.default
    const holder = ctx.holder(readComb(to), held)
    if (holder) { refused.push({ r, to, holder }); continue }
    moved.push({ r, to })
    if (r.id.includes("/")) {
      if (name === "hyper") shortcuts[r.id] = to
      else delete shortcuts[r.id]
    } else {
      const e = Object.assign({}, entries[r.id])
      delete e.keys
      delete e.on   // it is on: only a turned off one says so
      if (name === "hyper") e.keys = ctx.parse(to).combo
      if (Object.keys(e).length) entries[r.id] = e
      else delete entries[r.id]
    }
  }

  if (moved.some(m => m.r.id.includes("/"))) {
    if (Object.keys(shortcuts).length) own.shortcuts = shortcuts
    else delete own.shortcuts
    write(LAUNCHER_FILE, JSON.stringify(own, null, 2) + "\n")
  }
  if (moved.some(m => !m.r.id.includes("/"))) write(USER_FILE, JSON.stringify(entries, null, 2) + "\n")
  if (moved.length) apply(entries)

  console.log(moved.length ? `nagi: keys: scheme ${name}, ${moved.length} changed` : `nagi: keys: scheme ${name}, nothing to change`)
  for (const m of moved) console.log(`  ${m.r.name.padEnd(18)}  ${shown(m.r.keys)} → ${shown(m.to)}`)
  for (const r of six) if (r.why) console.log(`  ${r.name.padEnd(18)}  ${shown(r.keys)}  left as it is: ${r.why}`)
  for (const { r, to, holder } of refused)
    console.error(`warning: ${r.name} stays on ${shown(r.keys)}: ${shown(to)} is used by ${holder.name}`)
  if (!s.at.live) console.error("warning: Hyprland's binds could not be read: user.lua was not checked")
  if (moved.some(m => same(readComb(m.to), readComb("SUPER + SPACE")))) {
    const sw = spawnSync(join(REPO, "bin/nagi"), ["keyboard", "switch-key"], { encoding: "utf8" })
    if (/super\+space|win_space_toggle/.test(sw.stdout || ""))
      console.error("warning: Super + Space also switches the keyboard layout. Another key for that: nagi keyboard switch-key alt+alt")
  }
  process.exitCode = refused.length ? 1 : 0
}

function check(json) {
  const s = state()
  const problems = s.problems.slice()
  let current = null
  try { current = readFileSync(LUA_FILE, "utf8") } catch {}
  const wanted = luaText(s.eff)
  const stale = current === null ? wanted.includes("] = {") : current !== wanted
  if (stale) problems.push(LUA_FILE + (current === null ? " is missing" : " is out of date"))
  if (s.at.loaded) for (const [r, got] of s.at.claimed)
    for (const b of got) {
      const other = s.at.user.find(u => !u.release && !u.mouse && !b.release && same(u, b))
      if (other) problems.push(`${spelled(b)} is bound twice: ${r.description}, and ${other.description || "a bind"} in user.lua`)
    }
  const result = { ok: problems.length === 0, problems, checked: s.at.live,
    fix: s.problems.length ? "fix " + USER_FILE + " (or: nagi keys reset --all), then: nagi keys apply"
      : stale ? "nagi keys apply" : "hl.unbind the key in ~/.config/hypr/user.lua before binding it" }
  if (json) console.log(JSON.stringify(result))
  else if (result.ok) console.log("nagi: keys ok")
  else for (const p of problems) console.log("warning: " + p)
  process.exitCode = result.ok ? 0 : 1
}

// the running Hyprland's described binds (or, --defaults, bindings.lua's), as before
function described(args) {
  const one = args[0] === "--caps"
  const defaults = args[0] === "--markdown" && args[1] === "--defaults"
  if (one ? args.length !== 2 : defaults ? args.length !== 2
    : args.length > 1 || (args.length === 1 && args[0] !== "--json" && args[0] !== "--markdown"))
    fail("usage: nagi keys [--json|--markdown [--defaults]|--caps <description>] | list|set|on|off|reset|scheme|who|opens|apply|check")
  let binds
  if (defaults) binds = registry().map(b => {
    const c = readComb(b.keys)
    const code = /^CODE:(\d+)$/.exec(c.key)
    const raw = b.keys.split("+").pop().trim()
    return { modmask: c.mods, key: code ? "" : raw, keycode: code ? Number(code[1]) : 0, description: b.description,
             locked: b.locked, mouse: b.mouse }
  })
  else {
    const out = spawnSync("hyprctl", ["binds", "-j"], { encoding: "utf8" })
    if (out.error) fail("needs 'hyprctl' (not in PATH)")
    try {
      binds = JSON.parse(out.stdout)
    } catch {
      fail("no Hyprland answers (" + (out.stdout || out.stderr || "").trim() + ")")
    }
  }
  const list = ctx.list(binds)
  if (one) console.log(JSON.stringify(ctx.capsOf(list, args[1])))
  else if (args[0] === "--json") console.log(JSON.stringify(list))
  else if (args[0] === "--markdown") console.log(ctx.markdown(list))
  else console.log(list.length ? ctx.table(list) : "no described binds")
}

const args = process.argv.slice(2)
const [verb, a, b] = args
if (verb === "list") {
  const list = plain(rows(state()))
  if (a === "--json") console.log(JSON.stringify(list))
  else {
    const w = k => list.reduce((n, r) => Math.max(n, String(r[k]).length), 0)
    const [wi, wk] = [w("id"), w("keys")]
    for (const r of list)
      console.log(`${r.id.padEnd(wi)}  ${(r.keys || "-").padEnd(wk)}  ${r.name}${r.enabled || !r.keys ? "" : " (off)"}${r.reason ? "  [" + r.reason + "]" : ""}`)
  }
} else if (verb === "set" && a && b !== undefined) change("set", a, args.slice(2).join(" "))
else if ((verb === "on" || verb === "off" || verb === "reset") && a && args.length === 2) change(verb, a)
else if (verb === "scheme") {
  if (args.length > 2 || (a !== undefined && a !== "super" && a !== "hyper")) fail("usage: nagi keys scheme [super|hyper]", 2)
  scheme(a)
} else if (verb === "who" && a) {
  const spec = args.slice(1).join(" ")
  const why = ctx.problem(readComb(spec))
  if (why) fail(`${spec}: ${why}`)
  const held = ctx.holder(readComb(spec), taken(state(), ""))
  if (held) console.log(held.name)
} else if (verb === "opens" && a) {
  const list = rows(state()).filter(r => args.indexOf(r.id) > 0 && r.enabled && r.keys)
  if (list.length) console.log("Opens with " + list.map(r => Array.from(r.caps).join(" + ").replace("↵", "Return")).join(" or "))
} else if (verb === "apply" && !a) {
  const u = readUser()
  const problems = u.problems.concat(apply(u.entries))
  for (const p of problems) console.error("warning: " + p)
  console.log("nagi: keys: wrote " + LUA_FILE)
} else if (verb === "check") check(a === "--json")
else if (["set", "on", "off", "reset"].includes(verb)) fail("usage: nagi keys set <id> <keys|none> | on|off <id> | reset <id|--all>", 2)
else described(args)
