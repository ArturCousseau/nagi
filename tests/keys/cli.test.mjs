// `nagi keys …` against test folders (never ~/.config): the registry, keys.json, the file
// Hyprland reads and the conflicts between Nagi, the launcher and user.lua
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const repo = join(dirname(fileURLToPath(import.meta.url)), "../..")
const registry = JSON.parse(spawnSync("lua", [join(repo, "bin/nagi-binds.lua"), repo], { encoding: "utf8" }).stdout)

const MODS = { SHIFT: 1, CTRL: 4, ALT: 8, SUPER: 64 }
// `hyprctl binds -j` as the base config (plus `extra`) would answer
function live(extra = [], without = []) {
  return registry.filter(b => !without.includes(b.id)).map(b => {
    const parts = b.keys.split(" + "), key = parts.pop()
    const code = /^code:(\d+)$/.exec(key)
    return { modmask: parts.reduce((m, p) => m | MODS[p], 0), key: code ? "" : key, keycode: code ? +code[1] : 0,
             description: b.description, mouse: b.mouse, submap: "" }
  }).concat(extra.map(([modmask, key, description]) => ({ modmask, key, keycode: 0, description, submap: "" })))
}

function world(binds = live()) {
  const h = mkdtempSync(join(tmpdir(), "nagi-keys-"))
  mkdirSync(join(h, "config/hypr"), { recursive: true })
  writeFileSync(join(h, "binds.json"), JSON.stringify(binds))
  const env = Object.assign({}, process.env, { HOME: h, XDG_CONFIG_HOME: join(h, "xdg"), XDG_DATA_HOME: join(h, "data"),
    XDG_STATE_HOME: join(h, "state"), NAGI_CONFIG_DIR: join(h, "config"), NAGI_LAUNCHER_BINDS: join(h, "binds.json") })
  delete env.NAGI_HYPR
  delete env.NAGI_NESTED
  const nagi = (...args) => spawnSync(join(repo, "bin/nagi"), ["keys", ...args], { env, encoding: "utf8" })
  return {
    h, nagi,
    file: p => join(h, "config", p),
    rows: () => Object.fromEntries(JSON.parse(nagi("list", "--json").stdout).map(r => [r.id, r])),
    lua: () => readFileSync(join(h, "config/hypr/keys.lua"), "utf8"),
    json: () => JSON.parse(readFileSync(join(h, "config/keys.json"), "utf8")),
    done: () => rmSync(h, { recursive: true, force: true })
  }
}

test("ids are unique; every editable bind has one, a category and a description", () => {
  const ids = registry.map(b => b.id).filter(Boolean)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ["launcher", "nagi-menu", "settings", "lock", "window.close", "volume.up", "media.next"])
    assert.ok(ids.includes(id), id)
  for (const b of registry) assert.ok(b.category && b.description && b.keys, b.description)
})

test("docs/keys.md has the defaults", () => {
  const w = world()
  writeFileSync(w.file("keys.json"), JSON.stringify({ settings: { keys: "SUPER + U" } }))
  const md = w.nagi("--markdown", "--defaults").stdout.trim()
  assert.ok(readFileSync(join(repo, "docs/keys.md"), "utf8").includes(md))
  assert.ok(md.includes("`SUPER + I` | Settings"))
  w.done()
})

test("set, remove, off, on, reset: keys.json and keys.lua", () => {
  const w = world()
  assert.equal(w.nagi("set", "settings", "SUPER + U").status, 0)
  assert.deepEqual(w.json(), { settings: { keys: "SUPER + U" } })
  assert.match(w.lua(), /\["settings"\] = \{ keys = "SUPER \+ U" \}/)
  assert.equal(w.nagi("off", "settings").status, 0)
  assert.match(w.lua(), /keys = "SUPER \+ U", off = true/)
  assert.equal(w.nagi("on", "settings").status, 0)
  assert.equal(w.nagi("set", "settings", "none").status, 0)
  assert.match(w.lua(), /\["settings"\] = \{ keys = "" \}/)
  assert.equal(w.nagi("on", "settings").status, 1)
  assert.equal(w.nagi("reset", "settings").status, 0)
  assert.deepEqual(w.json(), {})
  assert.ok(!w.lua().includes("] = {"))
  // setting the default keeps no key
  w.nagi("set", "lock", "SUPER + CTRL + L")
  assert.deepEqual(w.json(), {})
  w.done()
})

test("a taken key is refused with the name, the old one stays: Nagi, user.lua, the launcher", () => {
  const w = world(live([[64, "U", "My notes"], [64, "Y", ""]]))
  for (const [keys, who] of [["SUPER + W", /Close window/], ["SUPER + U", /My notes \(user\.lua\)/],
    ["SUPER + Y", /a bind \(user\.lua\)/], ["SUPER + A", /Applications \(launcher\)/], ["SUPER + 3", /Workspace 1/],
    ["ALT + grave", /window of this app/]]) {
    const r = w.nagi("set", "settings", keys)
    assert.equal(r.status, 1, keys)
    assert.match(r.stderr, who, keys)
  }
  assert.ok(!existsSync(w.file("keys.json")))
  assert.match(w.nagi("set", "settings", "K").stderr, /needs HYPR/)
  assert.equal(w.nagi("set", "settings", "F9").status, 0)
  // the launcher's side of the same rule
  const launcher = w.nagi("set", "downloads/downloads", "SUPER + W")
  assert.equal(launcher.status, 1)
  assert.match(launcher.stderr, /Close window/)
  w.done()
})

test("turning on or back to a default someone else took is refused; --all puts Nagi's back", () => {
  const w = world()
  w.nagi("off", "settings")
  writeFileSync(join(w.h, "binds.json"), JSON.stringify(live([], ["settings"])))
  assert.equal(w.nagi("set", "lock", "SUPER + I").status, 0)
  assert.match(w.nagi("on", "settings").stderr, /Lock the screen/)
  assert.match(w.nagi("reset", "settings").stderr, /Lock the screen/)
  writeFileSync(w.file("launcher.json"), JSON.stringify({ aliases: { "apps/apps": "a" } }))
  assert.equal(w.nagi("reset", "--all").status, 0)
  assert.deepEqual(w.json(), {})
  assert.deepEqual(JSON.parse(readFileSync(w.file("launcher.json"), "utf8")), { aliases: { "apps/apps": "a" } })
  w.done()
})

test("launcher commands: listed with and without a key, off keeps the key, reset", () => {
  const w = world()
  let rows = w.rows()
  assert.equal(rows["apps/apps"].enabled, true)
  assert.equal(rows["emoji/emoji"].keys, "")
  assert.equal(rows["emoji/emoji"].enabled, false)
  assert.equal(w.nagi("off", "apps/apps").status, 0)
  rows = w.rows()
  assert.deepEqual([rows["apps/apps"].keys, rows["apps/apps"].enabled, rows["apps/apps"].changed], ["SUPER + A", false, true])
  assert.ok(!w.lua || !readFileSync(w.file("hypr/launcher.lua"), "utf8").includes("toggle apps/apps"))
  assert.equal(w.nagi("on", "apps/apps").status, 0)
  assert.equal(w.nagi("set", "emoji/emoji", "HYPR + E").status, 0)
  assert.equal(w.rows()["emoji/emoji"].changed, true)
  assert.equal(w.nagi("reset", "emoji/emoji").status, 0)
  assert.equal(w.rows()["emoji/emoji"].keys, "")
  w.done()
})

test("read only rows and user.lua: what really holds", () => {
  // user.lua: removed Lock, replaced Float with its own, moved Terminal
  const w = world(live([[64, "T", "My thing"], [64, "X", "Terminal"]], ["lock", "window.float", "terminal"]))
  const rows = w.rows()
  assert.deepEqual([rows.lock.keys, rows.lock.editable, rows.lock.reason], ["", false, "Removed in user.lua"])
  assert.deepEqual([rows["window.float"].keys, rows["window.float"].reason], ["", "Replaced in user.lua"])
  assert.deepEqual([rows.terminal.keys, rows.terminal.editable, rows.terminal.reason], ["SUPER + X", false, "Set in user.lua"])
  assert.equal(rows["user.1"].name, "My thing")
  assert.equal(rows.workspaces.editable, false)
  assert.equal(rows["fixed.next-window"].editable, false)
  for (const id of ["lock", "terminal", "workspaces", "user.1", "fixed.next-window"]) assert.equal(w.nagi("set", id, "SUPER + U").status, 1, id)
  w.done()
})

test("a bad keys.json or an unknown id: the defaults, and check says so", () => {
  const w = world()
  assert.equal(w.nagi("check").status, 0)
  writeFileSync(w.file("keys.json"), "{ nope")
  let c = JSON.parse(w.nagi("check", "--json").stdout)
  assert.equal(c.ok, false)
  assert.match(c.problems[0], /not a JSON object/)
  assert.equal(w.nagi("set", "lock", "SUPER + U").status, 1)
  writeFileSync(w.file("keys.json"), JSON.stringify({ ghost: { keys: "SUPER + U" }, lock: { keys: "Q" },
    settings: { keys: "SUPER + W" }, terminal: { keys: "SUPER + Z" } }))
  assert.equal(w.nagi("apply").status, 0)
  assert.match(w.lua(), /\["terminal"\]/)
  assert.ok(!/ghost|"lock"|"settings"/.test(w.lua()))
  c = JSON.parse(w.nagi("check", "--json").stdout)
  assert.match(c.problems.join(), /ghost: no such bind/)
  assert.match(c.problems.join(), /Close window/)
  writeFileSync(w.file("keys.json"), "{}")
  assert.match(w.nagi("check").stdout, /out of date/)
  w.done()
})

const HYPER = { "launcher": "HYPR + SPACE", "nagi-menu": "HYPR + SHIFT + SPACE", "apps/apps": "HYPR + A",
  "clipboard/clipboard": "HYPR + SHIFT + V", "downloads/downloads": "HYPR + SHIFT + D", "screenshots/screenshots": "HYPR + SHIFT + S" }
const spelt = k => k.replace("HYPR", "CTRL + ALT + SUPER")
const launcherJson = w => JSON.parse(readFileSync(w.file("launcher.json"), "utf8"))
// what Hyprland would answer after the reload that `scheme` asks for
function reloaded(w, extra = []) {
  const keys = existsSync(w.file("keys.json")) ? w.json() : {}
  writeFileSync(join(w.h, "binds.json"), JSON.stringify(live(extra).map(b => {
    const id = (registry.find(r => r.description === b.description && r.id) || {}).id
    if (!id || !keys[id] || !keys[id].keys) return b
    const parts = keys[id].keys.split(" + "), key = parts.pop()
    return Object.assign({}, b, { modmask: parts.reduce((m, p) => m | MODS[p], 0), key })
  })))
}

test("the defaults need no HYPR and no two are the same", () => {
  const w = world()
  const rows = Object.values(w.rows()).filter(r => r.keys && !r.keys.includes("…"))
  for (const r of rows) assert.ok(!r.keys.startsWith("CTRL + ALT + SUPER"), r.id)
  assert.equal(new Set(rows.map(r => r.keys.toUpperCase())).size, rows.length)
  assert.equal(w.nagi("check").status, 0)
  assert.equal(w.nagi("who", "SUPER + SPACE").stdout.trim(), "Launcher")
  w.done()
})

test("scheme: super → hyper → super, twice each, nothing left behind", () => {
  const w = world()
  const kept = { shortcuts: { "emoji/emoji": "HYPR + SHIFT + E" }, aliases: { "apps/apps": "a" } }
  writeFileSync(w.file("launcher.json"), JSON.stringify(kept))
  writeFileSync(w.file("keys.json"), JSON.stringify({ lock: { keys: "SUPER + U" } }))
  assert.equal(w.nagi("scheme").stdout, "super\n")
  let r = w.nagi("scheme", "hyper")
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /scheme hyper, 6 changed/)
  reloaded(w)
  assert.equal(w.nagi("scheme").stdout, "hyper\n")
  let rows = w.rows()
  for (const [id, keys] of Object.entries(HYPER)) assert.equal(rows[id].keys, spelt(keys), id)
  assert.match(readFileSync(w.file("hypr/launcher.lua"), "utf8"), /hl\.bind\("CTRL \+ ALT \+ SUPER \+ SHIFT \+ V", open\("clipboard\/clipboard"\)/)
  const files = ["keys.json", "launcher.json", "hypr/keys.lua", "hypr/launcher.lua"]
  const before = files.map(f => readFileSync(w.file(f), "utf8"))
  assert.match(w.nagi("scheme", "hyper").stdout, /nothing to change/)
  assert.deepEqual(files.map(f => readFileSync(w.file(f), "utf8")), before)
  assert.equal(w.nagi("scheme", "super").status, 0)
  reloaded(w)
  assert.equal(w.nagi("scheme").stdout, "super\n")
  assert.deepEqual(launcherJson(w), kept)
  assert.deepEqual(w.json(), { lock: { keys: "SUPER + U" } })
  assert.match(w.nagi("scheme", "super").stdout, /nothing to change/)
  assert.equal(w.nagi("check").status, 0)
  assert.equal(w.nagi("scheme", "banana").status, 2)
  w.done()
})

test("scheme: twice from nothing writes no file", () => {
  const w = world()
  assert.match(w.nagi("scheme", "super").stdout, /nothing to change/)
  for (const f of ["keys.json", "launcher.json", "hypr/keys.lua"]) assert.ok(!existsSync(w.file(f)), f)
  w.done()
})

test("scheme: a key changed, removed or turned off by hand stays and is listed", () => {
  const w = world()
  writeFileSync(w.file("keys.json"), JSON.stringify({ launcher: { keys: "SUPER + R" }, "nagi-menu": { on: false } }))
  const own = { shortcuts: { "apps/apps": "SUPER + Z", "downloads/downloads": "" }, shortcutsOff: { "clipboard/clipboard": true } }
  writeFileSync(w.file("launcher.json"), JSON.stringify(own))
  writeFileSync(join(w.h, "binds.json"), JSON.stringify(live([], ["launcher", "nagi-menu"]).concat({ modmask: 64, key: "R", description: "Launcher", submap: "" })))
  const r = w.nagi("scheme", "hyper")
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /1 changed/)
  assert.match(r.stdout, /Launcher +SUPER \+ R +left as it is: changed by hand/)
  assert.match(r.stdout, /Nagi menu .*turned off/)
  assert.match(r.stdout, /Applications +SUPER \+ Z .*changed by hand/)
  assert.match(r.stdout, /Clipboard History .*turned off/)
  assert.match(r.stdout, /Downloads .*has no key/)
  assert.deepEqual(w.json(), { launcher: { keys: "SUPER + R" }, "nagi-menu": { on: false } })
  assert.deepEqual(launcherJson(w).shortcuts, Object.assign({}, own.shortcuts, { "screenshots/screenshots": "HYPR + SHIFT + S" }))
  assert.match(w.nagi("scheme").stdout, /^custom\n/)
  assert.equal(w.nagi("scheme", "super").status, 0)
  assert.deepEqual(launcherJson(w), own)
  w.done()
})

test("scheme: a key of user.lua's, or of another shortcut, keeps only that one out", () => {
  const w = world(live([[76, "SPACE", "My notes"]]))
  writeFileSync(w.file("launcher.json"), JSON.stringify({ shortcuts: { "emoji/emoji": "HYPR + A" } }))
  const r = w.nagi("scheme", "hyper")
  assert.equal(r.status, 1)
  assert.match(r.stdout, /4 changed/)
  assert.match(r.stderr, /Launcher stays on SUPER \+ SPACE: HYPR \+ SPACE is used by My notes \(user\.lua\)/)
  assert.match(r.stderr, /Applications stays on SUPER \+ A: HYPR \+ A is used by .*Emoji.* \(launcher\)/)
  assert.deepEqual(Object.keys(w.json()), ["nagi-menu"])
  assert.match(w.nagi("scheme").stdout, /^custom\n/)
  w.done()
})

test("scheme: a bind user.lua moved is user.lua's", () => {
  const w = world(live([[64, "X", "Launcher"]], ["launcher"]))
  const r = w.nagi("scheme", "hyper")
  assert.match(r.stdout, /5 changed/)
  assert.match(r.stdout, /Launcher +SUPER \+ X +left as it is: set in user\.lua/)
  assert.ok(!w.json().launcher)
  w.done()
})

test("scheme: a broken keys.json or launcher.json: nothing is written", () => {
  for (const f of ["keys.json", "launcher.json"]) {
    const w = world()
    writeFileSync(w.file(f), "{ nope")
    const r = w.nagi("scheme", "hyper")
    assert.equal(r.status, 1)
    assert.match(r.stderr, new RegExp(f.replace(".", "\\.") + " is not a JSON object"))
    assert.equal(readFileSync(w.file(f), "utf8"), "{ nope")
    for (const other of ["keys.json", "launcher.json", "hypr/keys.lua", "hypr/launcher.lua"].filter(o => o !== f)) assert.ok(!existsSync(w.file(other)), other)
    w.done()
  }
})

test("Super + Space for the launcher and for the layout: scheme and doctor say so", () => {
  const w = world()
  const env = Object.assign({}, process.env, { HOME: w.h, XDG_CONFIG_HOME: join(w.h, "xdg"), NAGI_CONFIG_DIR: w.file(""), NAGI_LAUNCHER_BINDS: join(w.h, "binds.json") })
  delete env.NAGI_HYPR
  const doctor = () => JSON.parse(spawnSync(join(repo, "bin/nagi"), ["doctor", "--json"], { env, encoding: "utf8" }).stdout).checks.find(c => c.id === "space-key")
  writeFileSync(w.file("hypr.json"), JSON.stringify({ input: { kb_options: "" } }))
  assert.equal(doctor(), undefined)
  writeFileSync(w.file("hypr.json"), JSON.stringify({ input: { kb_options: "compose:ralt,grp:win_space_toggle" } }))
  const c = doctor()
  assert.equal(c.status, "warn")
  assert.match(c.text, /two things: Launcher, and switching/)
  assert.match(c.fix, /switch-key alt\+alt/)
  w.nagi("scheme", "hyper")
  reloaded(w)
  assert.equal(doctor(), undefined)
  assert.match(w.nagi("scheme", "super").stderr, /also switches the keyboard layout/)
  w.done()
})

test("Hyprland --verify-config: with the user's keys, and with a broken keys.lua", () => {
  const w = world()
  const conf = join(w.h, "main.lua")
  writeFileSync(conf, `dofile(${JSON.stringify(join(repo, "default/hypr/hyprland.lua"))})\n`)
  const env = Object.assign({}, process.env, { NAGI_CONFIG_DIR: w.file(""), NAGI_HYPR_USER_DIR: w.h, XDG_CONFIG_HOME: join(w.h, "xdg") })
  const verify = () => spawnSync("Hyprland", ["--verify-config", "-c", conf], { env, encoding: "utf8" })
  if (verify().error) return w.done()   // no Hyprland here
  for (const text of ["", 'return { ["lock"] = { keys = "SUPER + U" }, ["record"] = { off = true } }', "return {{{", 'return "x"', 'return { ["lock"] = { keys = "nonsense +" } }']) {
    writeFileSync(w.file("hypr/keys.lua"), text)
    const r = verify()
    assert.equal(r.status, 0, text + "\n" + r.stdout.slice(-600))
    assert.match(r.stdout, /config ok/, text)
  }
  // both schemes, as `nagi keys scheme` writes them
  rmSync(w.file("hypr/keys.lua"))
  for (const name of ["hyper", "super"]) {
    assert.equal(w.nagi("scheme", name).status, 0)
    reloaded(w)
    const r = verify()
    assert.equal(r.status, 0, name + "\n" + r.stdout.slice(-600))
    assert.match(r.stdout, /config ok/, name)
  }
  w.done()
})
