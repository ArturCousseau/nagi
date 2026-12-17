// shell/dock/js/marks.js: one mark per tile, the canvas's three states .
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load } from "./load.mjs"

const K = load("dock/js/marks.js")
const ws = (n, focused) => Array.from({ length: n }, (_, i) => ({ address: "0x" + i, focused: focused === i }))

test("markFor: none, one, two for 0, 1, 2+ windows", () => {
  assert.equal(K.markFor({ windows: [] }), "none")
  assert.equal(K.markFor({ windows: ws(1) }), "one")
  assert.equal(K.markFor({ windows: ws(2) }), "two")
  assert.equal(K.markFor({ windows: ws(9) }), "two")
})

test("markFor: the focused app shows the line, whatever its window count", () => {
  assert.equal(K.markFor({ windows: ws(1, 0) }), "focus")
  assert.equal(K.markFor({ windows: ws(3, 2) }), "focus")
})

test("markFor survives missing or odd input", () => {
  assert.equal(K.markFor(null), "none")
  assert.equal(K.markFor({}), "none")
  assert.equal(K.markFor({ windows: { length: 2, 0: {}, 1: {} } }), "two")
})

test("dashCount", () => {
  assert.equal(K.dashCount("two"), 2)
  assert.equal(K.dashCount("one"), 1)
  assert.equal(K.dashCount("focus"), 0)
  assert.equal(K.dashCount("none"), 0)
})

test("markFor: minimized windows count as open, never as focus", () => {
  assert.equal(K.markFor({ windows: [{ address: "0x1", minimized: true }] }), "one")
  assert.equal(K.markFor({ windows: [{ address: "0x1", minimized: true, focused: true }, { address: "0x2", minimized: true }] }), "two")
  assert.equal(K.markFor({ windows: [{ address: "0x1", minimized: true }, { address: "0x2", focused: true }] }), "focus")
})
