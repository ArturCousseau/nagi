import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const D = load("dock/js/drag.js")
const P = load("dock/js/pins.js")
// three pinned, two open, two folders (the second the trash): 36 wide, 12 apart
const app = (id, section, i) => ({ id, section, center: 18 + 48 * i, width: 36 })
const apps = [app("a", "pinned", 0), app("b", "pinned", 1), app("c", "pinned", 2), app("x", "open", 3), app("y", "open", 4)]
const folders = [{ id: "dl", center: 283, width: 36, trash: false }, { id: "tr", center: 331, width: 36, trash: true }]
const o = (section, id) => ({ section, id, apps, folders, rowWidth: 349, paddingX: 18, gap: 12, out: 24 })
const plan = (section, id, x, y = 20) => plain(D.plan(o(section, id), x, y))

test("a pinned app: reordered, unpinned out of the dock or onto the trash", () => {
  assert.deepEqual(plan("pinned", "a", 18), { action: "none", index: 0, over: "" })
  assert.deepEqual(plan("pinned", "a", 130), { action: "move", index: 2, over: "" })
  assert.deepEqual(plan("pinned", "c", 0), { action: "move", index: 0, over: "" })
  // among the open apps: the end of the pinned ones
  assert.deepEqual(plan("pinned", "a", 220), { action: "move", index: 2, over: "" })
  assert.equal(plan("pinned", "a", 100, -23).action, "move")
  assert.deepEqual(plan("pinned", "a", 100, -25), { action: "unpin", index: -1, over: "out" })
  assert.equal(plan("pinned", "a", 420).action, "unpin")
  assert.deepEqual(plan("pinned", "a", 331), { action: "unpin", index: -1, over: "trash" })
})

test("an open app: pinned among the pinned ones, else nothing", () => {
  assert.equal(plan("open", "x", 162).action, "none")
  assert.deepEqual(plan("open", "x", 130), { action: "pin", index: 3, over: "" })
  assert.deepEqual(plan("open", "y", 40), { action: "pin", index: 1, over: "" })
  assert.equal(plan("open", "y", 40, -40).action, "none")
  const none = { ...o("open", "x"), apps: apps.filter(a => a.section === "open") }
  assert.equal(D.plan(none, 145, 20).action, "pin")
  assert.equal(D.plan(none, 165, 20).action, "none")
})

test("a folder: reordered in its section; out of the dock: nothing", () => {
  assert.deepEqual(plan("folder", "tr", 270), { action: "move", index: 0, over: "" })
  assert.deepEqual(plan("folder", "dl", 345), { action: "move", index: 1, over: "" })
  assert.equal(plan("folder", "dl", 270, -60).action, "none")
})

test("where the gap opens", () => {
  const gap = (section, id, x, y) => plain(D.gap(o(section, id), D.plan(o(section, id), x, y === undefined ? 20 : y)))
  assert.deepEqual(gap("pinned", "a", 18), { before: "b", after: "" })
  assert.deepEqual(gap("pinned", "a", 120), { before: "x", after: "" })
  assert.deepEqual(gap("pinned", "a", 120, -80), { before: "", after: "" })
  assert.deepEqual(gap("open", "x", 40), { before: "b", after: "" })
  assert.deepEqual(gap("open", "x", 162), { before: "y", after: "" })
  assert.deepEqual(gap("folder", "dl", 345), { before: "", after: "tr" })
})

test("a drop's place in the whole pin list, past pins the dock isn't showing", () => {
  const match = (a, b) => a === b
  const pins = ["a", "ghost", "b", "c"]
  const drop = (id, x) => {
    const opts = o("pinned", id)
    const n = D.neighbours(opts, D.plan(opts, x, 20))
    return plain(P.apply(pins, "move", id, P.position(pins, id, match, n.before, n.after), match).pinned)
  }
  assert.deepEqual(drop("c", 0), ["c", "a", "ghost", "b"])
  assert.deepEqual(drop("a", 130), ["ghost", "b", "c", "a"])
  assert.equal(P.position(pins, "x", match, "b", "a"), 3)
})
