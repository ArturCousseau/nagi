#!/usr/bin/env node
// ╔══════════════════════════════════════════════════════════════════════╗
// ║                            NAGI LAUNCHER                             ║
// ╠══════════════════════════════════════════════════════════════════════╣
// ║  The launcher's commands that need no shell (bin/nagi calls this):   ║
// ║    ext list [--json]          the extensions and their state         ║
// ║    ext new <name>             a working skeleton (user folder)       ║
// ║    ext secret set|clear|status <ext> <id>   the Secret Service       ║
// ║    shortcuts [list] [--json]  launcher.json's shortcuts, conflicts   ║
// ║    shortcuts apply            writes <config>/hypr/launcher.lua      ║
// ║    shortcuts check [--json]   exit 1 on conflicts / a stale file     ║
// ║    shortcuts set <cmd> <keys|none> [--json]   one command's key, checked ║
// ║    config pref <ext> <id> <json value>   an extension preference      ║
// ║    config alias <cmd|key> <alias|none>   a command's or app's alias   ║
// ║    recent open|remove|clear|list        opened items, frecency       ║
// ║    folders [<path>…]          what the shell watches for changes     ║
// ║  Format: docs/agents/launcher-extensions.md.                         ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Env (tests): NAGI_PATH, NAGI_CONFIG_DIR, XDG_CONFIG_HOME, XDG_DATA_HOME,
// NAGI_LAUNCHER_BINDS (a file with `hyprctl binds -j`'s answer, instead of asking Hyprland)

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, chmodSync, renameSync, accessSync, constants } from "node:fs"
import { spawnSync } from "node:child_process"
import { join, dirname, delimiter } from "node:path"
import { fileURLToPath } from "node:url"
import { homedir } from "node:os"
import vm from "node:vm"

const REPO = process.env.NAGI_PATH || join(dirname(fileURLToPath(import.meta.url)), "..")
const HOME = process.env.HOME || homedir()
const CONFIG = process.env.NAGI_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(HOME, ".config"), "nagi")
const DATA = process.env.XDG_DATA_HOME || join(HOME, ".local/share")
const NATIVE = join(REPO, "shell/launcher/extensions")
const USER = join(CONFIG, "launcher/extensions")
const HYPR_FILE = join(CONFIG, "hypr/launcher.lua")
const BIND_TAG = "Nagi launcher: "

function die(msg, code = 1) {
  process.stderr.write("nagi: " + msg + "\n")
  process.exit(code)
}

// the shell's own plain JS (the manifest's rules live in one place)
function pure(rel) {
  const ctx = vm.createContext({ console })
  vm.runInContext(readFileSync(join(REPO, "shell", rel), "utf8"), ctx, { filename: rel })
  return ctx
}
const Manifest = pure("launcher/js/manifest.js")
const Favorites = pure("launcher/js/favorites.js")
const Frecency = pure("launcher/js/frecency.js")
import { stateRoot } from "../shell/launcher/lib/paths.mjs"

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch {
    return undefined
  }
}

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

function onPath(tool) {
  for (const d of (process.env.PATH || "").split(delimiter)) {
    if (!d) continue
    try {
      accessSync(join(d, tool), constants.X_OK)
      return true
    } catch {}
  }
  return false
}

function subdirs(root) {
  try {
    return readdirSync(root).filter(n => { try { return statSync(join(root, n)).isDirectory() } catch { return false } }).sort()
  } catch {
    return []
  }
}

// ------------------------------------------------------------------ extensions

// where they are, in order (a later one with the same id wins): the shell's own, each
// extra's launcher/extensions (the repo's extras, then ~/.local/share/nagi/extras: folders,
// never an extra by name), the user's
function roots() {
  const out = [{ source: "native", dir: NATIVE }]
  for (const base of [join(REPO, "extras"), join(DATA, "nagi/extras")])
    for (const d of subdirs(base))
      if (existsSync(join(base, d, "extra.json"))) out.push({ source: "extra", dir: join(base, d, "launcher/extensions") })
  out.push({ source: "user", dir: USER })
  return out
}

function entry(source, dir) {
  const id = dir.split("/").pop()
  const e = { id, source, dir, manifest: null, missing: [], error: "", overrides: "" }
  const m = readJson(join(dir, "manifest.json"))
  if (!isObject(m)) {
    e.error = "manifest.json is missing or not a JSON object"
    return e
  }
  e.manifest = m
  e.missing = (Array.isArray(m.requires) ? m.requires : []).filter(t => typeof t === "string" && t && !onPath(t))
  const backend = typeof m.backend === "string" && m.backend ? m.backend : "backend.sh"
  if (!backend.startsWith("builtin:")) {
    const path = backend.startsWith("/") ? backend : join(dir, backend)
    try {
      accessSync(path, constants.X_OK)
    } catch {
      e.error = "the backend is missing or not executable: " + path
    }
  }
  return e
}

function scan() {
  const found = new Map()
  for (const r of roots()) {
    for (const d of subdirs(r.dir)) {
      const e = entry(r.source, join(r.dir, d))
      const old = found.get(e.id)
      if (old) e.overrides = old.source
      found.set(e.id, e)
    }
  }
  return [...found.values()].sort((a, b) => a.id.localeCompare(b.id)).map(e => {
    const p = Manifest.parse(e)
    return Object.assign(e, {
      status: p.ext ? "ok" : e.missing.length ? "requires" : "invalid",
      problem: p.error || "",
      warnings: p.ext ? [...p.warnings] : [],
      commands: p.ext ? p.ext.commands.map(c => c.key) : []
    })
  })
}

function parsed() {
  return scan().map(e => Manifest.parse(e).ext).filter(Boolean)
}

function extList(json) {
  const list = scan()
  if (json) {
    process.stdout.write(JSON.stringify(list) + "\n")
    return
  }
  const rows = [["ID", "SOURCE", "STATUS", "COMMANDS", "DIR"]]
  const notes = []
  for (const e of list) {
    rows.push([e.id, e.source, e.status, e.commands.map(k => k.split("/")[1]).join(",") || "-", e.dir])
    if (e.overrides) notes.push(`${e.id}: overrides the ${e.overrides} one (same id)`)
    if (e.problem) notes.push(`${e.id}: ${e.problem}`)
    for (const w of e.warnings) notes.push(`${e.id}: ${w}`)
  }
  const widths = rows[0].map((_, i) => Math.max(...rows.map(r => r[i].length)))
  for (const r of rows) process.stdout.write(r.map((c, i) => i === r.length - 1 ? c : c.padEnd(widths[i])).join("  ") + "\n")
  for (const n of notes) process.stdout.write("warning: " + n + "\n")
}

const SKELETON = `#!/usr/bin/env bash
# A Nagi launcher extension's backend. Contract: docs/agents/launcher-extensions.md
# $1: {"command": "…", "context": "root" | "command" | "action", "query": "…",
#      "filter": "…", "limit": 200, "preferences": {…}, "action"?: "…", "item"?: "…"}
# stdout: {"items": [...]} (a list or grid), {"detail": {...}} (a detail command) or
#         {"notice": "…"} (an action). A non-zero exit: stderr's first line is shown.
# Try it: ./backend.sh '{"command":"items","query":""}' | jq
set -euo pipefail

req=\${1:-'{}'}
command=$(jq -r '.command // ""' <<<"$req")
context=$(jq -r '.context // ""' <<<"$req")
greeting=$(jq -r '.preferences.greeting // "Hello"' <<<"$req")

if [[ $context == action ]]; then
  # a "backend" action: .action and .item say which
  jq -nc --arg item "$(jq -r '.item' <<<"$req")" '{notice: ("Did something with " + $item), close: false}'
  exit 0
fi

case $command in
  items)
    jq -nc --arg g "$greeting" '{items: [
      { id: "hello", title: ($g + ", world"), subtitle: "an example item", icon: "info",
        section: "Examples", keywords: ["greeting"],
        accessories: [{text: "Text"}],
        drag: {text: ($g + ", world")},
        detail: {text: ($g + ", world"), metadata: [{label: "Kind", value: "text"}]},
        actions: [
          {title: "Copy Text", type: "copy", text: ($g + ", world")},
          {title: "Do Something", type: "backend", id: "something", key: "ctrl e"}
        ] },
      { id: "home", title: "Home Folder", subtitle: env.HOME, icon: "folder", section: "Examples",
        drag: {file: env.HOME},
        actions: [{title: "Open", type: "open", target: env.HOME}] }
    ]}' ;;
  *) echo "unknown command: $command" >&2; exit 1 ;;
esac
`

function extNew(name) {
  if (!name || !name.trim()) die("usage: nagi launcher ext new <name>", 2)
  const id = name.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
  if (!id) die("the name needs a letter or a digit")
  if (!onPath("jq")) die("the skeleton's backend needs jq")
  const dest = join(USER, id)
  if (existsSync(dest)) die(dest + " already exists")
  const native = subdirs(NATIVE).includes(id)
  mkdirSync(dest, { recursive: true })
  const title = name.trim()
  const manifest = {
    id, name: title, icon: "apps", version: "0.1.0", description: "An extension made with nagi launcher ext new",
    requires: ["jq"], backend: "backend.sh",
    commands: [{ id: "items", name: title, mode: "list", search: "local", detail: true, keywords: [id] }],
    preferences: [{ id: "greeting", title: "Greeting", type: "text", default: "Hello" }],
    secrets: []
  }
  writeFileSync(join(dest, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n")
  writeFileSync(join(dest, "backend.sh"), SKELETON)
  chmodSync(join(dest, "backend.sh"), 0o755)
  process.stdout.write(`nagi: created ${dest}\n`)
  if (native) process.stdout.write(`warning: it overrides the native '${id}' extension (same id)\n`)
  process.stdout.write(`      open it: nagi launcher open ${id}; the launcher reads it the next time it opens\n`)
}

function extSecret(op, extId, id) {
  if (!["set", "clear", "status"].includes(op) || !extId || !id)
    die("usage: nagi launcher ext secret set|clear|status <ext> <id>", 2)
  const ext = parsed().find(e => e.id === extId)
  if (!ext) die(`no extension '${extId}'`)
  const s = ext.secrets.find(x => x.id === id)
  if (!s) die(`'${extId}' declares no secret '${id}'`)
  if (!onPath("secret-tool")) die("no Secret Service: secret-tool is missing (package libsecret)")
  const attrs = ["nagi-launcher", extId, "secret", id]
  if (op === "set") {
    // secret-tool reads the value itself (a prompt on a terminal, else stdin): it never passes here
    const r = spawnSync("secret-tool", ["store", "--label=Nagi launcher: " + ext.name + ", " + s.title, ...attrs], { stdio: "inherit" })
    if (r.status !== 0) die("secret-tool store failed")
    process.stdout.write(`nagi: secret ${extId}/${id} stored\n`)
  } else if (op === "clear") {
    spawnSync("secret-tool", ["clear", ...attrs], { stdio: ["ignore", "ignore", "inherit"] })
    process.stdout.write(`nagi: secret ${extId}/${id} cleared\n`)
  } else {
    const r = spawnSync("secret-tool", ["lookup", ...attrs], { stdio: ["ignore", "ignore", "pipe"] })
    const state = r.status === 0 ? "set" : String(r.stderr || "").trim() ? "no Secret Service" : "not set"
    process.stdout.write(`${extId}/${id}: ${state}\n`)
    process.exitCode = r.status === 0 ? 0 : 1
  }
}

// ------------------------------------------------------------------ shortcuts

// combinations are read, drawn and compared as everywhere in Nagi (shell/js/combo.js)
const Combo = pure("js/combo.js")
const parseCombo = spec => Combo.parse(spec)
const caps = spec => parseCombo(spec) ? Array.from(Combo.capsFor(spec)) : []

// launcher.json: the repo's defaults, then the user's (same keys win; "" or null: none);
// `shortcutsOff` { "ext/cmd": true }: the key is kept, not bound
function config() {
  const base = readJson(join(REPO, "default/nagi/launcher.json")) || {}
  const user = readJson(join(CONFIG, "launcher.json"))
  const defaults = isObject(base.shortcuts) ? base.shortcuts : {}
  const shortcuts = Object.assign({}, defaults, isObject(user) && isObject(user.shortcuts) ? user.shortcuts : {})
  const off = isObject(user) && isObject(user.shortcutsOff) ? user.shortcutsOff : {}
  return { shortcuts, defaults, off, userValid: user === undefined || isObject(user) }
}

// the binds Hyprland has now, other than the launcher's own
function liveBinds() {
  let list
  if (process.env.NAGI_LAUNCHER_BINDS) list = readJson(process.env.NAGI_LAUNCHER_BINDS)
  else {
    const r = spawnSync("hyprctl", ["binds", "-j"], { encoding: "utf8" })
    try { list = r.status === 0 ? JSON.parse(r.stdout) : null } catch { list = null }
  }
  if (!Array.isArray(list)) return null
  return list.filter(b => !String(b.description || "").startsWith(BIND_TAG) && !b.mouse && (b.submap || "") === "")
}

// every shortcut with its state: ok | off | conflict | unknown | invalid
function shortcuts(override, turningOn) {
  const conf = config()
  const map = override || conf.shortcuts
  const exts = parsed()
  const binds = liveBinds()
  const out = []
  for (const [key, spec] of Object.entries(map)) {
    if (spec === null || spec === "") continue
    const c = parseCombo(spec)
    const target = Manifest.find(exts, key)
    const s = { command: key, key: target ? target.cmd.key : key, shortcut: String(spec), combo: c ? c.combo : "", caps: caps(spec), name: target ? target.cmd.name : "", state: "ok", reason: "" }
    if (!c) Object.assign(s, { state: "invalid", reason: "not a key combination: " + spec })
    else if (Combo.problem(c)) Object.assign(s, { state: "invalid", reason: spec + " " + Combo.problem(c) })
    else if (!target) Object.assign(s, { state: "unknown", reason: "no launcher command '" + key + "'" })
    else if (conf.off[target.cmd.key] === true && target.cmd.key !== turningOn) Object.assign(s, { state: "off", reason: "turned off" })
    else {
      const same = out.find(o => o.state === "ok" && o.key === target.cmd.key)
      const twin = out.find(o => o.state === "ok" && o.combo === c.combo)
      const taken = binds && binds.find(b => Combo.same(c, { mods: b.modmask, key: String(b.key) }))
      if (same) Object.assign(s, { state: "conflict", reason: "the same command as " + same.command })
      else if (twin) Object.assign(s, { state: "conflict", reason: "the same keys as " + twin.command })
      else if (taken) Object.assign(s, { state: "conflict", reason: "Hyprland binds it already (" + (taken.description || "a bind of user.lua") + ")" })
    }
    out.push(s)
  }
  return { list: out, checked: binds !== null }
}

function lua(list) {
  const lines = [
    "-- Written by `nagi launcher shortcuts apply` from launcher.json (default/nagi/launcher.json,",
    "-- then " + join(CONFIG, "launcher.json") + "). Don't edit: change launcher.json and apply again.",
    "local nagi = \"'\" .. (nagi_path or os.getenv(\"NAGI_PATH\")) .. \"/bin/nagi' \"",
    "-- the base config's (default/hypr/bindings.lua): it tells the shell without a process",
    "local open = nagi_launcher or function(key) return hl.dsp.exec_cmd(nagi .. \"launcher toggle \" .. key) end",
    ""
  ]
  for (const s of list) {
    if (s.state === "off") continue
    if (s.state !== "ok") {
      lines.push(`-- left out: ${s.command} (${s.shortcut}): ${s.reason}`)
      continue
    }
    lines.push(`hl.bind(${JSON.stringify(s.combo)}, open(${JSON.stringify(s.command)}), { description = ${JSON.stringify(BIND_TAG + s.name)} })`)
  }
  return lines.join("\n") + "\n"
}

function shortcutsList(json) {
  const r = shortcuts()
  if (json) {
    process.stdout.write(JSON.stringify(r) + "\n")
    return
  }
  for (const s of r.list) process.stdout.write(`${s.command.padEnd(24)} ${(s.combo || s.shortcut).padEnd(26)} ${s.state}${s.reason ? "  (" + s.reason + ")" : ""}\n`)
  if (!r.checked) process.stdout.write("warning: Hyprland's binds could not be read: conflicts not checked\n")
}

function shortcutsApply(quiet, ifChanged) {
  const r = shortcuts()
  const text = lua(r.list)
  if (ifChanged) {
    let current = ""
    try { current = readFileSync(HYPR_FILE, "utf8") } catch {}
    if (current === text) return
  }
  mkdirSync(dirname(HYPR_FILE), { recursive: true })
  writeFileSync(HYPR_FILE + ".tmp", text)
  renameSync(HYPR_FILE + ".tmp", HYPR_FILE)
  if (!quiet) {
    for (const s of r.list.filter(x => x.state !== "ok" && x.state !== "off")) process.stderr.write(`warning: ${s.command} (${s.shortcut}) left out: ${s.reason}\n`)
    process.stdout.write(`nagi: wrote ${HYPR_FILE} (${r.list.filter(x => x.state === "ok").length} shortcuts)\n`)
  }
  // reload only a Hyprland that loads the file: Nagi's base config, or nested
  if (process.env.NAGI_HYPR === "1" || process.env.NAGI_NESTED === "1") spawnSync("hyprctl", ["reload"], { stdio: "ignore" })
}

// the user's launcher.json, to change and write back (everything else in it kept)
function userConfig() {
  const user = readJson(join(CONFIG, "launcher.json"))
  if (user !== undefined && !isObject(user)) die(join(CONFIG, "launcher.json") + " is not a JSON object: fix it first")
  return user || {}
}

function writeUserConfig(user) {
  const file = join(CONFIG, "launcher.json")
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file + ".tmp", JSON.stringify(user, null, 2) + "\n")
  renameSync(file + ".tmp", file)
}

// the command a name stands for ("ext" or "ext/cmd"), or die
function commandOf(name) {
  const found = Manifest.find(parsed(), name || "")
  if (!found) die(`no launcher command '${name || ""}'`)
  return found
}

// `shortcuts set <cmd> <keys|none>`: judged first (a taken key is not saved), then written to
// launcher.json and applied. { ok, shortcut, combo, caps, state, reason }
function shortcutsSet(name, spec, json) {
  const found = commandOf(name)
  const key = found.cmd.key
  const remove = spec === undefined || ["", "none", "-"].includes(spec.trim().toLowerCase())
  const user = userConfig()
  const own = isObject(user.shortcuts) ? Object.assign({}, user.shortcuts) : {}
  const merged = Object.assign({}, config().shortcuts)
  const exts = parsed()
  // every spelling of this command ("apps", "apps/apps") gives way to its one full key
  for (const k of Object.keys(merged)) {
    const t = Manifest.find(exts, k)
    if (t && t.cmd.key === key && k !== key) {
      merged[k] = ""
      own[k] = ""
    }
  }
  let result = { ok: true, shortcut: "", combo: "", caps: [], state: "none", reason: "" }
  const offs = isObject(user.shortcutsOff) ? Object.assign({}, user.shortcutsOff) : {}
  delete offs[key]   // a new key (or none) turns it on
  if (remove) {
    merged[key] = ""
    own[key] = ""
  } else {
    const c = parseCombo(spec)
    if (!c) {
      result = { ok: false, shortcut: spec, combo: "", caps: [], state: "invalid", reason: "not a key combination: " + spec }
    } else if (Combo.problem(c)) {
      result = { ok: false, shortcut: spec, combo: c.combo, caps: caps(spec), state: "invalid", reason: spec + " " + Combo.problem(c) }
    } else {
      merged[key] = spec
      let mine = shortcuts(merged, key).list.find(x => x.key === key)
      // a command listed after this one holds the key too: the list only marks the later one
      const other = shortcuts().list.find(x => x.state === "ok" && x.key !== key && Combo.same(c, parseCombo(x.shortcut)))
      if (mine && mine.state === "ok" && other) mine = Object.assign({}, mine, { state: "conflict", reason: "the same keys as " + other.command })
      if (mine && mine.state !== "ok") result = { ok: false, shortcut: spec, combo: mine.combo, caps: mine.caps, state: mine.state, reason: mine.reason }
      else result = { ok: true, shortcut: spec, combo: c.combo, caps: caps(spec), state: "ok", reason: "" }
      own[key] = spec
    }
  }
  if (result.ok) {
    user.shortcuts = own
    if (Object.keys(offs).length) user.shortcutsOff = offs
    else delete user.shortcutsOff
    writeUserConfig(user)
    shortcutsApply(true)
  }
  if (json) process.stdout.write(JSON.stringify(result) + "\n")
  else process.stdout.write(result.ok ? `nagi: ${key}: ${result.combo || "no shortcut"}\n` : `nagi: ${key}: ${result.reason}\n`)
  process.exitCode = result.ok ? 0 : 1
}

// `shortcuts on|off <cmd>`: the key stays in launcher.json; on again only if it is free
function shortcutsToggle(name, on) {
  const key = commandOf(name).cmd.key
  const user = userConfig()
  const offs = isObject(user.shortcutsOff) ? Object.assign({}, user.shortcutsOff) : {}
  const list = shortcuts().list
  const mine = list.find(s => s.key === key)
  if (!mine) die(`${key} has no shortcut`)
  if (on) {
    const judged = shortcuts(null, key).list.find(s => s.key === key)
    if (judged.state !== "ok") die(`${key}: ${judged.reason}`)
    delete offs[key]
  } else offs[key] = true
  if (Object.keys(offs).length) user.shortcutsOff = offs
  else delete user.shortcutsOff
  writeUserConfig(user)
  shortcutsApply(true)
  process.stdout.write(`nagi: ${key}: ${on ? "on" : "off"}\n`)
}

// `shortcuts reset <cmd>`: back to the repo's key (or none), on
function shortcutsReset(name) {
  const key = commandOf(name).cmd.key
  const def = config().defaults[key]
  const user = userConfig()
  const own = isObject(user.shortcuts) ? Object.assign({}, user.shortcuts) : {}
  const offs = isObject(user.shortcutsOff) ? Object.assign({}, user.shortcutsOff) : {}
  const exts = parsed()
  for (const k of Object.keys(own)) {
    const t = Manifest.find(exts, k)
    if (k === key || (t && t.cmd.key === key)) delete own[k]
  }
  delete offs[key]
  if (def) {
    const judged = shortcuts(Object.assign({}, config().defaults, own, { [key]: def }), key).list.find(s => s.key === key)
    if (judged && judged.state !== "ok") die(`${key}: ${judged.reason}`)
  }
  if (Object.keys(own).length) user.shortcuts = own
  else delete user.shortcuts
  if (Object.keys(offs).length) user.shortcutsOff = offs
  else delete user.shortcutsOff
  writeUserConfig(user)
  shortcutsApply(true)
  process.stdout.write(`nagi: ${key}: ${def || "no shortcut"}\n`)
}

// `shortcuts table --json`: every command with its key, for `nagi keys list`
function shortcutsTable() {
  const conf = config()
  const r = shortcuts()
  const user = readJson(join(CONFIG, "launcher.json"))
  const aliases = isObject(user) && isObject(user.aliases) ? user.aliases : {}
  const commands = []
  for (const e of parsed()) {
    for (const c of e.commands) {
      const s = r.list.find(x => x.key === c.key)
      const def = String(conf.defaults[c.key] || "")
      const spec = s ? s.shortcut : ""
      const d = parseCombo(def), now = parseCombo(spec)
      commands.push({
        key: c.key, name: c.name, extension: e.name, icon: c.icon || e.icon, tint: c.tint, alias: String(aliases[c.key] || ""),
        shortcut: now ? now.combo : spec, default: d ? d.combo : "", on: conf.off[c.key] !== true,
        changed: (d ? d.combo : "") !== (now ? now.combo : spec) || conf.off[c.key] === true,
        state: s ? s.state : "none", reason: s && s.state !== "ok" && s.state !== "off" ? s.reason : ""
      })
    }
  }
  process.stdout.write(JSON.stringify({ commands, checked: r.checked }) + "\n")
}

// `config pref <ext> <id> <json value>`: checked against the manifest's type
function configPref(extId, id, raw) {
  const exts = parsed()
  const ext = exts.find(e => e.id === extId)
  if (!ext) die(`no launcher extension '${extId}'`)
  const p = ext.preferences.find(x => x.id === id)
  if (!p) die(`${extId} has no preference '${id}'`)
  let v
  try {
    v = JSON.parse(raw)
  } catch {
    die("the value is JSON: " + raw)
  }
  if (!p.valid(v)) die(`'${JSON.stringify(v)}' is not a valid ${p.type} for ${extId}/${id}`)
  const user = userConfig()
  if (!isObject(user.extensions)) user.extensions = {}
  if (!isObject(user.extensions[extId])) user.extensions[extId] = {}
  if (!isObject(user.extensions[extId].preferences)) user.extensions[extId].preferences = {}
  user.extensions[extId].preferences[id] = v
  writeUserConfig(user)
  process.stdout.write(`nagi: ${extId}/${id} = ${JSON.stringify(v)}\n`)
}

// `config alias <cmd|item key> <alias|none>`: lower case letters, digits, - and _, up to 16;
// one command or root item ("apps/apps/<desktop id>") each
function configAlias(name, alias) {
  const parts = String(name || "").split("/")
  // a root item's key is kept as it is, under the command it belongs to
  const key = parts.length > 2 ? (commandOf(parts.slice(0, 2).join("/")), name) : commandOf(name).cmd.key
  const a = (alias || "").trim().toLowerCase()
  const clear = a === "" || a === "none" || a === "-"
  const user = userConfig()
  const map = isObject(user.aliases) ? user.aliases : {}
  if (!clear) {
    if (!/^[a-z0-9_-]{1,16}$/.test(a)) die("an alias is 1 to 16 letters, digits, - or _")
    const taken = Object.keys(map).find(k => k !== key && String(map[k]).toLowerCase() === a)
    if (taken) die(`'${a}' is the alias of ${taken} already`, 1)
    map[key] = a
  } else {
    delete map[key]
  }
  user.aliases = map
  writeUserConfig(user)
  process.stdout.write(`nagi: ${key}: ${clear ? "no alias" : "alias " + a}\n`)
}

// doctor: problems as { state: ok | warn, text, fix }
function shortcutsCheck(json) {
  const r = shortcuts()
  const problems = r.list.filter(s => s.state !== "ok" && s.state !== "off").map(s => `${s.command} (${s.shortcut}): ${s.reason}`)
  let current = ""
  try { current = readFileSync(HYPR_FILE, "utf8") } catch {}
  // the file as apply would write it now (conflicts are judged without its own binds)
  const stale = current !== lua(r.list)
  if (stale) problems.push(current === "" ? HYPR_FILE + " is missing" : HYPR_FILE + " is out of date")
  const result = { ok: problems.length === 0, problems, checked: r.checked, fix: problems.length > (stale ? 1 : 0)
    ? "change the keys in " + join(CONFIG, "launcher.json") + (stale ? ", then: nagi launcher shortcuts apply" : "")
    : "nagi launcher shortcuts apply" }
  if (json) process.stdout.write(JSON.stringify(result) + "\n")
  else if (result.ok) process.stdout.write("nagi: launcher shortcuts ok\n")
  else for (const p of problems) process.stdout.write("warning: " + p + "\n")
  process.exitCode = result.ok ? 0 : 1
}

// ------------------------------------------------------------------ favorites (45d)
// <state>/launcher.json: the keys of the root items the user starred, in their order. The
// shell asks for the list when the launcher opens and after each change it makes.
function favoritesFile() {
  return join(stateRoot(), "launcher.json")
}

function favoritesRead() {
  try {
    return Array.from(Favorites.parse(readFileSync(favoritesFile(), "utf8"), m => process.stderr.write("warning: launcher.json: " + m + "\n")))
  } catch {
    return []
  }
}

function favorite(op, key, asJson, visible) {
  let list = favoritesRead()
  if (op !== "list") {
    if (!key) die("usage: nagi launcher favorite add|remove|up|down <key> [--visible <json list>] | list [--json]", 2)
    const r = Favorites.apply(list, op, key, visible)
    if (r.changed) {
      list = Array.from(r.list)
      mkdirSync(stateRoot(), { recursive: true })
      const tmp = favoritesFile() + ".tmp"
      writeFileSync(tmp, Favorites.serialize(list))
      renameSync(tmp, favoritesFile())
    }
  }
  if (asJson) process.stdout.write(JSON.stringify({ favorites: list }) + "\n")
  else for (const k of list) process.stdout.write(k + "\n")
}

// ------------------------------------------------------------------ recent and frecency (45f)
// <state>/launcher-recent.json (js/frecency.js). `recent` in launcher.json (defaults, then the
// user's): halfLifeDays, count (the Recent section), exclude (commands left out of it).
// Env (tests): NAGI_NOW (epoch seconds)
function recentSettings() {
  const base = readJson(join(REPO, "default/nagi/launcher.json")) || {}
  const user = readJson(join(CONFIG, "launcher.json"))
  const s = Object.assign({ halfLifeDays: 7, count: 5, exclude: [] }, isObject(base.recent) ? base.recent : {},
    isObject(user) && isObject(user.recent) ? user.recent : {})
  return {
    halfLife: typeof s.halfLifeDays === "number" && s.halfLifeDays > 0 ? s.halfLifeDays : 7,
    count: Number.isInteger(s.count) && s.count >= 0 ? Math.min(s.count, 50) : 5,
    exclude: Array.isArray(s.exclude) ? s.exclude.filter(x => typeof x === "string") : []
  }
}

function recentFile() {
  return join(stateRoot(), "launcher-recent.json")
}

function recentRead() {
  let text = ""
  try { text = readFileSync(recentFile(), "utf8") } catch {}
  return Frecency.parse(text, m => process.stderr.write("warning: launcher-recent.json: " + m + "\n"))
}

function recentWrite(items) {
  mkdirSync(stateRoot(), { recursive: true, mode: 0o700 })
  const tmp = recentFile() + "." + process.pid + ".tmp"
  writeFileSync(tmp, Frecency.serialize(items), { mode: 0o600 })
  renameSync(tmp, recentFile())
}

// a kept item whose file (the one it drags) is gone is not listed
function there(e) {
  const d = e.raw && e.raw.drag
  const file = d && (d.file || d.image)
  return typeof file !== "string" || existsSync(file)
}

function recent(op, key, opts, asJson) {
  const s = recentSettings()
  const now = process.env.NAGI_NOW ? Number(process.env.NAGI_NOW) * 1000 : Date.now()
  let items = recentRead()
  if (op === "open") {
    if (!key || !opts.cmd) die("usage: nagi launcher recent open <key> --cmd <ext/cmd> [--item <json>]", 2)
    let raw
    if (opts.item !== undefined) {
      try { raw = JSON.parse(opts.item) } catch { die("--item takes a JSON object", 2) }
      if (!isObject(raw)) die("--item takes a JSON object", 2)
    }
    items = Frecency.open(items, key, opts.cmd, raw, now, s.halfLife)
    recentWrite(items)
  } else if (op === "remove") {
    if (!key) die("usage: nagi launcher recent remove <key>", 2)
    items = Frecency.remove(items, key)
    recentWrite(items)
  } else if (op === "clear") {
    items = {}
    recentWrite(items)
  }
  const list = Array.from(Frecency.list(items, now, s.halfLife)).filter(there)
  if (asJson) process.stdout.write(JSON.stringify({ count: s.count, exclude: s.exclude, items: list }) + "\n")
  else if (op === "list") for (const e of list) process.stdout.write(`${e.score.toFixed(2).padStart(6)}  ${e.key}\n`)
  else if (op === "clear") process.stdout.write("nagi: recent items cleared\n")
}

// ------------------------------------------------------------------ folders (47b2)
// `folders [<path>…]`: what the shell watches (LauncherWatch), so that opening the launcher asks for
// nothing: { watch: [folders that exist], extensions, apps: [roots], tools, state, config }. A root
// that isn't there yet is watched by the nearest folder above it. <path>…: the `until` of answers
function folders(until) {
  const watch = new Set()
  const isDir = p => { try { return statSync(p).isDirectory() } catch { return false } }
  const above = p => { while (!isDir(p) && dirname(p) !== p) p = dirname(p); return p }
  const tree = (dir, depth) => {
    watch.add(dir)
    if (depth > 0) for (const d of subdirs(dir)) tree(join(dir, d), depth - 1)
  }
  const extensions = [NATIVE, USER, join(REPO, "extras"), join(DATA, "nagi/extras")]
  for (const r of extensions) if (!isDir(r)) watch.add(above(r))
  for (const base of extensions.slice(2)) if (isDir(base)) tree(base, 1)
  for (const r of roots()) if (isDir(r.dir)) tree(r.dir, 1)
  // a tool some extension waits for: seen when it is installed
  const missing = [...new Set(scan().flatMap(e => e.missing))]
  const bins = missing.length ? (process.env.PATH || "").split(delimiter).filter(isDir) : []
  for (const b of bins) watch.add(b)
  const data = [DATA].concat((process.env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(delimiter)).filter(Boolean)
  const apps = [...new Set(data.map(d => join(d, "applications")))]
  for (const a of apps) if (isDir(a)) tree(a, 3); else watch.add(above(a))
  const state = stateRoot()
  for (const d of [state, CONFIG]) watch.add(above(d))
  for (const p of until.filter(x => x.startsWith("/"))) if (isDir(p)) tree(p, 1); else watch.add(above(dirname(p)))
  process.stdout.write(JSON.stringify({ watch: [...watch].sort(), extensions, apps,
    tools: bins.flatMap(b => missing.map(t => join(b, t))), state, config: CONFIG }) + "\n")
}

// ------------------------------------------------------------------ main

const [group, sub, ...rest] = process.argv.slice(2)
const json = rest.includes("--json") || sub === "--json"
if (group === "ext") {
  if (sub === "list") extList(json)
  else if (sub === "new") extNew(rest.join(" "))
  else if (sub === "secret") extSecret(rest[0], rest[1], rest[2])
  else die("usage: nagi launcher ext list [--json] | new <name> | secret set|clear|status <ext> <id>", 2)
} else if (group === "shortcuts") {
  if (!sub || sub === "list" || sub === "--json") shortcutsList(json)
  else if (sub === "apply") shortcutsApply(rest.includes("--if-changed"), rest.includes("--if-changed"))
  else if (sub === "on" || sub === "off") shortcutsToggle(rest[0], sub === "on")
  else if (sub === "reset") shortcutsReset(rest[0])
  else if (sub === "table") shortcutsTable()
  else if (sub === "check") shortcutsCheck(json)
  else if (sub === "set" && rest[0]) shortcutsSet(rest[0], rest.filter(a => a !== "--json")[1], json)
  else die("usage: nagi launcher shortcuts [list] [--json] | apply | check [--json] | set <cmd> <keys|none> [--json]", 2)
} else if (group === "config") {
  if (sub === "pref" && rest.length >= 3) configPref(rest[0], rest[1], rest[2])
  else if (sub === "alias" && rest.length >= 1) configAlias(rest[0], rest[1])
  else die("usage: nagi launcher config pref <ext> <id> <json value> | alias <cmd> <alias|none>", 2)
} else if (group === "favorite") {
  // `--visible '<json list>'` (up, down): the keys the launcher shows; saved ones that are not there are skipped over
  const vAt = rest.indexOf("--visible")
  let visible
  if (vAt >= 0) {
    try { visible = JSON.parse(rest[vAt + 1]) } catch { die("--visible takes a JSON list of keys", 2) }
    if (!Array.isArray(visible)) die("--visible takes a JSON list of keys", 2)
    rest.splice(vAt, 2)
  }
  if (["add", "remove", "up", "down"].includes(sub)) favorite(sub, rest.filter(a => a !== "--json")[0], json, visible)
  else if (sub === "list" || sub === "--json" || !sub) favorite("list", "", json)
  else die("usage: nagi launcher favorite add|remove|up|down <key> [--visible <json list>] | list [--json]", 2)
} else if (group === "recent") {
  const take = name => {
    const at = rest.indexOf(name)
    return at < 0 ? undefined : rest.splice(at, 2)[1]
  }
  const opts = { item: take("--item"), cmd: take("--cmd") }
  if (["open", "remove", "clear"].includes(sub)) recent(sub, rest.filter(a => a !== "--json")[0], opts, json)
  else if (sub === "list" || sub === "--json" || !sub) recent("list", "", opts, json)
  else die("usage: nagi launcher recent open|remove|clear | list [--json]", 2)
} else if (group === "folders") {
  folders(process.argv.slice(3))
} else if (group === "caps") {
  // the shell: the key caps of every working shortcut, by command
  const out = {}
  for (const s of shortcuts().list) if (s.state === "ok") out[s.key] = s.caps
  process.stdout.write(JSON.stringify(out) + "\n")
} else {
  die("usage: nagi launcher ext … | shortcuts … | config … | favorite … | recent …", 2)
}
