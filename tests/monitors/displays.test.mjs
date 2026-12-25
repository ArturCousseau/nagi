// shell/js/monitors.js, the Displays page part: draft, options, snapping, fit, apply JSON
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const M = load("js/monitors.js")

const mon = (port, x, extra = {}) => ({
  port, key: port.toLowerCase(), make: "", model: "", active: true, mode: "1920x1080@60.00Hz",
  width: 1920, height: 1080, refresh: 60, x, y: 0, scale: 1, transform: 0,
  modes: ["1920x1080@60.00Hz", "1920x1080@120.00Hz", "1280x720@60.00Hz"], scales: [1, 1.25, 1.5, 2], ...extra
})
const draft = (...l) => plain(M.draftOf(l))

test("draftOf: numbered in list order; a monitor that is off takes its first mode", () => {
  const d = draft(mon("eDP-1", 0), mon("HDMI-A-1", 1920, { active: false, width: 0, height: 0, mode: "" }))
  assert.deepEqual(d.map(o => [o.number, o.name, o.enabled]), [[1, "eDP-1", true], [2, "HDMI-A-1", false]])
  assert.equal(d[1].mode, "1920x1080@60.00Hz")
  assert.equal(d[1].width, 1920)
  // no modes listed (a nested Wayland output): its own
  assert.deepEqual(draft(mon("WAYLAND-1", 0, { modes: [] }))[0].modes, ["1920x1080@60.00Hz"])
})

test("displayLabel: internal panels, models, bare ports", () => {
  assert.equal(M.displayLabel({ name: "eDP-1", model: "0xDF87" }), "internal · eDP-1")
  assert.equal(M.displayLabel({ name: "DP-1", model: "VG270" }), "VG270 · DP-1")
  assert.equal(M.displayLabel({ name: "HEADLESS-2", model: "" }), "HEADLESS-2")
})

test("resolution and rate options", () => {
  const modes = ["1280x720@60.00Hz", "2560x1600@120.00Hz", "2560x1600@60.00Hz", "2560x1600@59.95Hz"]
  assert.deepEqual(plain(M.resolutionOptions(modes)).map(o => o.label), ["2560 × 1600", "1280 × 720"])
  assert.deepEqual(plain(M.rateOptions(modes, 2560, 1600)).map(o => o.label), ["120 Hz", "60.00 Hz", "59.95 Hz"])
  assert.equal(M.rateOptions(modes, 2560, 1600)[0].value, "2560x1600@120.00Hz")
})

test("rateOptions, resolutionOptions: a mode in use the monitor doesn't list is offered too, once", () => {
  assert.deepEqual(plain(M.rateOptions(["1920x1080@75.00Hz"], 2560, 1080, "2560x1080@59.98Hz")).map(o => o.label), ["60 Hz"])
  assert.deepEqual(plain(M.rateOptions(["2560x1080@60.00Hz"], 2560, 1080, "2560x1080@59.98Hz")).map(o => o.label), ["60 Hz"])
  assert.deepEqual(plain(M.resolutionOptions(["1920x1080@75.00Hz"], "2560x1080@59.98Hz")).map(o => o.value), ["2560x1080", "1920x1080"])
})

test("scaleOptions: the four that divide the mode, plus the current one", () => {
  assert.deepEqual(plain(M.scaleOptions(1920, 1080, 1.5)).map(o => o.label), ["100%", "125%", "150%", "200%"])
  assert.deepEqual(plain(M.scaleOptions(1920, 1080, 1.6)).map(o => o.label), ["100%", "125%", "150%", "160%", "200%"])
  assert.deepEqual(plain(M.scaleOptions(1366, 768, 1)).map(o => o.label), ["100%", "200%"])
})

test("changeOutput: a smaller mode pulls the neighbour; the scale is kept when it fits", () => {
  const d = draft(mon("A", 0, { scale: 1.5 }), mon("B", 1280))
  const c = plain(M.changeOutput(d, 0, { mode: "1280x720@60.00Hz" }))
  assert.equal(c[0].width, 1280)
  assert.equal(c[0].scale, 1.25)       // 1280/1.5 isn't whole: the nearest that fits
  assert.equal(c[1].x, 1024)           // 1280 logical → 1024 logical
  assert.deepEqual(plain(M.layoutErrors(c)), [])
  const s = plain(M.changeOutput(d, 0, { scale: 1 }))
  assert.equal(s[1].x, 1920)
  assert.equal(d[1].x, 1280)           // the draft itself is left alone
})

test("changeOutput: a monitor turned on goes at the right of the group", () => {
  const d = draft(mon("A", 0), mon("B", 0, { active: false }))
  const c = plain(M.changeOutput(d, 1, { enabled: true }))
  assert.deepEqual([c[1].x, c[1].y], [1920, 0])
  assert.deepEqual(plain(M.layoutErrors(c)), [])
})

test("snapPosition: against the nearest edge, ends snapped, never overlapping", () => {
  const d = draft(mon("A", 0), mon("B", 1920))
  // B dragged under A, a bit off to the right: snaps to A's left end within 40 px
  assert.deepEqual(plain(M.snapPosition(d, 1, 30, 1000, 40)), { x: 0, y: 1080 })
  // beyond the snap distance it stays where dropped along the edge
  assert.deepEqual(plain(M.snapPosition(d, 1, 300, 1100, 40)), { x: 300, y: 1080 })
  // dropped on top of A: the closest free edge
  const p = plain(M.snapPosition(d, 1, 100, 100, 40))
  assert.deepEqual(plain(M.layoutErrors(d.map((o, i) => i === 1 ? { ...o, ...p } : o))), [])
  // to the left, top aligned
  assert.deepEqual(plain(M.snapPosition(d, 1, -1900, 20, 40)), { x: -1920, y: 0 })
})

test("snapPosition: a move that would leave the third monitor apart is not taken", () => {
  const d = draft(mon("A", 0), mon("B", 1920), mon("C", 3840))
  const p = plain(M.snapPosition(d, 1, 0, 1080, 40))
  const test = d.map((o, i) => i === 1 ? { ...o, ...p } : o)
  assert.deepEqual(plain(M.layoutErrors(test)), [])
})

test("snapPosition: alone, as dropped", () => {
  assert.deepEqual(plain(M.snapPosition(draft(mon("A", 0)), 0, 10.4, -3.6, 40)), { x: 10, y: -4 })
})

test("fitView: the group centred in the box", () => {
  const v = plain(M.fitView(draft(mon("A", 0), mon("B", 1920)), 400, 200, 20))
  assert.equal(v.scale, 360 / 3840)
  assert.equal(v.ox, 20)
  assert.ok(Math.abs(v.oy - (200 - 1080 * v.scale) / 2) < 1e-9)
})

test("applyJson and draftChanged", () => {
  const live = draft(mon("A", 0), mon("B", 1920, { active: false }))
  assert.deepEqual(JSON.parse(M.applyJson(live, [])), { outputs: [
    { monitor: "A", mode: "1920x1080@60.00Hz", x: 0, y: 0, scale: 1, transform: 0, enabled: true },
    { monitor: "B", enabled: false }
  ] })
  assert.equal(M.draftChanged(live, live), false)
  assert.equal(M.draftChanged(plain(M.changeOutput(live, 0, { scale: 2 })), live), true)
  // the args parser takes it
  assert.equal(plain(M.parseArgs([M.applyJson(live, live)])).changes.length, 2)
  // the mode only when it changes
  assert.equal(JSON.parse(M.applyJson(live, live)).outputs[0].mode, undefined)
  const faster = plain(M.changeOutput(live, 0, { mode: "1920x1080@120.00Hz" }))
  assert.equal(JSON.parse(M.applyJson(faster, live)).outputs[0].mode, "1920x1080@120.00Hz")
})
