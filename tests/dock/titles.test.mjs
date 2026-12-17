import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const T = load("dock/js/titles.js")
const s = (...w) => plain(T.suffixes(w.map(([title, workspace]) => ({ title, workspace }))))

test("titles nobody else has get nothing", () => {
  assert.deepEqual(s(["a", "一"], ["b", "一"]), ["", ""])
})

test("alike: the workspace; still alike: an index from the second on", () => {
  assert.deepEqual(s(["a", "一"], ["a", "二"], ["b", "一"]), [" · 一", " · 二", ""])
  assert.deepEqual(s(["a", "一"], ["a", "一"], ["a", "一"], ["a", "二"]), [" · 一", " · 一 · 2", " · 一 · 3", " · 二"])
  assert.deepEqual(s(["a", ""], ["a", ""]), ["", " · 2"])
})
