// shell/menu/js/nav.js
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { plain, load } from "./fixture.mjs"

const N = load("menu/js/nav.js")

test("push keeps the level behind; back returns to its search and selection", () => {
  let s = N.start([])
  s = N.select(N.setQuery(s, "cap"), 2)
  s = N.push(s, "capture")
  assert.equal(N.top(s).query, "")
  assert.equal(N.depth(s), 1)
  s = N.back(s)
  assert.deepEqual(plain(N.top(s)), { id: "", query: "cap", selected: 2 })
  assert.equal(N.back(N.start([])).stack.length, 1)
})

test("opening at a path stacks its ancestors", () => {
  const s = N.start(["configure", "configure.display"])
  assert.equal(N.depth(s), 2)
  assert.equal(N.top(N.back(s)).id, "configure")
})

test("a new search selects the first result", () => {
  const s = N.setQuery(N.select(N.start([]), 4), "a")
  assert.equal(N.top(s).selected, 0)
})

test("Esc: clear, then up, then close", () => {
  let s = N.setQuery(N.start(["capture"]), "x")
  let r = N.escape(s)
  assert.equal(r.close, false)
  assert.equal(N.top(r.state).query, "")
  r = N.escape(r.state)
  assert.equal(N.depth(r.state), 0)
  assert.equal(N.escape(r.state).close, true)
})

test("step goes round the ends", () => {
  assert.equal(N.step(0, -1, 5), 4)
  assert.equal(N.step(4, 1, 5), 0)
  assert.equal(N.step(0, 1, 0), 0)
})

test("prune drops levels that left the tree", () => {
  const s = N.start(["a", "a.b"])
  assert.equal(N.depth(N.prune(s, id => id !== "a")), 0)
  assert.equal(N.depth(N.prune(s, () => true)), 2)
})
