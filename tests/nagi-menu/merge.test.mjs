// shell/launcher/extensions/nagi/js/merge.js: the user's menu.json over the default tree, by id.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { plain, load, items, tree } from "./fixture.mjs"

const M = load("launcher/extensions/nagi/js/merge.js")
const base = () => [
  { id: "a", label: "A", children: [{ id: "a.x", label: "X", command: "nagi x" }, { id: "a.y", label: "Y", command: "nagi y" }] },
  { id: "b", label: "B", command: "nagi b" },
  { id: "c", label: "C", command: "nagi c" }
]
const merge = (user, w = []) => plain(M.mergeTree(base(), user, m => w.push(m)))
const ids = list => list.map(n => n.children ? [n.id, ids(n.children)] : n.id)

test("no user items: the default, and the default untouched by a merge", () => {
  assert.deepEqual(merge(undefined), base())
  const b = base()
  M.mergeTree(b, [{ id: "b", hidden: true }])
  assert.equal(b.length, 3)
})

test("fields override by id, wherever the node is; other nodes stay", () => {
  const r = merge([{ id: "a.y", label: "Why", icon: "info" }])
  assert.deepEqual(r[0].children[1], { id: "a.y", label: "Why", command: "nagi y", icon: "info" })
  assert.equal(r[0].children[0].label, "X")
  const nested = merge([{ id: "a", children: [{ id: "a.x", label: "Ex" }] }])
  assert.equal(nested[0].children.length, 2)
  assert.equal(nested[0].children[0].label, "Ex")
})

test("new nodes go to the end of the level they are written in", () => {
  const r = merge([{ id: "d", label: "D", command: "nagi d" }, { id: "a", children: [{ id: "a.z", label: "Z", command: "nagi z" }] }])
  assert.deepEqual(ids(r), [["a", ["a.x", "a.y", "a.z"]], "b", "c", "d"])
})

test("hidden takes a node out; after moves it, across levels too", () => {
  assert.deepEqual(ids(merge([{ id: "b", hidden: true }, { id: "a.x", hidden: true }])), [["a", ["a.y"]], "c"])
  assert.deepEqual(ids(merge([{ id: "c", after: "a" }])), [["a", ["a.x", "a.y"]], "c", "b"])
  assert.deepEqual(ids(merge([{ id: "c", after: "" }])), ["c", ["a", ["a.x", "a.y"]], "b"])
  assert.deepEqual(ids(merge([{ id: "b", after: "a.x" }])), [["a", ["a.x", "b", "a.y"]], "c"])
  assert.deepEqual(ids(merge([{ id: "d", label: "D", command: "nagi d", after: "b" }])), [["a", ["a.x", "a.y"]], "b", "d", "c"])
})

test("a node changed into another thing drops what it was", () => {
  const r = merge([{ id: "a", command: "nagi a" }, { id: "b", children: [{ id: "b.x", label: "X", command: "nagi x" }] }])
  assert.equal(r[0].children, undefined)
  assert.equal(r[1].command, undefined)
  assert.equal(r[1].children.length, 1)
})

test("what can't be done warns and leaves the tree", () => {
  const w = []
  const r = merge([{ label: "no id" }, { id: "a", after: "a.x" }, { id: "b", after: "nope" }], w)
  assert.equal(w.length, 3)
  assert.deepEqual(ids(r), [["a", ["a.x", "a.y"]], "b", "c"])
  const w2 = []
  assert.deepEqual(merge({ id: "a" }, w2), base())
  assert.equal(w2.length, 1)
})

test("extensions get a category at the end unless the tree names them; the user can hide one", () => {
  const exts = [{ id: "downloads", title: "Downloads", icon: "folder" }]
  const with_ = M.withExtensions(items(), exts)
  assert.equal(with_[with_.length - 1].source, "downloads")
  assert.equal(M.withExtensions(with_, exts).length, with_.length)
  const hidden = M.mergeTree(with_, [{ id: "downloads", hidden: true }])
  assert.equal(hidden.length, with_.length - 1)
  const { t, warnings } = tree([], with_)
  assert.ok(warnings.some(w => w.includes("no source 'downloads'")))
  assert.equal(t.byId.downloads, undefined)
})

test("the user's file over the shipped tree", () => {
  const r = M.mergeTree(items(), [
    { id: "capture.region", hidden: true }, { id: "system", after: "capture" },
    { id: "toggle.nightlight", label: "Night" }
  ])
  const { byId, t } = tree([], r)
  assert.equal(byId["capture.region"], undefined)
  assert.equal(t.root.children[1].id, "system")
  assert.equal(byId["toggle.nightlight"].label, "Night")
  assert.equal(byId["toggle.nightlight"].command, "nagi toggle nightlight")
})
