// launcher.json's older shortcuts → keys.json (49b), and a new install
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { repo, registry, world, spelt, on, install, OLD } from "./world.mjs"

test("bindings.lua names every command of the launcher's own extensions", () => {
  const dir = join(repo, "shell/launcher/extensions")
  const have = readdirSync(dir).filter(d => existsSync(join(dir, d, "manifest.json"))).flatMap(d => {
    const m = JSON.parse(readFileSync(join(dir, d, "manifest.json"), "utf8"))
    return m.commands.map(c => m.id + "/" + c.id + " " + c.name)
  })
  assert.deepEqual(registry.filter(b => b.id.includes("/")).map(b => b.id + " " + b.description).sort(), have.sort())
})

test("a new install: no file, the four launcher keys, once each", () => {
  const w = world()
  assert.equal(w.nagi("migrate").status, 0)
  assert.ok(!existsSync(w.file("keys.json")) && !existsSync(w.file("hypr/keys.lua")))
  for (const [keys, name] of [["SUPER + A", "Applications"], ["SUPER + V", "Clipboard History"], ["SUPER + D", "Downloads"], ["SUPER + SHIFT + S", "Screenshots"]])
    assert.deepEqual(on(w, keys), [name])
  for (const keys of ["SUPER + Q", "SUPER + P", "SUPER + SHIFT + B", ""]) assert.deepEqual(on(w, keys), [], keys)
  w.nagi("set", "window.close-alt", "SUPER + Q")
  assert.deepEqual(on(w, "SUPER + Q"), ["Close window"])
  assert.equal(w.nagi("reset", "window.close-alt").status, 0)
  assert.deepEqual(w.json(), {})
  w.done()
})

test("migrate: changed, off, removed, an extension's own; twice; the rest of launcher.json and a copy kept", () => {
  const w = world([])
  install(w)
  writeFileSync(w.file("launcher.json"), JSON.stringify(OLD))
  writeFileSync(w.file("hypr/launcher.lua"), "-- old")
  writeFileSync(w.file("keys.json"), JSON.stringify({ lock: { keys: "SUPER + U" } }))
  assert.match(w.nagi("check").stdout, /still has the launcher's shortcuts/)
  assert.match(w.nagi("migrate", "--dry-run").stdout, /t-list\/items +SUPER \+ SHIFT \+ I/)
  assert.ok(existsSync(w.file("hypr/launcher.lua")), "a dry run writes nothing")
  const r = w.nagi("migrate")
  assert.equal(r.status, 0, r.stderr)
  const want = { lock: { keys: "SUPER + U" }, "apps/apps": { keys: spelt("HYPR + A") }, "emoji/emoji": { keys: spelt("HYPR + SHIFT + E") },
    "downloads/downloads": { keys: "" }, "t-list/items": { keys: "SUPER + SHIFT + I" }, "screenshots/screenshots": { on: false } }
  assert.deepEqual(w.json(), want)
  assert.deepEqual(JSON.parse(readFileSync(w.file("launcher.json"), "utf8")), { aliases: OLD.aliases, recent: OLD.recent })
  assert.ok(!existsSync(w.file("hypr/launcher.lua")))
  const copies = join(w.h, "state/nagi/keys-migration"), copy = join(copies, readdirSync(copies)[0])
  assert.deepEqual(JSON.parse(readFileSync(join(copy, "launcher.json"), "utf8")), OLD)
  assert.ok(existsSync(join(copy, "launcher.lua")) && existsSync(join(copy, "keys.json")))
  assert.deepEqual(on(w, spelt("HYPR + A")), ["Applications"])
  assert.deepEqual(on(w, "SUPER + SHIFT + I"), [w.rows()["t-list/items"].name])
  for (const keys of ["SUPER + A", "SUPER + D", "SUPER + SHIFT + S"]) assert.deepEqual(on(w, keys), [], keys)
  assert.match(w.nagi("migrate").stdout, /nothing to move/)
  assert.equal(readdirSync(copies).length, 1)
  assert.deepEqual(w.json(), want)
  assert.equal(w.nagi("check").status, 0)
  // stopped half way (keys.json written, launcher.json not yet): the next run ends the same
  writeFileSync(w.file("launcher.json"), JSON.stringify(OLD))
  assert.equal(w.nagi("migrate").status, 0)
  assert.deepEqual(w.json(), want)
  assert.ok(!JSON.parse(readFileSync(w.file("launcher.json"), "utf8")).shortcuts)
  w.done()
})

test("migrate: the first `nagi keys` that writes does it", () => {
  const w = world([])
  writeFileSync(w.file("launcher.json"), JSON.stringify({ shortcuts: { "emoji/emoji": "SUPER + E" } }))
  assert.equal(w.nagi("set", "lock", "SUPER + U").status, 0)
  assert.deepEqual(w.json(), { "emoji/emoji": { keys: "SUPER + E" }, lock: { keys: "SUPER + U" } })
  w.done()
})

test("migrate: files that disagree or are broken are left alone, and it says so", () => {
  for (const [keys, launcher, why] of [
    [JSON.stringify({ "apps/apps": { keys: "SUPER + Z" } }), JSON.stringify({ shortcuts: { "apps/apps": "HYPR + A" } }), /disagree on apps\/apps/],
    ["{ nope", JSON.stringify({ shortcuts: { "apps/apps": "HYPR + A" } }), /keys\.json is not a JSON object/],
    ["{}", "{ nope", /launcher\.json is not a JSON object/],
    ["{}", JSON.stringify({ shortcuts: ["x"] }), /not what Nagi wrote/]]) {
    const w = world([])
    writeFileSync(w.file("keys.json"), keys)
    writeFileSync(w.file("launcher.json"), launcher)
    writeFileSync(w.file("hypr/launcher.lua"), "-- old")
    const r = w.nagi("migrate")
    assert.equal(r.status, 1)
    assert.match(r.stderr, why)
    assert.match(w.nagi("check").stdout, why)
    assert.equal(w.nagi("set", "emoji/emoji", "SUPER + E").status, 1, "a launcher key can't be told yet")
    assert.deepEqual([readFileSync(w.file("keys.json"), "utf8"), readFileSync(w.file("launcher.json"), "utf8"), readFileSync(w.file("hypr/launcher.lua"), "utf8")], [keys, launcher, "-- old"])
    w.done()
  }
})
