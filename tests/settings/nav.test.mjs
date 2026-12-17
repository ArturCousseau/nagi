// shell/settings/js/nav.js, on the shipped pages
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { load, plain } from "../dock/load.mjs"

const P = load("settings/js/pages.js")
const N = load("settings/js/nav.js")

const dir = new URL("../../default/nagi/settings-pages/", import.meta.url)
const shipped = () => P.build(readdirSync(dir).map(n => JSON.parse(readFileSync(new URL(n, dir), "utf8"))), [], () => {})

test("sidebar: the 12 categories in order", () => {
  assert.deepEqual(plain(N.topLevel(shipped()).map(p => p.id)), [
    "network", "bluetooth", "sound", "displays", "appearance", "notifications", "capture", "input",
    "power", "language", "default-apps", "about"])
})

test("sub-pages: path and root", () => {
  const pages = shipped()
  assert.deepEqual(plain(N.pathOf(pages, "dock").map(p => p.title)), ["Appearance", "Dock"])
  assert.equal(N.rootOf(pages, "bar"), "appearance")
  assert.equal(N.rootOf(pages, "about"), "about")
  assert.deepEqual(plain(N.pathOf(pages, "nope")), [])
  const loop = [{ id: "a", title: "A", parent: "b" }, { id: "b", title: "B", parent: "a" }]
  assert.equal(N.pathOf(loop, "a").length, 2)
})

test("row commands", () => {
  const pages = shipped()
  const dock = pages.find(p => p.id === "dock")
  const row = id => P.rowsOf(dock).find(r => r.id === id)
  assert.equal(N.rowCommand(dock, row("magnify"), "on"), "nagi settings set dock.magnify on")
  assert.equal(N.rowCommand(dock, row("monitor"), ""), "nagi settings set dock.monitor ''")
  const notif = pages.find(p => p.id === "notifications")
  assert.equal(N.rowCommand(notif, P.rowsOf(notif)[0], "off"), "nagi settings set notifications.dnd off")
  assert.equal(N.rowCommand(notif, P.rowsOf(notif).find(r => r.id === "clear")), "nagi notify clear")
  assert.equal(N.pageCommand(dock), "nagi settings open dock")
  assert.equal(N.pageCommand(pages.find(p => p.id === "bar")), "nagi applet list")
})

test("select style", () => {
  const dock = shipped().find(p => p.id === "dock")
  const row = id => P.rowsOf(dock).find(r => r.id === id)
  assert.equal(N.selectStyle(row("autohide")), "menu")
  assert.equal(N.selectStyle(row("minimize-animation")), "segments")
  assert.equal(N.cycleOption(row("autohide"), "always", 1), "off")
  assert.equal(N.cycleOption(row("autohide"), "off", -1), "always")
  assert.equal(N.cycleOption(row("autohide"), "?", 1), "off")
})

test("slider steps", () => {
  const row = { type: "slider", min: 1, max: 3, step: 0.05 }
  assert.equal(N.snap(row, 1.234), "1.25")
  assert.equal(N.snap(row, 9), "3")
  assert.equal(N.snap(row, -1), "1")
  assert.equal(N.stepSlider(row, "1.5", 1), "1.55")
  assert.equal(N.stepSlider(row, "", 1), "1.05")
  assert.equal(N.stepSlider(row, "3", 1), "3")
  assert.equal(N.sliderFraction(row, "2"), 0.5)
  assert.equal(N.sliderFraction(row, ""), 0)
})

test("search", () => {
  const pages = shipped()
  const r = plain(N.search(pages, "magnif"))
  assert.deepEqual(r.map(x => x.page + "." + x.row), ["appearance.dock", "dock.magnify", "dock.magnify-scale"])
  assert.equal(r[1].path, "Appearance › Dock")
  assert.deepEqual(plain(N.search(pages, "dock size").map(x => x.row)), ["magnify-scale"])
  assert.equal(N.search(pages, "  ").length, 0)
  assert.equal(plain(N.search(pages, "bluetooth"))[0].row, null)
  assert.equal(N.search(pages, "e", 3).length, 3)
})

test("sidebar keys", () => {
  assert.equal(N.moveIn(["a", "b", "c"], "b", 1), "c")
  assert.equal(N.moveIn(["a", "b", "c"], "c", 1), "c")
  assert.equal(N.moveIn(["a", "b", "c"], "a", -1), "a")
  assert.equal(N.moveIn(["a", "b"], "x", 1), "a")
})
