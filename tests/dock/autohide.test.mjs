// shell/dock/js/autohide.js: when the dock shows or hides, and whether a window touches it.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const A = load("dock/js/autohide.js")
const d = s => plain(A.decide(Object.assign({ mode: "smart", shown: false, hovered: false, edge: false, held: false, overlap: false }, s)))

test("normalizeMode: the three modes, smart by default, a warning for anything else", () => {
  for (const m of ["off", "always", "smart"]) assert.deepEqual(plain(A.normalizeMode(m)), { mode: m, error: "" })
  assert.deepEqual(plain(A.normalizeMode(undefined)), { mode: "smart", error: "" })
  assert.equal(A.normalizeMode(true).mode, "smart")
  assert.notEqual(A.normalizeMode("auto").error, "")
})

test("decide: off always shows, at once", () => {
  assert.deepEqual(d({ mode: "off", overlap: true }), { show: true, delay: "now" })
  assert.deepEqual(d({ mode: "off", shown: true }), { show: true, delay: "now" })
})

test("decide: a menu, popover, tooltip or preview open holds it shown", () => {
  assert.deepEqual(d({ mode: "always", shown: true, held: true }), { show: true, delay: "now" })
  assert.deepEqual(d({ mode: "smart", shown: true, held: true, overlap: true }), { show: true, delay: "now" })
})

test("decide: the edge reveals after the delay; on the card it stays", () => {
  assert.deepEqual(d({ mode: "always", edge: true }), { show: true, delay: "reveal" })
  assert.deepEqual(d({ mode: "smart", overlap: true, edge: true }), { show: true, delay: "reveal" })
  assert.deepEqual(d({ mode: "always", shown: true, hovered: true }), { show: true, delay: "now" })
})

test("decide: always hides after the delay once the pointer leaves", () => {
  assert.deepEqual(d({ mode: "always", shown: true }), { show: false, delay: "hide" })
  assert.deepEqual(d({ mode: "always", shown: false }), { show: false, delay: "now" })
})

test("decide: smart shows while no window touches it, hides when one does", () => {
  assert.deepEqual(d({ mode: "smart", shown: false, overlap: false }), { show: true, delay: "now" })
  assert.deepEqual(d({ mode: "smart", shown: true, overlap: true }), { show: false, delay: "hide" })
  assert.deepEqual(d({ mode: "smart", shown: false, overlap: true }), { show: false, delay: "now" })
})

test("exclusiveZone and bottomInset: off reserves, the others float", () => {
  assert.equal(A.exclusiveZone("off", 64), 64)
  assert.equal(A.exclusiveZone("smart", 64), 0)
  assert.equal(A.exclusiveZone("always", 64), 0)
  assert.equal(A.bottomInset("off", true, 64), 0)
  assert.equal(A.bottomInset("smart", true, 64), 64)
  assert.equal(A.bottomInset("always", false, 64), 0)
})

const mon = { id: 0, name: "eDP-1", x: 0, y: 0, activeWorkspace: { id: 1 }, specialWorkspace: { id: 0 } }
const dock = { x: 461, y: 656, width: 358, height: 64 }   // centred on a 1280x720 screen
const win = (ws, at, size, extra) => Object.assign({ mapped: true, hidden: false, pinned: false, monitor: 0, workspace: { id: ws }, at, size }, extra)

test("overlaps: a tiled window down to the bottom edge touches it", () => {
  const snap = { monitors: [mon], clients: [win(1, [10, 46], [1260, 664])] }
  assert.equal(A.overlaps(snap, "eDP-1", dock), true)
})

test("overlaps: windows above it, on other workspaces, hidden or minimized don't", () => {
  const snap = {
    monitors: [mon],
    clients: [
      win(1, [10, 46], [1260, 500]),                  // stops above
      win(2, [10, 46], [1260, 664]),                  // another workspace
      win(1, [10, 46], [1260, 664], { hidden: true }),
      win(-98, [10, 46], [1260, 664]),                // special:minimized, not open
      win(1, [0, 600], [300, 120])                    // beside it, to the left
    ]
  }
  assert.equal(A.overlaps(snap, "eDP-1", dock), false)
})

test("overlaps: an open special workspace and pinned windows count", () => {
  const open = Object.assign({}, mon, { specialWorkspace: { id: -98 } })
  assert.equal(A.overlaps({ monitors: [open], clients: [win(-98, [100, 600], [400, 100])] }, "eDP-1", dock), true)
  assert.equal(A.overlaps({ monitors: [mon], clients: [win(5, [500, 650], [100, 50], { pinned: true })] }, "eDP-1", dock), true)
})

test("overlaps: monitor offsets and an unknown monitor", () => {
  const right = Object.assign({}, mon, { id: 1, name: "DP-1", x: 1280 })
  const snap = { monitors: [mon, right], clients: [win(1, [1280 + 500, 650], [100, 50], { monitor: 1 })] }
  assert.equal(A.overlaps(snap, "DP-1", dock), true)
  assert.equal(A.overlaps(snap, "eDP-1", dock), false)  // its place is on the other monitor
  assert.equal(A.overlaps(snap, "HDMI-A-1", dock), false)
})

test("parseSnapshot: monitors, a line --, clients", () => {
  const s = A.parseSnapshot(JSON.stringify([mon]) + "\n--\n" + JSON.stringify([]))
  assert.equal(s.monitors.length, 1)
  assert.equal(A.parseSnapshot("garbage"), null)
  assert.equal(A.parseSnapshot("[]\n--\n{"), null)
})
