// shell/menu/js/search.js
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { tree, plain, load } from "./fixture.mjs"

const S = load("menu/js/search.js")
const labels = hits => plain(hits.map(h => h.node.label))

test("fold keeps one character per character", () => {
  assert.equal(S.fold("Ção ÉX"), "cao ex")
  assert.equal(S.fold("Ção").length, 3)
})

test("root search reaches every level and the apps, with ranges and the origin", () => {
  const { byId } = tree()
  const r = S.search(byId, "", "rec")
  assert.deepEqual(labels(r.commands), ["Record region", "Record screen", "Record with audio", "Stop recording", "Open recordings folder"])
  assert.equal(r.commands[0].subtitle, "Capture")
  assert.deepEqual(plain(r.commands[0].ranges), [[0, 3]])
  assert.deepEqual(labels(r.apps), ["OBS Studio"])
  assert.equal(r.apps[0].subtitle, "Streaming and screen recording")
  assert.deepEqual(plain(r.apps[0].subtitleRanges), [[21, 24]])
})

test("a deeper level's origin is its whole path; categories are found by name", () => {
  const { byId } = tree()
  const up = S.search(byId, "", "brightness up").commands[0]
  assert.equal(up.subtitle, "Configure › Display")
  assert.equal(S.search(byId, "", "capture").commands[0].node.id, "capture")
})

test("inside a submenu: only it and below; no subtitle for its own children", () => {
  const { byId } = tree()
  const r = S.search(byId, "configure", "bright")
  assert.deepEqual(labels(r.commands), ["Brightness up", "Brightness down"])
  assert.equal(r.commands[0].subtitle, "Configure › Display")
  assert.equal(r.apps.length, 0)
  assert.equal(S.search(byId, "capture", "region").commands[0].subtitle, "")
  assert.equal(S.search(byId, "capture", "foot").apps.length, 0)
  assert.deepEqual(labels(S.search(byId, "apps", "term").apps), ["Foot"])
})

test("every word must match; one may be the category, not all of them", () => {
  const { byId } = tree()
  assert.deepEqual(labels(S.search(byId, "", "cap reg").commands), ["Capture region", "Record region"])
  assert.deepEqual(labels(S.search(byId, "", "install theme").commands), ["Theme"])
  assert.equal(S.search(byId, "", "region zzz").commands.length, 0)
  // "toggle" names the category itself, not each of its children
  assert.deepEqual(labels(S.search(byId, "", "toggle").commands), ["Toggle"])
})

test("score: the start of the label, then of a word, then the middle, then keywords", () => {
  const m = (label, extra) => S.matchNode(label, extra || [], "", "re").score
  assert.ok(m("Record") > m("Big record"))
  assert.ok(m("Big record") > m("Scare"))
  assert.ok(m("Scare") > m("Zzz", ["reboot"]))
  assert.ok(S.matchNode("Re", [], "", "re").score > m("Record"))
  assert.equal(S.matchNode("Record", [], "", "  "), null)
})

test("ranges: two words, a word start preferred, overlaps joined", () => {
  assert.deepEqual(plain(S.matchNode("Capture region", [], "", "reg cap").ranges), [[0, 3], [8, 11]])
  assert.deepEqual(plain(S.matchNode("Screen record", [], "", "re").ranges), [[7, 9]])
  assert.deepEqual(plain(S.matchNode("Record", [], "", "rec ecor").ranges), [[0, 5]])
})
