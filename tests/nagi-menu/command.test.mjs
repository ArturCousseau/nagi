// shell/js/command.js and favorites.js
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { plain, load } from "./fixture.mjs"

const C = load("js/command.js")
const F = load("launcher/js/favorites.js")

test("split reads words and quotes", () => {
  assert.deepEqual(plain(C.split("  nagi  record --audio ")), ["nagi", "record", "--audio"])
  assert.deepEqual(plain(C.split("nagi a 'b c' \"d \\\"e\" ''")), ["nagi", "a", "b c", "d \"e", ""])
  assert.deepEqual(plain(C.split("nagi 'it'\\''s'")), ["nagi", "it's"])
  assert.equal(C.split("nagi 'x"), null)
})

test("resolve: the nagi path, ~ expanded, nothing else runs", () => {
  assert.deepEqual(plain(C.resolve("nagi open ~/a ; rm", "/r/bin/nagi", "/h").argv), ["/r/bin/nagi", "open", "/h/a", ";", "rm"])
  assert.ok(C.resolve("rm -rf /", "/r/bin/nagi", "/h").error)
  assert.ok(C.resolve("nagi 'x", "/r/bin/nagi", "/h").error)
  assert.ok(C.resolve("", "/r/bin/nagi", "/h").error)
})

test("favorites: add, remove, order, a broken file", () => {
  let r = F.apply([], "add", "a")
  r = F.apply(r.list, "add", "b")
  assert.equal(F.apply(r.list, "add", "a").changed, false)
  assert.deepEqual(plain(F.apply(r.list, "remove", "a").list), ["b"])
  assert.equal(F.apply(r.list, "remove", "z").changed, false)
  assert.deepEqual(plain(F.parse(F.serialize(["a", "a", 1, "", "b"]))), ["a", "b"])
  let err = ""
  assert.deepEqual(plain(F.parse("{", m => err = m)), [])
  assert.notEqual(err, "")
  assert.deepEqual(plain(F.parse("")), [])
})

test("favorites: move up and down swap with the neighbour, the ends stay", () => {
  const l = ["a", "b", "c"]
  assert.deepEqual(plain(F.apply(l, "up", "b").list), ["b", "a", "c"])
  assert.deepEqual(plain(F.apply(l, "down", "b").list), ["a", "c", "b"])
  assert.equal(F.apply(l, "up", "a").changed, false)
  assert.equal(F.apply(l, "down", "c").changed, false)
  assert.equal(F.apply(l, "up", "zz").changed, false)
  const items = [{ key: "a" }, { key: "c" }, { key: "x" }]
  assert.deepEqual(plain(F.present(["x", "gone", "a"], items).map(i => i.key)), ["x", "a"])
})

test("favorites: a ghost (an app that was uninstalled) between two does not make Move do nothing (45d2)", () => {
  const saved = ["a", "gone", "b", "gone2"]
  const visible = ["a", "b"]
  const shown = list => plain(list).filter(k => visible.includes(k))
  // before: a swap with the ghost left the visible order alone
  const down = F.apply(saved, "down", "a", visible)
  assert.equal(down.changed, true)
  assert.deepEqual(shown(down.list), ["b", "a"])
  const up = F.apply(saved, "up", "b", visible)
  assert.deepEqual(shown(up.list), ["b", "a"])
  // the ends of the visible ones stay, even with a ghost beyond them
  assert.equal(F.apply(saved, "down", "b", visible).changed, false)
  assert.equal(F.apply(["gone", "a", "b"], "up", "a", ["a", "b"]).changed, false)
  // the ghosts are kept (the app may come back)
  assert.deepEqual(plain(down.list).filter(k => k.startsWith("gone")).sort(), ["gone", "gone2"])
})
