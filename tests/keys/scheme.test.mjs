// `nagi keys scheme`: the six keys on SUPER or HYPR, against test folders
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { repo, live, world, HYPER, spelt, reloaded } from "./world.mjs"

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
  const kept = { "emoji/emoji": { keys: spelt("HYPR + SHIFT + E") }, lock: { keys: "SUPER + U" } }
  writeFileSync(w.file("keys.json"), JSON.stringify(kept))
  assert.equal(w.nagi("scheme").stdout, "super\n")
  let r = w.nagi("scheme", "hyper")
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /scheme hyper, 6 changed/)
  reloaded(w)
  assert.equal(w.nagi("scheme").stdout, "hyper\n")
  let rows = w.rows()
  for (const [id, keys] of Object.entries(HYPER)) assert.equal(rows[id].keys, spelt(keys), id)
  assert.deepEqual(rows["apps/apps"].caps, ["HYPR", "A"])
  assert.match(w.lua(), /\["clipboard\/clipboard"\] = \{ keys = "CTRL \+ ALT \+ SUPER \+ SHIFT \+ V" \}/)
  const files = ["keys.json", "hypr/keys.lua"]
  const before = files.map(f => readFileSync(w.file(f), "utf8"))
  assert.match(w.nagi("scheme", "hyper").stdout, /nothing to change/)
  assert.deepEqual(files.map(f => readFileSync(w.file(f), "utf8")), before)
  assert.equal(w.nagi("scheme", "super").status, 0)
  reloaded(w)
  assert.equal(w.nagi("scheme").stdout, "super\n")
  assert.deepEqual(w.json(), kept)
  assert.deepEqual(w.rows()["emoji/emoji"].caps, ["Super", "Shift", "Ctrl", "Alt", "E"], "HYPR is drawn in the hyper scheme only")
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
  const own = { launcher: { keys: "SUPER + R" }, "nagi-menu": { on: false }, "apps/apps": { keys: "SUPER + Z" }, "downloads/downloads": { keys: "" }, "clipboard/clipboard": { on: false } }
  writeFileSync(w.file("keys.json"), JSON.stringify(own))
  writeFileSync(join(w.h, "binds.json"), JSON.stringify(live([[64, "R", "Launcher"], [64, "Z", "Applications"]], Object.keys(own))))
  const r = w.nagi("scheme", "hyper")
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /1 changed/)
  assert.match(r.stdout, /Launcher +SUPER \+ R +left as it is: changed by hand/)
  assert.match(r.stdout, /Nagi menu .*turned off/)
  assert.match(r.stdout, /Applications +SUPER \+ Z .*changed by hand/)
  assert.match(r.stdout, /Clipboard History .*turned off/)
  assert.match(r.stdout, /Downloads .*has no key/)
  assert.deepEqual(w.json(), Object.assign({}, own, { "screenshots/screenshots": { keys: spelt("HYPR + SHIFT + S") } }))
  assert.deepEqual(JSON.parse(w.nagi("caps").stdout), { "apps/apps": ["Super", "Z"], "screenshots/screenshots": ["HYPR", "Shift", "S"] })
  assert.match(w.nagi("scheme").stdout, /^custom\n/)
  assert.equal(w.nagi("scheme", "super").status, 0)
  assert.deepEqual(w.json(), own)
  w.done()
})

test("scheme: a key of user.lua's, or of another shortcut, keeps only that one out", () => {
  const w = world(live([[76, "SPACE", "My notes"]]))
  writeFileSync(w.file("keys.json"), JSON.stringify({ "emoji/emoji": { keys: "HYPR + A" } }))
  const r = w.nagi("scheme", "hyper")
  assert.equal(r.status, 1)
  assert.match(r.stdout, /4 changed/)
  assert.match(r.stderr, /Launcher stays on SUPER \+ SPACE: HYPR \+ SPACE is used by My notes \(user\.lua\)/)
  assert.match(r.stderr, /Applications stays on SUPER \+ A: HYPR \+ A is used by .*Emoji.* \(launcher\)/)
  assert.ok(!w.json().launcher && !w.json()["apps/apps"])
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

test("scheme: a broken keys.json, or a launcher.json still to be moved that is broken: nothing is written", () => {
  for (const f of ["keys.json", "launcher.json"]) {
    const w = world()
    writeFileSync(w.file(f), "{ nope")
    writeFileSync(w.file("hypr/launcher.lua"), "-- old")
    const r = w.nagi("scheme", "hyper")
    assert.equal(r.status, 1)
    assert.match(r.stderr, new RegExp(f.replace(".", "\\.") + " is not a JSON object"))
    assert.equal(readFileSync(w.file(f), "utf8"), "{ nope")
    assert.equal(readFileSync(w.file("hypr/launcher.lua"), "utf8"), "-- old")
    for (const other of ["keys.json", "launcher.json", "hypr/keys.lua"].filter(o => o !== f)) assert.ok(!existsSync(w.file(other)), other)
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
