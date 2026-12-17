// shell/windows/js/alttab.js: the cycle
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const A = load("windows/js/alttab.js")
const list = [
  { address: "a", appId: "foot", ws: "1" },
  { address: "b", appId: "zed", ws: "1" },
  { address: "c", appId: "foot", ws: "2" }
]
const home = w => w.ws

test("open: starts on the second when the first has focus", () => {
  assert.equal(A.selected(A.open(list, "a")), "b")
  assert.equal(A.selected(A.open(list, "")), "a")
  assert.equal(A.selected(A.open(list, "c")), "a")
  assert.equal(A.selected(A.open([list[0]], "a")), "a")
  assert.equal(A.open([], "a"), null)
  assert.equal(A.selected(A.open(list, "a", {}, true)), "c")
})

test("step: next and prev wrap", () => {
  let s = A.open(list, "a")
  s = A.step(s, 1)
  assert.equal(A.selected(s), "c")
  s = A.step(s, 1)
  assert.equal(A.selected(s), "a")
  s = A.step(s, -1)
  assert.equal(A.selected(s), "c")
  assert.equal(A.step(null, 1), null)
  assert.equal(A.selected(null), "")
})

test("candidates: this workspace, this app, both", () => {
  const ids = f => plain(A.candidates(list, f, home).map(w => w.address))
  assert.deepEqual(ids({}), ["a", "b", "c"])
  assert.deepEqual(ids({ workspace: "1" }), ["a", "b"])
  assert.deepEqual(ids({ app: "foot" }), ["a", "c"])
  assert.deepEqual(ids({ app: "foot", workspace: "2" }), ["c"])
})

test("sync: closed windows drop out, the selection stays or takes the next place", () => {
  const s = A.open(list, "a") // on b
  assert.equal(A.sync(s, ["a", "b", "c"]), s)
  assert.equal(A.selected(A.sync(s, ["b", "c"])), "b")
  assert.equal(A.selected(A.sync(s, ["a", "c"])), "c")
  assert.equal(A.selected(A.sync(A.step(s, 1), ["a", "b"])), "a")
  assert.equal(A.sync(s, []), null)
})

test("select: the pointer", () => {
  const s = A.open(list, "a")
  assert.equal(A.selected(A.select(s, 2)), "c")
  assert.equal(A.select(s, 3), s)
  assert.equal(A.select(s, s.index), s)
  assert.equal(A.select(null, 0), null)
})

const M = { width: 236, height: 150, minWidth: 180, gap: 18 }

test("strip: full size, then shrinking, then scrolling", () => {
  assert.deepEqual(plain(A.strip(3, 1188, M)), { width: 236, height: 150, content: 744, view: 744 })
  assert.deepEqual(plain(A.strip(5, 1188, M)), { width: 223, height: 142, content: 1187, view: 1187 })
  assert.deepEqual(plain(A.strip(9, 1188, M)), { width: 199, height: 126, content: 1935, view: 1188 })
  assert.equal(A.strip(0, 1188, M).view, 0)
})

test("scrollFor: the selected cell shows whole, moving as little as it can", () => {
  const s = A.strip(9, 1188, M)
  assert.equal(A.scrollFor(0, 0, s, 18), 0)
  assert.equal(A.scrollFor(4, 0, s, 18), 0)
  assert.equal(A.scrollFor(5, 0, s, 18), 96)
  assert.equal(A.scrollFor(8, 0, s, 18), s.content - s.view)
  assert.equal(A.scrollFor(4, 700, s, 18), 700)
  assert.equal(A.scrollFor(1, 700, s, 18), 217)
  assert.equal(A.scrollFor(1, 500, A.strip(2, 1188, M), 18), 0)
})

test("release: the echo of a close is ignored, a stray one commits the next open", () => {
  assert.equal(A.releaseIsStray(10000, 0, 500), true)
  assert.equal(A.releaseIsStray(10000, 9900, 500), false)
  assert.equal(A.releaseIsStray(10000, 9000, 500), true)
  assert.equal(A.releasedAlready(10100, 10000, 150), true)
  assert.equal(A.releasedAlready(10200, 10000, 150), false)
  assert.equal(A.releasedAlready(10200, 0, 150), false)
})
