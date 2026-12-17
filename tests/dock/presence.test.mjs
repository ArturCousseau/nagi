// shell/dock/js/presence.js: dock items coming in and going out (ghosts, phases).
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const P = load("dock/js/presence.js")
const e = (...ids) => ids.map(id => ({ id: id, name: id.toUpperCase() }))
const view = r => r.shown.map(s => (s.leaving ? "-" : s.presenceAt ? "+" : "") + s.id)

// a state past its settle time, with `ids` at rest
function settled(ids, now) {
  let r = P.update(null, e(...ids), 0, 160, 1000)
  r = P.update(r.state, e(...ids), now, 160, 1000)
  return r
}

test("the first fill and the settle time animate nothing", () => {
  let r = P.update(null, e("a", "b"), 0, 160, 1000)
  assert.deepEqual(view(r), ["a", "b"])
  assert.equal(r.next, 0)
  r = P.update(r.state, e("a", "b", "c"), 500, 160, 1000)
  assert.deepEqual(view(r), ["a", "b", "c"])
  r = P.update(r.state, e("a", "c"), 900, 160, 1000)
  assert.deepEqual(view(r), ["a", "c"])
})

test("a new entry enters; it is at rest after the animation's length", () => {
  let r = settled(["a", "b"], 2000)
  r = P.update(r.state, e("a", "x", "b"), 3000, 160, 1000)
  assert.deepEqual(view(r), ["a", "+x", "b"])
  assert.equal(r.shown[1].presenceAt, 3000)
  assert.equal(r.next, 160)
  // a change of something else meanwhile keeps its time
  r = P.update(r.state, e("a", "x", "b"), 3100, 160, 1000)
  assert.equal(r.shown[1].presenceAt, 3000)
  assert.equal(r.next, 60)
  r = P.update(r.state, e("a", "x", "b"), 3160, 160, 1000)
  assert.deepEqual(view(r), ["a", "x", "b"])
  assert.equal(r.next, 0)
})

test("an entry that goes stays as a ghost at its place until its exit ends", () => {
  let r = settled(["a", "b", "c"], 2000)
  r = P.update(r.state, e("a", "c"), 3000, 160, 1000)
  assert.deepEqual(view(r), ["a", "-b", "c"])
  assert.equal(r.shown[1].name, "B")
  assert.equal(r.next, 160)
  r = P.update(r.state, e("c"), 3050, 160, 1000)
  assert.deepEqual(view(r), ["-a", "-b", "c"])
  r = P.update(r.state, e("c"), 3170, 160, 1000)
  assert.deepEqual(view(r), ["-a", "c"])
  r = P.update(r.state, e("c"), 3210, 160, 1000)
  assert.deepEqual(view(r), ["c"])
})

test("the last entry going leaves its ghost; one coming back drops the ghost", () => {
  let r = settled(["a"], 2000)
  r = P.update(r.state, [], 3000, 160, 1000)
  assert.deepEqual(view(r), ["-a"])
  r = P.update(r.state, e("a"), 3050, 160, 1000)
  assert.deepEqual(view(r), ["+a"])
})

test("no animation length: nothing enters or leaves", () => {
  let r = settled(["a", "b"], 2000)
  r = P.update(r.state, e("a", "x"), 3000, 0, 1000)
  assert.deepEqual(view(r), ["a", "x"])
  assert.equal(r.next, 0)
})

test("phase: where a delegate made now starts, and how long it runs", () => {
  assert.deepEqual(plain(P.phase({ id: "a", presenceAt: 0 }, 5000, 160)), { from: 1, to: 1, ms: 0 })
  assert.deepEqual(plain(P.phase({ id: "a", presenceAt: 1000 }, 1000, 160)), { from: 0, to: 1, ms: 160 })
  assert.deepEqual(plain(P.phase({ id: "a", presenceAt: 1000 }, 1080, 160)), { from: 0.5, to: 1, ms: 80 })
  assert.deepEqual(plain(P.phase({ id: "a", leaving: true, presenceAt: 1000 }, 1040, 160)), { from: 0.75, to: 0, ms: 120 })
  assert.deepEqual(plain(P.phase({ id: "a", leaving: true, presenceAt: 1000 }, 2000, 160)), { from: 0, to: 0, ms: 0 })
  assert.deepEqual(plain(P.phase({ id: "a", presenceAt: 1000 }, 1000, 0)), { from: 1, to: 1, ms: 0 })
})
