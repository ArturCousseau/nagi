// shell/js/merge.js: the deep merge Settings and DockConfig share.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const J = load("js/merge.js")

test("objects merge at any depth; arrays and values replace", () => {
  const base = { osd: { capsLock: false, x: 1 }, idle: { ac: { dim: 240, lock: 300 } }, pinned: ["a", "b"] }
  const user = { osd: { capsLock: true }, idle: { ac: { dim: 60 } }, pinned: ["c"] }
  assert.deepEqual(plain(J.deepMerge(base, user)),
    { osd: { capsLock: true, x: 1 }, idle: { ac: { dim: 60, lock: 300 } }, pinned: ["c"] })
  assert.deepEqual(plain(J.deepMerge({ a: 1 }, {})), { a: 1 })
})

test("parseObject: empty → {}, invalid → {} and the error, non-objects → {}", () => {
  let err = ""
  assert.deepEqual(plain(J.parseObject("", m => err = m)), {})
  assert.deepEqual(plain(J.parseObject("{oops", m => err = m)), {})
  assert.notEqual(err, "")
  assert.deepEqual(plain(J.parseObject("[1]")), {})
  assert.deepEqual(plain(J.parseObject('{"a":1}')), { a: 1 })
})
