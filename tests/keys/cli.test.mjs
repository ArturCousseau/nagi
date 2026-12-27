// `nagi keys …` against test folders (never ~/.config): the registry, keys.json, the file
// Hyprland reads and the conflicts between Nagi, the launcher and user.lua
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { repo, registry, live, world, on } from "./world.mjs"

test("ids are unique; every editable bind has one, a category and a description", () => {
  const ids = registry.map(b => b.id).filter(Boolean)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ["launcher", "nagi-menu", "settings", "lock", "window.close", "volume.up", "media.next"])
    assert.ok(ids.includes(id), id)
  for (const b of registry) assert.ok(b.category && b.description && (b.keys || b.id), b.description)
  for (const id of ["browser-alt", "window.close-alt", "window.pseudo"]) assert.equal(registry.find(b => b.id === id).keys, "", id)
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
  assert.match(w.nagi("set", "settings", "K").stderr, /needs Ctrl, Alt or Super/)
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
  assert.match(w.lua(), /\["apps\/apps"\] = \{ off = true \}/)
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
  assert.ok(!/ghost|"lock"/.test(w.lua()))
  c = JSON.parse(w.nagi("check", "--json").stdout)
  assert.match(c.problems.join(), /ghost: no such bind/)
  assert.match(c.problems.join(), /window\.close: SUPER \+ W is used by Settings, left out/)
  writeFileSync(w.file("keys.json"), "{}")
  assert.match(w.nagi("check").stdout, /out of date/)
  w.done()
})
