// shell/components/thumbnails/js/gate.js: when a window capture may start (Hyprland 0.56
// aborts when one starts on an output that is gone or off), and the capture size.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const G = load("components/thumbnails/js/gate.js")
const mon = (name, extra) => Object.assign({ name, disabled: false, dpmsStatus: true }, extra)

test("check: the window's monitor present, enabled and on", () => {
  assert.deepEqual(plain(G.check([mon("eDP-1")], "eDP-1")), { ok: true, reason: "" })
})

test("check: refused when the monitor is gone, disabled or off", () => {
  assert.equal(G.check([mon("eDP-1")], "DP-1").reason, "monitor DP-1 is gone")
  assert.equal(G.check([mon("eDP-1", { disabled: true })], "eDP-1").reason, "monitor eDP-1 is disabled")
  assert.equal(G.check([mon("eDP-1", { dpmsStatus: false })], "eDP-1").reason, "monitor eDP-1 is off (DPMS)")
  assert.equal(G.check([], "eDP-1").ok, false)
  assert.equal(G.check(null, "eDP-1").reason, "no monitor list")
})

test("check: another monitor off doesn't matter when the window's is known", () => {
  assert.equal(G.check([mon("eDP-1"), mon("DP-1", { dpmsStatus: false })], "eDP-1").ok, true)
})

test("check: unknown monitor → every enabled one must be on", () => {
  assert.equal(G.check([mon("eDP-1"), mon("DP-1")], "").ok, true)
  assert.equal(G.check([mon("eDP-1"), mon("DP-1", { dpmsStatus: false })], "").ok, false)
  // a disabled monitor's DPMS state is ignored
  assert.equal(G.check([mon("eDP-1"), mon("DP-1", { disabled: true, dpmsStatus: false })], null).ok, true)
  assert.equal(G.check([mon("eDP-1", { disabled: true })], "").reason, "no enabled monitor")
})

test("parseMonitors", () => {
  assert.deepEqual(plain(G.parseMonitors('[{"name":"eDP-1"}]')), [{ name: "eDP-1" }])
  assert.equal(G.parseMonitors("{}"), null)
  assert.equal(G.parseMonitors("nope"), null)
  assert.equal(G.parseMonitors(""), null)
})

test("fitSize: keeps the aspect, never scales up", () => {
  assert.deepEqual(plain(G.fitSize(1262, 576, 444, 249)), { width: 444, height: 203 })
  assert.deepEqual(plain(G.fitSize(600, 1000, 444, 249)), { width: 149, height: 249 })
  assert.deepEqual(plain(G.fitSize(100, 50, 444, 249)), { width: 100, height: 50 })
  assert.deepEqual(plain(G.fitSize(0, 50, 444, 249)), { width: 0, height: 0 })
  assert.deepEqual(plain(G.fitSize(5000, 1, 100, 100)), { width: 100, height: 1 })
})

test("canStartLive", () => {
  assert.equal(G.canStartLive(0, 4), true)
  assert.equal(G.canStartLive(3, 4), true)
  assert.equal(G.canStartLive(4, 4), false)
  assert.equal(G.canStartLive(0, 0), false)
})

test("coverSize: covers the box, keeps the aspect, never scales up", () => {
  // a tall window (306×576 logical at 1.5) for the preview box (260×130 at 1.5)
  assert.deepEqual(plain(G.coverSize(459, 864, 390, 195)), { width: 390, height: 734 })
  // a wide one: the height decides
  assert.deepEqual(plain(G.coverSize(1893, 864, 390, 195)), { width: 427, height: 195 })
  // smaller than the box: as it is
  assert.deepEqual(plain(G.coverSize(200, 100, 390, 195)), { width: 200, height: 100 })
  assert.deepEqual(plain(G.coverSize(0, 100, 390, 195)), { width: 0, height: 0 })
})

test("liveAround: the selected one live, then its nearest neighbours", () => {
  assert.deepEqual(plain(G.liveAround(9, 4, 4)), [4, 5, 3, 6])
  assert.deepEqual(plain(G.liveAround(9, 0, 4)), [0, 1, 2, 3])
  assert.deepEqual(plain(G.liveAround(9, 8, 3)), [8, 7, 6])
  assert.deepEqual(plain(G.liveAround(3, 1, 10)), [1, 2, 0])
  assert.deepEqual(plain(G.liveAround(3, -1, 1)), [0])
  assert.deepEqual(plain(G.liveAround(3, 1, 0)), [])
  assert.deepEqual(plain(G.liveAround(0, 0, 4)), [])
})
