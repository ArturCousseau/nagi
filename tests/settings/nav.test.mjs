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

const G = plain(P.GROUPS)

test("sidebar: the groups and their pages, in order", () => {
  assert.deepEqual(plain(N.sidebar(shipped(), G)).map(g => [g.title, g.pages.map(p => p.id)]), [
    ["System", ["general", "appearance", "shortcuts", "input", "displays", "network", "bluetooth", "sound", "power", "datetime",
      "default-apps", "notifications"]],
    ["Shell", ["bar", "workspaces", "dock", "capture"]],
    ["", ["advanced", "about"]]])
  assert.deepEqual(plain(N.sidebar([{ id: "a", group: "shell" }], G)).map(g => g.id), ["shell"])
  assert.deepEqual(plain(N.topLevel(shipped()).map(p => p.id)), plain(N.sidebar(shipped(), G)).flatMap(g => g.pages.map(p => p.id)))
})

test("sub-pages: path and root", () => {
  const pages = P.build([{ id: "top", title: "Top" }], [{ id: "sub", title: "Sub", parent: "top" }], () => {})
  assert.deepEqual(plain(N.pathOf(pages, "sub").map(p => p.title)), ["Top", "Sub"])
  assert.equal(N.rootOf(pages, "sub"), "top")
  assert.equal(N.rootOf(shipped(), "bar"), "bar")
  assert.deepEqual(plain(N.pathOf(pages, "nope")), [])
  const loop = [{ id: "a", title: "A", parent: "b" }, { id: "b", title: "B", parent: "a" }]
  assert.equal(N.pathOf(loop, "a").length, 2)
})

test("row commands", () => {
  const pages = shipped()
  const dock = pages.find(p => p.id === "dock")
  const row = id => P.rowsOf(dock).find(r => r.id === id)
  assert.equal(N.rowCommand(dock, row("magnify"), "on"), "nagi settings set dock.magnify on")
  const monitor = N.withOptions(row("monitor"), { value: "", options: [{ value: "", label: "Automatic" }] })
  assert.equal(N.rowCommand(dock, monitor, ""), "nagi settings set dock.monitor ''")
  // no value yet: the line that reads it, never an empty word
  assert.equal(N.rowCommand(dock, row("magnify"), undefined), "nagi settings get dock.magnify")
  assert.equal(N.rowCommand(dock, row("monitor"), ""), "nagi settings get dock.monitor")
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
  const find = (q, n) => plain(N.search(pages, q, n, G))
  const r = find("magnif")
  assert.deepEqual(r.map(x => x.page + "." + x.row), ["dock.magnify", "dock.magnify-scale"])
  assert.equal(r[0].path, "Shell › Dock")
  assert.deepEqual(find("dock size").map(x => x.row), ["magnify-scale"])
  assert.equal(find("  ").length, 0)
  assert.equal(find("bluetooth")[0].row, null)
  assert.equal(find("e", 3).length, 3)
  const w = find("wallpaper")[0]
  assert.deepEqual([w.page, w.path, w.section, w.row], ["appearance", "System › Appearance", "Wallpaper", "wallpaper"])
  assert.equal(find("about")[0].path, "About")
  // the group is only shown: its name alone doesn't find all its pages
  assert.ok(!find("system").some(x => x.page === "sound"))
})

test("search: the names pages had before still find them", () => {
  const pages = shipped()
  const first = q => plain(N.search(pages, q, 50, G))
  assert.deepEqual(first("language").filter(x => x.row === null).map(x => x.page), ["general", "datetime"])
  assert.equal(first("region")[0].page, "datetime")
  assert.equal(first("language & region")[0].page, "datetime")
  assert.equal(first("input")[0].page, "input")
  assert.equal(first("bar")[0].page, "bar")
})

test("key caps of a keys row", () => {
  assert.deepEqual(plain(N.capsOf('[["HYPR","Space"],["Super","I"]]')), [["HYPR", "Space"], ["Super", "I"]])
  for (const none of ["[]", null, "", "nope", "{}"]) assert.deepEqual(plain(N.capsOf(none)), [], String(none))
})

test("the window's side at opening", () => {
  const m = { width: 1920, height: 1080, scale: 1.5, transform: 0, reserved: [0, 36, 0, 0] }
  assert.deepEqual(plain(N.freeArea(m, 40)), { width: 1280, height: 684 })
  assert.deepEqual(plain(N.freeArea({ ...m, transform: 1, reserved: undefined }, 40)), { width: 720, height: 1240 })
  assert.deepEqual(plain(N.freeArea(undefined, 40)), { width: 0, height: 0 })
  assert.equal(N.fitSide(1040, 1280, 12), 1040)
  assert.equal(N.fitSide(820, 684, 12), 660)
  assert.equal(N.fitSide(820, 0, 12), 820)
})

test("the open window after its monitor changed", () => {
  // 1280×720 at 1.5, 40 px of bar: 853×440 free, from 0,40
  const m = { x: 0, y: 0, width: 1280, height: 720, scale: 1.5, transform: 0, reserved: [0, 40, 0, 0] }
  const c = (at, size, more) => ({ at, size, floating: true, fullscreen: 0, ...more })
  const fit = (win, mon = m) => plain(N.refit(win, mon, 40, 12))
  assert.deepEqual(fit(c([120, 50], [1040, 660])), { x: 12, y: 52, width: 829, height: 416 })
  // inside already, at the edge too: neither size nor place changes
  assert.equal(fit(c([0, 40], [853, 440])), null)
  assert.equal(fit(c([200, 100], [400, 300])), null)
  // it fits but sticks out: only the place; and only on that axis
  assert.deepEqual(fit(c([700, 100], [400, 300])), { x: 441, y: 100, width: 400, height: 300 })
  // a monitor away from 0,0
  assert.deepEqual(fit(c([0, 0], [400, 300]), { ...m, x: -2000, y: 500 }), { x: -1559, y: 552, width: 400, height: 300 })
  // not Nagi's to place
  for (const more of [{ floating: false }, { fullscreen: 2 }]) assert.equal(fit(c([700, 100], [1400, 900], more)), null)
  assert.equal(fit(null), null)
  assert.equal(fit(c([0, 0], [1, 1]), { scale: 0 }), null)
})

test("sidebar keys", () => {
  assert.equal(N.moveIn(["a", "b", "c"], "b", 1), "c")
  assert.equal(N.moveIn(["a", "b", "c"], "c", 1), "c")
  assert.equal(N.moveIn(["a", "b", "c"], "a", -1), "a")
  assert.equal(N.moveIn(["a", "b"], "x", 1), "a")
})

test("a row or section with `when`: hidden, and search lands on the row that shows it", () => {
  const page = { id: "p", sections: [
    { id: "s", rows: [{ id: "camera" }, { id: "size", when: { row: "camera", is: ["on"] } }] },
    { id: "labels", when: { row: "style", is: ["custom"] }, rows: [{ id: "label1" }] }] }
  const v = (camera, style) => ({ camera: { value: camera }, style: { value: style } })
  const size = page.sections[0].rows[1]
  assert.equal(N.shows({}, null), true)
  assert.equal(N.shows(size, null), false)
  assert.equal(N.shows(size, v("off")), false)
  assert.equal(N.shows(size, v("on")), true)
  assert.equal(N.landing(page, "size", v("off", "kanji")), "camera")
  assert.equal(N.landing(page, "size", v("on", "kanji")), "size")
  assert.equal(N.landing(page, "label1", v("on", "kanji")), "style")
  assert.equal(N.landing(page, "label1", v("on", "custom")), "label1")
})

test("hideEmpty: a select with no options isn't there", () => {
  const accent = { id: "accent", type: "select", optionsCommand: "nagi a", hideEmpty: true }
  assert.equal(N.shows(accent, null), false)
  assert.equal(N.shows(accent, { accent: { value: "", options: [] } }), false)
  assert.equal(N.shows(accent, { accent: { value: "red", options: [{ value: "red", label: "Red" }] } }), true)
  assert.equal(N.landing({ id: "p", sections: [{ id: "s", rows: [accent] }] }, "accent", { accent: { options: [] } }), "accent")
})

test("a prompt's line names what is asked", () => {
  assert.equal(N.rowCommand({ id: "p" }, { type: "button", command: "nagi snapshot --terminal {value}", prompt: { placeholder: "Description" } }),
    "nagi snapshot --terminal <description>")
})

test("search finds every row of the shipped pages by its label", () => {
  const pages = shipped()
  for (const p of pages)
    for (const s of p.sections || [])
      for (const r of s.rows || []) {
        if (!r.label || r.search === false) continue
        assert.ok(N.search(pages, r.label, 500, G).some(x => x.page === p.id && x.row === r.id), p.id + "." + r.id)
      }
})

// 58b: the page's column in a large window (1040 − 248 = 792: the page at the opening size)
const box = (page, max = 860) => plain(N.columnBox(page, 792, 640, max, 48))

test("the column: as it was up to the opening size", () => {
  assert.deepEqual(box(512), { x: 48, width: 416 })
  assert.deepEqual(box(792), { x: 48, width: 640 })
})

test("the column: wider and centred in a large window, up to its limit", () => {
  assert.deepEqual(box(1672), { x: 406, width: 860 })
  assert.deepEqual(box(3192), { x: 1166, width: 860 })
  assert.deepEqual(box(3192, 1200), { x: 996, width: 1200 })
  // a theme with a column wider than the limit keeps its own
  assert.deepEqual(plain(N.columnBox(3192, 792, 900, 860, 48)), { x: 1146, width: 900 })
})

test("the column never jumps, at any width on the way", () => {
  for (const max of [860, 1200]) {
    for (let w = 400; w < 3400; w++) {
      const a = box(w, max), b = box(w + 1, max)
      assert.ok(b.x - a.x >= 0 && b.x - a.x <= 1, `x at ${w}`)
      assert.ok(b.width - a.width >= 0 && b.width - a.width <= 1, `width at ${w}`)
      assert.ok(b.x + b.width <= w + 1 - 48, `right at ${w}`)
    }
  }
})

test("a grid: the column, or whole tiles in the wider box", () => {
  assert.equal(N.gridWidth(4, 200, 20, 640, 640), 640)
  assert.equal(N.gridWidth(4, 200, 20, 860, 1200), 860)   // the four themes fill the column exactly
  assert.equal(N.gridWidth(9, 200, 20, 860, 1200), 1080)
  assert.equal(N.gridWidth(18, 151, 12, 860, 1200), 1129)
  assert.equal(N.gridWidth(3, 151, 12, 860, 1200), 860)   // few: where the rows are
  assert.equal(N.gridWidth(0, 151, 12, 416, 416), 416)
})
