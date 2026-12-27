// One system (49b): the launcher's commands in bindings.lua and keys.json, what bindings.lua really
// binds, the older launcher.json moved
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { writeFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { live, world, on, install } from "./world.mjs"

test("the user's key wins over a default on it, with only a reload; the doctor says so", () => {
  const w = world([])
  install(w)
  // as an update would: keys.lua from before the default was on that key
  writeFileSync(w.file("keys.json"), JSON.stringify({ "t-list/items": { keys: "SUPER + D" }, "emoji/emoji": { keys: "SUPER + 3" } }))
  assert.equal(w.nagi("apply").status, 0)
  assert.deepEqual(on(w, "SUPER + D"), [w.rows()["t-list/items"].name])
  assert.deepEqual(on(w, "SUPER + 3"), ["Emoji"])
  const c = JSON.parse(w.nagi("check", "--json").stdout)
  assert.match(c.problems.join("\n"), /downloads\/downloads: SUPER \+ D is used by .* \(launcher\), left out/)
  assert.match(c.fix, /nagi keys set downloads\/downloads/)
  const row = w.rows()["downloads/downloads"]
  assert.deepEqual([row.enabled, /Used by/.test(row.reason)], [false, true])
  assert.equal(JSON.parse(w.nagi("caps").stdout)["downloads/downloads"], undefined)
  // an id Nagi no longer has holds nothing back
  writeFileSync(w.file("hypr/keys.lua"), 'return { ["gone"] = { keys = "SUPER + D" } }')
  assert.deepEqual(on(w, "SUPER + D"), ["Downloads"])
  w.done()
})

test("two commands on one key: refused; by hand, the second goes back", () => {
  const w = world([])
  assert.equal(w.nagi("set", "emoji/emoji", "SUPER + E").status, 0)
  assert.match(w.nagi("set", "math/math", "SUPER + E").stderr, /used by Emoji \(launcher\)/)
  writeFileSync(w.file("keys.json"), JSON.stringify({ "emoji/emoji": { keys: "SUPER + E" }, "files/files": { keys: "SUPER + E" } }))
  w.nagi("apply")
  assert.deepEqual(on(w, "SUPER + E"), ["Emoji"])
  assert.match(w.nagi("check").stdout, /files\/files: SUPER \+ E is used by Emoji \(launcher\), left out/)
  w.done()
})

test("an extension that is gone: no dead bind, the doctor says so, reset takes it out", () => {
  const w = world([])
  install(w)
  assert.equal(w.nagi("set", "t-list/items", "SUPER + SHIFT + I").status, 0)
  assert.equal(on(w, "SUPER + SHIFT + I").length, 1)
  rmSync(w.file("launcher/extensions/t-list"), { recursive: true })
  assert.deepEqual(on(w, "SUPER + SHIFT + I"), [], "a reload is enough")
  assert.match(w.nagi("check").stdout, /t-list\/items: the launcher has no such command/)
  w.nagi("apply")
  assert.ok(!w.lua().includes("t-list"))
  assert.equal(w.nagi("reset", "t-list/items").status, 0)
  assert.deepEqual(w.json(), {})
  assert.equal(w.nagi("check").status, 0)
  w.done()
})

test("user.lua on a launcher default: bound twice, the doctor names the command that settles it", () => {
  const w = world(live([[64, "D", "My notes"]]))
  const c = JSON.parse(w.nagi("check", "--json").stdout)
  assert.match(c.problems.join(), /SUPER \+ D is bound twice: Downloads, and My notes in user\.lua/)
  assert.match(c.fix, /nagi keys off downloads\/downloads/)
  assert.equal(w.nagi("off", "downloads/downloads").status, 0)
  writeFileSync(join(w.h, "binds.json"), JSON.stringify(live([[64, "D", "My notes"]], ["downloads/downloads"])))
  assert.equal(w.nagi("check").status, 0)
  w.done()
})

test("a config Hyprland still runs from before 49b: its launcher binds are Nagi's, not user.lua's", () => {
  const w = world(live().map(b => ["Applications", "Downloads"].includes(b.description) ? Object.assign(b, { description: "Nagi launcher: " + b.description }) : b))
  assert.ok(!Object.keys(w.rows()).some(id => id.startsWith("user.")))
  w.done()
})
