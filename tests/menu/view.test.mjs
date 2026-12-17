// shell/menu/js/view.js
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { tree, plain, load, maker } from "./fixture.mjs"

const V = load("menu/js/view.js")
const S = load("menu/js/search.js")
const shape = rows => plain(rows.map(r => r.type === "section" ? "# " + r.label : r.item.title))

test("the root: categories alone without favorites", () => {
  const { byId } = tree()
  const rows = V.browse(byId, "", [], maker())
  assert.deepEqual(shape(rows).slice(0, 3), ["# Categories", "Apps", "Capture"])
  assert.equal(V.items(rows).length, 9)
})

test("the root: favorites first, with their origin; unknown ones skipped", () => {
  const { byId } = tree()
  const rows = V.browse(byId, "", ["capture.region", "gone", "app:foot", "constructor"], maker())
  assert.deepEqual(shape(rows).slice(0, 4), ["# Favorites", "Capture region", "Foot", "# Categories"])
  assert.equal(rows[1].subtitle, "Capture")
  assert.equal(rows[2].subtitle, "Apps")
})

test("a submenu: section labels where the section changes", () => {
  const { byId } = tree()
  const rows = V.browse(byId, "capture", [], maker())
  assert.deepEqual(shape(rows), ["# Screenshot", "Capture region", "Capture window", "Capture screen",
    "# Recording", "Record region", "Record screen", "Record with audio", "Stop recording",
    "Open recordings folder", "Open captures folder"])
  assert.equal(shape(V.browse(byId, "style", [], maker()))[0], "Theme")
})

test("results: Commands then Apps, empty groups left out", () => {
  const { byId } = tree()
  assert.deepEqual(shape(V.results(S.search(byId, "", "foot"), [], maker())), ["# Apps", "Foot"])
  assert.deepEqual(shape(V.results(S.search(byId, "", "zzzz"), [], maker())), [])
})

test("rows and selection", () => {
  const { byId } = tree()
  const rows = V.browse(byId, "capture", [], maker())
  assert.deepEqual(plain(V.items(rows).map(r => r.at)), [0, 1, 2, 3, 4, 5, 6, 7, 8])
  assert.deepEqual(plain(V.items(V.browse(byId, "", ["capture"], maker())).map(r => r.at).slice(0, 3)), [0, 1, 2])
  assert.equal(V.rowOfItem(rows, 0), 1)
  assert.equal(V.rowOfItem(rows, 3), 5)
  assert.equal(V.rowOfItem(rows, 99), -1)
  const before = V.items(V.browse(byId, "", [], maker()))
  const after = V.items(V.browse(byId, "", ["capture"], maker()))
  const i = V.keepSelection(after, before[1].item.id, before[1].group, 1)
  assert.equal(after[i].item.id, "capture")
  assert.equal(after[i].group, "Categories")
  assert.equal(V.keepSelection(before, "gone", "", 99), before.length - 1)
})

test("extension sections follow Commands and Apps; empty ones left out", () => {
  const { byId } = tree()
  const entry = (title, section) => ({ item: { id: title, title, section: section || "", actions: [] } })
  const rows = V.results(S.search(byId, "", "foot"), [{ label: "Downloads", entries: [entry("footer.pdf")] },
                                                      { label: "Empty", entries: [] }], maker())
  assert.deepEqual(shape(rows), ["# Apps", "Foot", "# Downloads", "footer.pdf"])
  assert.deepEqual(shape(V.listed([entry("a", "One"), entry("b", "One"), entry("c", "Two")])),
    ["# One", "a", "b", "# Two", "c"])
})

test("the action panel: the item's actions, filtered, with their places", () => {
  const { byId } = tree()
  const item = maker()(byId["capture.region"])
  assert.deepEqual(plain(V.panel(item, "").map(a => a.title)), ["Run Command", "Copy Command", "Add to Favorites"])
  assert.deepEqual(plain(V.panel(item, "fav add").map(a => a.index)), [2])
  assert.equal(V.primaryLabel(item), "Run Command")
  assert.equal(V.primaryLabel(maker()(byId.capture)), "Open")
  assert.equal(V.primaryLabel(null), "")
})
