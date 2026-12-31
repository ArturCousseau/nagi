#!/usr/bin/env node
// ╔══════════════════════════════════════════════════════════════════════╗
// ║                              NAGI KEYS                               ║
// ╠══════════════════════════════════════════════════════════════════════╣
// ║  [--json|--markdown [--defaults]|--caps <description>]               ║
// ║      the described binds of the running Hyprland (or the defaults)   ║
// ║  list [--json]      every shortcut: Nagi's, the launcher's, user.lua ║
// ║  set <id> <keys|none> [--json] · reset <id|--all>                    ║
// ║  on|off <id>… [--json]   several at once: one write, one reload      ║
// ║  scheme [super|hyper]   the launcher's six keys: SUPER, or HYPR      ║
// ║  who <keys>         what uses a combination ("": free)               ║
// ║  opens <id>…        "Opens with <keys>" of the ones that are on      ║
// ║  caps               the launcher's and the apps' key caps (the shell)║
// ║  An id: a bind's (window.close), a launcher command's (ext/cmd) or   ║
// ║  an app's (app/<desktop id>).                                        ║
// ║  apply [--changed]  writes <config>/hypr/keys.lua from keys.json     ║
// ║  migrate [--dry-run]  launcher.json's older shortcuts → keys.json    ║
// ║  check [--json]     what `nagi doctor` says                          ║
// ║  Format: docs/agents/hypr.md, "The user's keys".                     ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Env (tests): NAGI_CONFIG_DIR, XDG_CONFIG_HOME, NAGI_PATH, NAGI_LAUNCHER_BINDS (a file with
// `hyprctl binds -j`'s answer, instead of asking Hyprland).
// The repo's files are only read; written: <config>/keys.json and <config>/hypr/keys.lua (and,
// by `migrate`, launcher.json without its shortcuts).
import { readFileSync, writeFileSync, mkdirSync, renameSync, realpathSync, existsSync, statSync, copyFileSync, rmSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { homedir } from "node:os"
import vm from "node:vm"
import { stateRoot } from "../shell/launcher/lib/paths.mjs"
import { desktopEntries } from "./nagi-apps-lib.mjs"

const REPO = process.env.NAGI_PATH || join(dirname(fileURLToPath(import.meta.url)), "..")
const HOME = process.env.HOME || homedir()
const CONFIG = process.env.NAGI_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(HOME, ".config"), "nagi")
const USER_FILE = join(CONFIG, "keys.json")
const LUA_FILE = join(CONFIG, "hypr/keys.lua")
const LAUNCHER_FILE = join(CONFIG, "launcher.json")
const OLD_LUA = join(CONFIG, "hypr/launcher.lua")   // until 49b

// `nagi keys scheme hyper`: the six keys for who has HYPR (CTRL + ALT + SUPER) on one key.
// The other scheme, "super", is Nagi's defaults (bindings.lua).
const HYPER = {
  "launcher": "HYPR + SPACE",
  "nagi-menu": "HYPR + SHIFT + SPACE",
  "apps/apps": "HYPR + A",
  "clipboard/clipboard": "HYPR + SHIFT + V",
  "downloads/downloads": "HYPR + SHIFT + D",
  "screenshots/screenshots": "HYPR + SHIFT + S"
}

let answerJson = false   // `set … --json`: a refusal is an answer too
let about = ""           // the id being changed: the answer's reason goes without it
function fail(text, code = 1) {
  if (answerJson) console.log(JSON.stringify({ ok: false, keys: "", caps: [], reason: text.startsWith(about + ": ") ? text.slice(about.length + 2) : text }))
  else console.error("nagi: keys: " + text)
  process.exit(code)
}

const ctx = vm.createContext({})
for (const f of ["js/combo.js", "services/js/keys.js"])
  vm.runInContext(readFileSync(join(REPO, "shell", f), "utf8"), ctx, { filename: f })

const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v)
// an id as a word of a command line to copy
const word = id => /^[\w./-]+$/.test(id) ? id : "'" + id.replace(/'/g, "'\\''") + "'"
const plain = v => JSON.parse(JSON.stringify(v))
const readComb = spec => ctx.read(spec)
// CTRL + ALT + SUPER is drawn as one key only for who uses the hyper scheme (usesHyper)
let hyper = false
const capsFor = spec => Array.from(ctx.capsFor(spec, hyper)).map(c => c.replace(/^XF86/, ""))
const same = (a, b) => ctx.same(a, b)
const sameKeys = (a, b) => a === b || same(readComb(a), readComb(b))
const isApp = id => id.startsWith("app/")                 // an app: "app/<desktop id>" (no extension may be called "app")
const isCommand = id => id.includes("/") && !isApp(id)   // a launcher command: "ext/cmd"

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

// every command of the launcher's extensions, Nagi's and the user's
let commandsCache
function commands() {
  if (commandsCache) return commandsCache
  const r = spawnSync(process.execPath, [join(REPO, "bin/nagi-launcher.mjs"), "commands"],
    { encoding: "utf8", env: Object.assign({}, process.env, { NAGI_PATH: REPO, NAGI_CONFIG_DIR: CONFIG }) })
  try { commandsCache = JSON.parse(r.stdout) } catch { fail("the launcher's commands cannot be read: " + String(r.stderr).trim().split("\n")[0]) }
  return commandsCache
}

// the registry, then the commands bindings.lua doesn't name (extensions that aren't Nagi's): no
// default key, and keys.lua says their name and manifest
let everyCache
function every() {
  if (everyCache) return everyCache
  const known = new Set(registry().map(b => b.id))
  return (everyCache = registry().concat(commands().filter(c => !known.has(c.key)).map(c => (
    { id: c.key, category: c.extension, keys: "", description: c.name, group: "", name: "", reason: "", file: c.file })), appBinds()))
}

// The apps with a key (keys.json's `app/…`) and the one being given one: no default key. An app that
// isn't installed is there too, `missing`: its key is kept and does nothing.
const asked = []   // ids of this run's command
let appsCache
function installed() {
  return (appsCache = appsCache || new Map(desktopEntries().map(e => [e.id.replace(/\.desktop$/, ""), e])))
}
// what may be a desktop id here: `nagi app launch` takes the same
const appId = id => { const a = id.slice(4); return a !== "" && !a.startsWith("-") && !a.includes("/") && !/[\x00-\x1f\x7f]/.test(a) }
function appBinds() {
  const ids = [...new Set(Object.keys(readUser().entries).concat(asked))].filter(id => isApp(id) && appId(id))
  return ids.map(id => {
    const e = installed().get(id.slice(4))
    return { id, category: "Your apps", keys: "", description: e ? e.name.replace(/[\x00-\x1f\x7f]/g, " ") : id.slice(4), group: "", name: "", reason: "",
             file: e ? e.file : "", icon: e ? e.icon : "", missing: !e }
  })
}

// keys.json: { "<id>": { "keys": "SUPER + X" | "" (none), "on": false } }
function readUser() {
  let text
  try { text = readFileSync(USER_FILE, "utf8") } catch { return { entries: {}, problems: [], valid: true } }
  let v
  try { v = JSON.parse(text) } catch { v = null }
  if (!isObject(v)) return { entries: {}, problems: [{ text: USER_FILE + " is not a JSON object: the default keys are used", fix: "fix " + USER_FILE + " (or: nagi keys reset --all), then: nagi keys apply" }], valid: false }
  return { entries: v, problems: [], valid: true }
}

const shortName = b => (b.name || b.description) + (isCommand(b.id) ? " (launcher)" : isApp(b.id) ? " (app)" : "")

// A bind that follows another's key (the overview's, with Shift): its key now, "" when that one has
// none, no modifier or Shift already, or something else is on it. As the end of bindings.lua
function follow(list, eff) {
  for (const b of list.filter(x => x.follows)) {
    const front = eff.get(b.follows)
    const c = front && front.on && front.keys && !front.holder ? readComb(front.keys) : null
    b.keys = ""
    if (!c || c.mods === 0 || c.mods & 1) continue
    const back = { mods: c.mods | 1, key: c.key }
    const busy = list.some(x => {
      const now = x.id ? eff.get(x.id) : null
      const keys = now ? (now.on && !now.holder ? now.keys : "") : x.keys
      return x !== b && keys !== "" && same(readComb(keys), back)
    })
    if (!busy) b.keys = front.keys.replace(/([^+]+)$/, m => " SHIFT + " + m.trim())
  }
}

// What applies, as bindings.lua does it. eff: id → { keys ("" none), on, own (the key is the
// user's), holder ("" or who has its default key) }; held: the fixed binds left out, → the
// holder; problems: [{ text, fix }]
function resolve(entries, list = every()) {
  const byId = new Map(list.filter(b => b.id !== "").map(b => [b.id, b]))
  const problems = []
  const eff = new Map([...byId].map(([id, b]) => [id, { keys: b.keys, on: true, own: false, holder: "" }]))
  const say = (id, text, fix) => problems.push({ text: `${id}: ${text}`, fix: fix || "nagi keys reset " + word(id) })
  for (const [id, e] of Object.entries(entries)) {
    if (!byId.has(id)) { say(id, isCommand(id) ? "the launcher has no such command (an extension that is gone?), left out" : isApp(id) ? "not an app's id, ignored" : "no such bind, ignored"); continue }
    if (!isObject(e)) { say(id, "not an object, ignored"); continue }
    const now = eff.get(id)
    if (e.keys !== undefined) {
      if (e.keys === "" || e.keys === "none") now.keys = ""
      else {
        const c = ctx.parse(e.keys)
        const why = ctx.problem(c)
        if (why) say(id, `"${e.keys}" ${why}, the default is used`)
        else now.keys = c.combo
      }
      now.own = now.keys !== "" && !sameKeys(now.keys, byId.get(id).keys)
    }
    if (e.on !== undefined) {
      if (typeof e.on === "boolean") now.on = e.on
      else say(id, '"on" is true or false')
    }
  }
  // an app that isn't installed holds no key; it has it again once it is back
  for (const [id, now] of eff) {
    if (!byId.get(id).missing) continue
    now.own = false
    if (now.keys) say(id, `the app isn't installed, ${now.keys} opens nothing`)
  }
  // two of the user's keys the same: the second goes back to its default
  const claims = []
  for (const [id, now] of eff) {
    if (!now.own || !now.on) continue
    const c = readComb(now.keys)
    const twin = claims.find(t => same(t.c, c))
    if (!twin) { claims.push({ id, c }); continue }
    const def = byId.get(id).keys
    say(id, `${now.keys} is used by ${shortName(byId.get(twin.id))}, ${def ? "the default is used" : "left out"}`, `nagi keys set ${word(id)} <keys|none>`)
    now.keys = def
    now.own = false
  }
  // the user's key wins over a default on it
  const held = new Map()
  for (const b of list) {
    const now = b.id ? eff.get(b.id) : null
    if (!b.keys || (now && (now.own || !now.on || now.keys === ""))) continue
    const c = readComb(b.keys)
    const by = claims.find(t => t.id !== b.id && same(t.c, c))
    if (!by) continue
    const holder = shortName(byId.get(by.id))
    if (now) now.holder = holder
    else held.set(b, holder)
    say(b.id || b.name || b.description, `${b.keys} is used by ${holder}, left out`,
      b.id ? `nagi keys set ${b.id} <keys|none>` : `nagi keys set ${word(by.id)} <another key>`)
  }
  follow(list, eff)
  return { eff, held, problems }
}

// the hyper scheme is in use while one of the six is on its HYPR key
const usesHyper = eff => Object.keys(HYPER).some(id => eff.has(id) && eff.get(id).keys !== "" && sameKeys(eff.get(id).keys, HYPER[id]))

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
    // the mark of the launcher's binds until 49b: Hyprland may still run that config
    description: String(b.description || "").replace(/^Nagi launcher: /, ""), mouse: !!b.mouse, release: !!b.release
  }))
}

const spelled = b => ctx.written(b.mods, b.raw)

// which live binds are Nagi's (by name and by key: the one in force or the default) and
// which are the user's
function classify(live, eff) {
  const out = { claimed: new Map(), user: [], loaded: false, live: live !== null }
  if (live === null) return out
  const rest = live.slice()
  let withKey = 0
  for (const r of every()) {
    const wanted = [r.id ? eff.get(r.id).keys : "", r.keys].filter(k => k !== "")
    if (wanted.length) withKey++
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
  out.loaded = out.claimed.size > withKey / 2
  return out
}

function state() {
  const user = readUser()
  const { eff, held, problems } = resolve(user.entries)
  hyper = usesHyper(eff)
  return { user, eff, held, problems: user.problems.concat(problems), at: classify(liveBinds(), eff) }
}

// ------------------------------------------------------------------ the list

// one row per bind that may change, one per fixed action, per launcher command, per user bind
function rows(s) {
  const out = [], launcher = [], apps = []
  const also = new Map()   // a bind of user.lua → what it shares its key with
  const user = s.at.user.slice()
  const table = new Map(commands().map(c => [c.key, c]))
  const fixed = new Map()
  for (const r of every()) {
    if (r.id === "") {
      const id = r.group || "fixed." + r.description.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
      if (!fixed.has(id)) fixed.set(id, [])
      fixed.get(id).push(r)
      continue
    }
    const own = s.eff.get(r.id)
    const row = { id: r.id, name: r.description, category: r.category, origin: "nagi", keys: own.keys, default: r.keys,
                  enabled: own.on && own.keys !== "" && !own.holder, editable: true,
                  reason: own.holder ? "Used by " + own.holder : "",
                  changed: !own.on || !sameKeys(own.keys, r.keys) }
    if (isApp(r.id)) {
      if (!own.keys) continue   // only the ones with a key
      Object.assign(row, { origin: "app", app: r.id.slice(4), icon: r.icon, missing: r.missing })
      if (r.missing) Object.assign(row, { enabled: false, reason: "Not installed" })
    } else if (isCommand(r.id)) {
      const c = table.get(r.id)
      if (!c && !own.keys) continue   // not usable here (a tool is missing), and no key
      Object.assign(row, { origin: "launcher", icon: c ? c.icon : "apps", tint: c ? c.tint : "", alias: c ? c.alias : "",
                           extension: r.file ? r.category : "" })   // "": one of Nagi's own
      if (c) row.category = c.extension
      else row.reason = "The launcher has no such command now"
    }
    if (s.at.loaded && row.enabled) {
      const got = s.at.claimed.get(r)
      if (!got && !r.keys) row.reason = "Not applied yet: nagi keys apply"   // only the user gives it a key
      else if (!got) {
        const moved = user.findIndex(b => b.description === r.description)
        const c = readComb(own.keys)
        const over = user.find(b => same(b, c))
        Object.assign(row, { editable: false, changed: false, enabled: moved >= 0 })
        if (moved >= 0) Object.assign(row, { keys: spelled(user.splice(moved, 1)[0]), reason: "Set in user.lua" })
        else Object.assign(row, { keys: "", reason: over ? "Replaced in user.lua" : "Removed in user.lua" })
        if (over && moved < 0) also.set(over, "Replaces " + r.description)
      } else if (!same(got[0], readComb(own.keys))) {
        Object.assign(row, { keys: spelled(got[0]), reason: "Not applied yet: nagi keys apply" })
      } else {
        const twin = user.find(b => !b.release && same(b, got[0]))
        if (twin) {
          row.reason = "Also bound in user.lua"
          also.set(twin, "Also Nagi's " + r.description)
        }
      }
    }
    (isApp(r.id) ? apps : isCommand(r.id) ? launcher : out).push(row)
  }
  for (const [id, list] of fixed) {
    const first = readComb(list[0].keys)
    let keys = list[0].keys, caps = capsFor(list[0].keys)
    if (list.length > 1) {
      const digits = list.every(r => /^\d$/.test(readComb(r.keys).key))
      caps = caps.slice(0, -1).concat([digits ? "1 … 0" : "Arrows"])
      keys = ctx.written(first.mods, digits ? "1…0" : "arrows")
    }
    const taken = list.map(r => s.held.get(r)).find(Boolean)
    const missing = s.at.loaded && list.some(r => !s.at.claimed.get(r))
    let twice = false
    for (const r of list) for (const b of s.at.claimed.get(r) || []) {
      const twin = user.find(u => !u.release && !u.mouse && !b.release && same(u, b))
      if (!twin) continue
      twice = true
      also.set(twin, "Also Nagi's " + r.description)
    }
    out.push({ id, name: list[0].name || list[0].description, category: list[0].category, origin: "nagi", keys, caps,
               default: keys, enabled: true, editable: false, changed: false,
               reason: taken ? "One is used by " + taken : missing ? "Changed in user.lua" : twice ? "Also bound in user.lua" : list[0].reason })
  }
  out.push(...launcher, ...apps)
  user.forEach((b, i) => out.push({
    id: "user." + (i + 1), name: b.description || "Unnamed bind", category: "user.lua", origin: "user",
    keys: spelled(b), default: "", enabled: true, editable: false, changed: false, reason: also.get(b) || "Set in user.lua", twin: also.has(b)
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
  for (const r of every()) {
    if (skip.includes(r.id)) continue
    const got = s.at.claimed.get(r)
    if (got) for (const b of got) out.push({ mods: b.mods, key: b.key, name: shortName(r) })
    const own = r.id ? s.eff.get(r.id) : { keys: r.keys, on: true, holder: s.held.get(r) }
    // not in Hyprland (not asked, not Nagi's, not applied yet): what the files say
    if (own.on && own.keys && !own.holder && !r.missing && !(s.at.loaded && !got && r.keys)) {
      const c = readComb(own.keys)
      out.push({ mods: c.mods, key: c.key, name: shortName(r) })
    }
  }
  for (const b of s.at.user)
    if (!b.release) out.push({ mods: b.mods, key: b.key, name: (b.description || "a bind") + " (user.lua)" })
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

// a Lua string: JSON's escapes are Lua's but \uXXXX
const luaString = text => JSON.stringify(text).replace(/(\\\\)|\\u([0-9a-f]{4})/gi, (m, slash, code) => slash || `\\u{${code}}`)

function luaText(eff) {
  const lines = []
  for (const b of every()) {
    if (!b.id) continue
    if (b.missing) continue
    const now = eff.get(b.id)
    const parts = []
    if (!sameKeys(now.keys, b.keys)) parts.push("keys = " + luaString(now.keys))
    if (!now.on) parts.push("off = true")
    if (parts.length && b.file) parts.push("name = " + luaString(b.description), "file = " + luaString(b.file))
    if (parts.length) lines.push(`  [${luaString(b.id)}] = { ${parts.join(", ")} },`)
  }
  return "-- Written by `nagi keys` from " + USER_FILE + ". Don't edit: use\n" +
    "-- `nagi keys set|on|off|reset`, or `nagi keys apply` after editing keys.json.\n" +
    "return {\n" + lines.map(l => l + "\n").join("") + "}\n"
}

// only a Hyprland that loads the file: Nagi's base config, or nested
const inSession = () => process.env.NAGI_HYPR === "1" || process.env.NAGI_NESTED === "1"
function reload() {
  if (inSession()) spawnSync("hyprctl", ["reload"], { stdio: "ignore" })
}

// changed: nothing is written or reloaded when Hyprland's file says the same already
function apply(entries, changed = false) {
  const { eff, problems } = resolve(entries)
  const text = luaText(eff)
  let now = ""
  try { now = readFileSync(LUA_FILE, "utf8") } catch {}
  if (changed && now === text) return null
  write(LUA_FILE, text)
  reload()
  return problems
}

// ------------------------------------------------------------------ launcher.json's (until 49b)

// The launcher's shortcuts lived in launcher.json (`shortcuts` { "ext[/cmd]": keys | "" | null },
// `shortcutsOff` { "ext/cmd": true }) and in a <config>/hypr/launcher.lua made from it.
// → null (nothing left of it) | { stop: why it can't be moved } |
//   { file (launcher.json without them), entries (keys.json with them), moved, dropped }
function oldShortcuts() {
  const generated = existsSync(OLD_LUA)
  let file = null
  if (existsSync(LAUNCHER_FILE)) {
    try { file = JSON.parse(readFileSync(LAUNCHER_FILE, "utf8")) } catch {}
    if (!isObject(file)) return generated ? { stop: LAUNCHER_FILE + " is not a JSON object: fix it first" } : null
  }
  const has = file !== null && ("shortcuts" in file || "shortcutsOff" in file)
  if (!has && !generated) return null
  const user = readUser()
  if (!user.valid) return { stop: USER_FILE + " is not a JSON object: fix it first" }
  const { shortcuts = {}, shortcutsOff: offs = {}, ...kept } = file || {}
  if (!isObject(shortcuts) || !isObject(offs) || Object.values(shortcuts).some(v => v !== null && typeof v !== "string"))
    return { stop: LAUNCHER_FILE + ": \"shortcuts\" or \"shortcutsOff\" is not what Nagi wrote: fix it first" }

  const want = new Map(), dropped = []
  const full = name => {
    if (isCommand(name)) return name
    const c = commands().find(x => x.key.startsWith(name + "/"))   // "ext": its first command
    return c ? c.key : ""
  }
  for (const [name, spec] of Object.entries(shortcuts)) {
    const id = full(name)
    if (!id) { if (spec) dropped.push(`${name} (${spec}): the launcher has no such command`); continue }
    const c = spec ? ctx.parse(spec) : null
    const keys = c ? c.combo : spec || ""
    // "apps" beside "apps/apps": the full name's, unless it is only emptied for the other
    const before = want.get(id)
    if (before && before.keys && !(isCommand(name) && keys)) continue
    want.set(id, { keys })
  }
  for (const [name, off] of Object.entries(offs)) {
    const id = full(name)
    if (off !== true || !id) continue
    want.set(id, Object.assign({}, want.get(id), { on: false }))
  }

  const entries = Object.assign({}, user.entries), moved = [], clash = []
  for (const [id, w] of want) {
    const def = (registry().find(b => b.id === id) || { keys: "" }).keys
    const e = {}
    if (w.keys !== undefined && !sameKeys(w.keys, def)) e.keys = w.keys
    if (w.on === false) e.on = false
    if (id in entries) {
      const now = isObject(entries[id]) ? entries[id] : { keys: null }
      const keysOf = x => x.keys === undefined ? def : (ctx.parse(x.keys) || { combo: x.keys === "none" ? "" : x.keys }).combo
      if (!sameKeys(keysOf(now), keysOf(e)) || (now.on === false) !== (e.on === false)) clash.push(id)
      continue
    }
    if (!Object.keys(e).length) continue
    entries[id] = e
    moved.push(id)
  }
  if (clash.length) return { stop: `${LAUNCHER_FILE} and ${USER_FILE} disagree on ${clash.join(", ")}: make them agree, or take it out of "shortcuts" / "shortcutsOff" in launcher.json` }
  return { file: has ? kept : null, entries, moved, dropped }
}

// Everything is in keys.lua before launcher.json loses it, and Hyprland is told once, at the
// end: interrupted anywhere, the next run finishes it. → "" or why it stopped
function migrate({ dry = false, quiet = false } = {}) {
  const old = oldShortcuts()
  if (!old) {
    if (!quiet) console.log("nagi: keys: nothing to move from launcher.json")
    return ""
  }
  if (old.stop) return old.stop
  const { eff, problems } = resolve(old.entries)
  const lines = old.moved.map(id => `  ${id.padEnd(26)}  ${old.entries[id].keys === undefined ? "its default key" : old.entries[id].keys || "no key"}${old.entries[id].on === false ? " (off)" : ""}`)
  if (dry) {
    console.log("nagi: keys: would move from launcher.json to keys.json:")
    for (const l of lines) console.log(l)
    console.log(USER_FILE + ":\n" + JSON.stringify(old.entries, null, 2))
    if (old.file) console.log(LAUNCHER_FILE + ":\n" + JSON.stringify(old.file, null, 2))
    console.log(LUA_FILE + ":\n" + luaText(eff).trimEnd())
    if (existsSync(OLD_LUA)) console.log("removed: " + OLD_LUA)
  } else {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")
    let copy = join(stateRoot(), "keys-migration", stamp)
    for (let n = 2; existsSync(copy); n++) copy = join(stateRoot(), "keys-migration", stamp + "-" + n)
    mkdirSync(copy, { recursive: true, mode: 0o700 })
    for (const f of [USER_FILE, LAUNCHER_FILE, LUA_FILE, OLD_LUA])
      if (existsSync(f)) copyFileSync(f, join(copy, f.split("/").pop()))
    if (old.moved.length) write(USER_FILE, JSON.stringify(old.entries, null, 2) + "\n")
    write(LUA_FILE, luaText(eff))
    if (old.file) write(LAUNCHER_FILE, JSON.stringify(old.file, null, 2) + "\n")
    rmSync(OLD_LUA, { force: true })
    reload()
    console.error(`nagi: keys: the launcher's shortcuts are in keys.json now (${old.moved.length} moved; the older files: ${copy})`)
    if (!quiet) for (const l of lines) console.log(l)
  }
  for (const d of old.dropped) console.error("warning: not moved: " + d)
  for (const p of problems) console.error("warning: " + p.text)
  return ""
}

// before a write. strict: this write is about the launcher's keys, which can't be told yet
function ready(strict) {
  const stop = migrate({ quiet: true })
  if (stop && strict) fail(stop)
  if (stop) console.error("warning: the launcher's older shortcuts were not moved: " + stop)
  reloadIfBehind()
}

// Hyprland still runs an older bindings.lua (an update without a reload): its launcher key
// would look like one of user.lua's. As `nagi doctor`'s hypr-loaded
function reloadIfBehind() {
  if (process.env.NAGI_LAUNCHER_BINDS || !inSession()) return
  const r = spawnSync("hyprctl", ["eval", 'error("nagi_loaded=" .. tostring(nagi_loaded))'], { encoding: "utf8" })
  const m = /nagi_loaded=(\d+)/.exec((r.stdout || "") + (r.stderr || ""))
  if (m && Number(m[1]) < Math.floor(statSync(join(REPO, "default/hypr/bindings.lua")).mtimeMs / 1000))
    reload()
}

// ------------------------------------------------------------------ commands

// on | off, one id or several (a group): one write and one reload. Turning on, a key something else
// has now stays off and is said; the others go on
function turn(verb, ids) {
  ready(ids.some(isCommand))
  const s = state()
  if (!s.user.valid) fail(USER_FILE + " is not a JSON object: fix it first")
  const entries = Object.assign({}, s.user.entries)
  const list = s.at.loaded ? rows(s) : []
  const claims = [], changed = [], refused = []
  for (const id of ids) {
    const bind = known(id)
    const no = reason => refused.push({ id, name: bind.name || bind.description, reason })
    const row = list.find(r => r.id === id)
    if (row && !row.editable) { no(row.reason.toLowerCase()); continue }
    const eff = s.eff.get(id)
    const own = Object.assign({}, isObject(entries[id]) ? entries[id] : {})
    if (verb === "off") own.on = false
    else {
      if (bind.missing) { no("the app isn't installed"); continue }
      if (!eff.keys) { no("has no key"); continue }
      const c = readComb(eff.keys)
      const held = ctx.holder(c, taken(s, id).concat(claims))
      if (held) { no(`${eff.keys} is used by ${held.name}`); continue }
      claims.push({ mods: c.mods, key: c.key, name: shortName(bind) })
      delete own.on
    }
    if (Object.keys(own).length) entries[id] = own
    else delete entries[id]
    changed.push(id)
  }
  if (changed.length) {
    write(USER_FILE, JSON.stringify(entries, null, 2) + "\n")
    apply(entries)
  }
  if (answerJson) console.log(JSON.stringify({ ok: refused.length === 0, changed, refused }))
  else {
    const after = resolve(entries).eff
    for (const id of changed) console.log(`nagi: ${id}: ${after.get(id).keys || "no key"}${after.get(id).on ? "" : " (off)"}`)
    for (const r of refused) console.error(`nagi: keys: ${r.id}${r.reason === "has no key" ? " " : ": "}${r.reason}`)
  }
  process.exitCode = refused.length ? 1 : 0
}

// the bind of an id, or the reason there is none
function known(id) {
  const bind = id ? every().find(b => b.id === id) : null
  if (!bind) fail(isApp(id) ? `${id} is not an app's id (nagi app paths)` : isCommand(id) ? `no launcher command '${id}' (nagi keys list)`
    : registry().some(b => b.group === id) || id.startsWith("fixed.") || id.startsWith("user.")
      ? `${id} is read only` : `no bind '${id}' (nagi keys list)`)
  return bind
}

// set | reset
function change(verb, id, value) {
  about = id
  ready(id === "--all" || isCommand(id))
  const s = state()
  if (verb === "reset" && id === "--all") {
    apply({})
    write(USER_FILE, "{}\n")
    console.log("nagi: keys: every key is back to its default")
    return
  }
  if (!s.user.valid) fail(USER_FILE + " is not a JSON object: fix it first")
  const entries = Object.assign({}, s.user.entries)
  const bind = every().find(b => b.id === id)
  if (!bind && verb === "reset" && id in entries) {   // an id that is gone: only out of the file
    delete entries[id]
    write(USER_FILE, JSON.stringify(entries, null, 2) + "\n")
    apply(entries)
    console.log(`nagi: ${id}: taken out of keys.json`)
    return
  }
  known(id)
  if (s.at.loaded) {
    const row = rows(s).find(r => r.id === id)
    if (row && !row.editable) fail(`${id}: ${row.reason.toLowerCase()}`)
  }
  const own = Object.assign({}, isObject(entries[id]) ? entries[id] : {})

  if (verb === "set") {
    const none = ["", "none", "-"].includes(String(value).trim().toLowerCase())
    if (none) own.keys = ""
    else {
      if (bind.missing) fail(`${id}: no app '${id.slice(4)}' is installed (nagi app paths lists the ids)`)
      const c = ctx.parse(value)
      const why = ctx.problem(c)
      if (why) fail(`${id}: ${value} ${why}`)
      mustBeFree(s, id, c.combo)
      own.keys = c.combo
    }
    if (sameKeys(own.keys, bind.keys)) delete own.keys
    delete own.on
  } else {   // reset
    if (bind.keys) mustBeFree(s, id, bind.keys)
    delete own.keys
    delete own.on
  }
  if (Object.keys(own).length) entries[id] = own
  else delete entries[id]
  write(USER_FILE, JSON.stringify(entries, null, 2) + "\n")
  apply(entries)
  const after = resolve(entries).eff
  const now = after.get(id)
  hyper = usesHyper(after)
  if (answerJson) console.log(JSON.stringify({ ok: true, keys: now.keys, caps: now.keys ? capsFor(now.keys) : [], reason: "" }))
  else console.log(`nagi: ${id}: ${now.keys || "no key"}${now.on ? "" : " (off)"}`)
}

// ------------------------------------------------------------------ the scheme

// the six, each { id, name, keys, at: super | hyper | custom, why: "" or what keeps it out }
function schemeRows(s) {
  const list = rows(s)
  return Object.keys(HYPER).map(id => {
    const row = list.find(r => r.id === id)
    const own = s.eff.get(id)
    const c = own.keys ? readComb(own.keys) : null
    const at = c && same(c, readComb(row.default)) ? "super" : c && same(c, readComb(HYPER[id])) ? "hyper" : "custom"
    const why = !row.editable ? row.reason.toLowerCase() : !own.keys ? "has no key" : !own.on ? "turned off"
      : at === "custom" ? "changed by hand" : ""
    return { id, name: row.name, keys: row.editable ? own.keys : row.keys, default: row.default, at: why ? "custom" : at, why }
  })
}

const shown = keys => !keys ? "-" : hyper ? keys.replace("CTRL + ALT + SUPER", "HYPR") : keys

function scheme(name) {
  if (name) ready(true)
  const s = state()
  const six = schemeRows(s)
  if (!name) {
    const now = ["super", "hyper"].find(n => six.every(r => r.at === n)) || "custom"
    console.log(now)
    if (now === "custom") for (const r of six)
      console.log(`  ${r.name.padEnd(18)}  ${shown(r.keys).padEnd(20)}  ${r.why || r.at}`)
    return
  }

  if (!s.user.valid) fail(USER_FILE + " is not a JSON object: fix it first")
  hyper = hyper || name === "hyper"
  const entries = Object.assign({}, s.user.entries)

  const movers = six.filter(r => !r.why && r.at !== name)
  const held = taken(s, movers.map(r => r.id))
  const moved = [], refused = []
  for (const r of movers) {
    const to = name === "hyper" ? HYPER[r.id] : r.default
    const holder = ctx.holder(readComb(to), held)
    if (holder) { refused.push({ r, to, holder }); continue }
    moved.push({ r, to })
    const e = Object.assign({}, entries[r.id])
    delete e.keys
    delete e.on   // it is on: only a turned off one says so
    if (name === "hyper") e.keys = ctx.parse(to).combo
    if (Object.keys(e).length) entries[r.id] = e
    else delete entries[r.id]
  }
  if (moved.length) {
    write(USER_FILE, JSON.stringify(entries, null, 2) + "\n")
    apply(entries)
  }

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
  const old = oldShortcuts()
  if (old) problems.push(old.stop ? { text: "the launcher's older shortcuts were not moved to keys.json: " + old.stop, fix: "then: nagi keys migrate" }
    : { text: "launcher.json (or hypr/launcher.lua) still has the launcher's shortcuts, which are in keys.json now", fix: "nagi keys migrate" })
  for (const b of registry()) {
    const now = b.id && isCommand(b.id) ? s.eff.get(b.id) : null
    if (now && now.on && now.keys && !now.holder && !commands().some(c => c.key === b.id))
      problems.push({ text: `${b.id}: ${now.keys} opens nothing, the launcher has no such command now`, fix: `nagi launcher ext list, or: nagi keys off ${b.id}` })
  }
  let current = null
  try { current = readFileSync(LUA_FILE, "utf8") } catch {}
  const wanted = luaText(s.eff)
  if (current === null ? wanted.includes("] = {") : current !== wanted)
    problems.push({ text: LUA_FILE + (current === null ? " is missing" : " is out of date"), fix: "nagi keys apply" })
  if (s.at.loaded) for (const [r, got] of s.at.claimed)
    for (const b of got) {
      const other = s.at.user.find(u => !u.release && !u.mouse && !b.release && same(u, b))
      if (other) problems.push({ text: `${spelled(b)} is bound twice: ${r.description}, and ${other.description || "a bind"} in user.lua`,
        fix: (r.id ? `nagi keys off ${word(r.id)}, or ` : "") + "hl.unbind the key in ~/.config/hypr/user.lua before binding it" })
    }
  const result = { ok: problems.length === 0, problems: problems.map(p => p.text), checked: s.at.live,
    fix: [...new Set(problems.map(p => p.fix))].join("; ") }
  if (json) console.log(JSON.stringify(result))
  else if (result.ok) console.log("nagi: keys ok")
  else for (const p of problems) console.log(`warning: ${p.text}\n         ${p.fix}`)
  process.exitCode = result.ok ? 0 : 1
}

// what the launcher's root shows: { "ext/cmd" | "app/<id>": caps }, from the files alone (the shell asks as
// soon as keys.json changes, before Hyprland has the new keys)
function commandCaps() {
  const { entries } = readUser()
  const own = Object.keys(entries).some(id => isCommand(id) && !registry().some(b => b.id === id))
  const { eff } = resolve(entries, own ? every() : registry().concat(appBinds()))
  hyper = usesHyper(eff)
  const missing = new Set(appBinds().filter(b => b.missing).map(b => b.id))
  const out = {}
  for (const [id, now] of eff) if (id.includes("/") && now.on && now.keys && !now.holder && !missing.has(id)) out[id] = capsFor(now.keys)
  console.log(JSON.stringify(out))
}

// the running Hyprland's described binds (or, --defaults, bindings.lua's), as before
function described(args) {
  const one = args[0] === "--caps"
  const defaults = args[0] === "--markdown" && args[1] === "--defaults"
  if (one ? args.length !== 2 : defaults ? args.length !== 2
    : args.length > 1 || (args.length === 1 && args[0] !== "--json" && args[0] !== "--markdown"))
    fail("usage: nagi keys [--json|--markdown [--defaults]|--caps <description>] | list|set|on|off|reset|scheme|who|opens|caps|apply|check|migrate")
  let binds
  if (defaults) binds = registry().filter(b => b.keys !== "").map(b => {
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
  if (one) console.log(JSON.stringify(ctx.capsOf(list, args[1], usesHyper(resolve(readUser().entries, registry()).eff))))
  else if (args[0] === "--json") console.log(JSON.stringify(list))
  else if (args[0] === "--markdown") console.log(ctx.markdown(list))
  else console.log(list.length ? ctx.table(list) : "no described binds")
}

const args = process.argv.slice(2)
if (["set", "on", "off"].includes(args[0]) && args.includes("--json")) {
  answerJson = true
  args.splice(args.indexOf("--json"), 1)
}
// "app/obsidian.desktop" is app/obsidian
if (["set", "on", "off", "reset"].includes(args[0]))
  for (let i = 1; i < (args[0] === "set" ? 2 : args.length); i++)
    if (isApp(args[i] || "")) asked.push(args[i] = args[i].replace(/\.desktop$/, ""))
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
else if ((verb === "on" || verb === "off") && a) turn(verb, [...new Set(args.slice(1))])
else if (verb === "reset" && a && args.length === 2) change(verb, a)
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
} else if (verb === "apply" && (!a || a === "--changed") && args.length <= 2) {
  ready(false)
  const u = readUser()
  const did = apply(u.entries, a === "--changed")
  if (did === null) process.exit(0)
  const problems = u.problems.concat(did)
  for (const p of problems) console.error("warning: " + p.text)
  console.log("nagi: keys: wrote " + LUA_FILE)
} else if (verb === "check") check(a === "--json")
else if (verb === "caps" && !a) commandCaps()
else if (verb === "migrate" && (!a || a === "--dry-run") && args.length <= 2) {
  const stop = migrate({ dry: a === "--dry-run" })
  if (stop) fail(stop)
}
else if (["set", "on", "off", "reset"].includes(verb)) fail("usage: nagi keys set <id> <keys|none> | on|off <id>… | reset <id|--all>", 2)
else described(args)
