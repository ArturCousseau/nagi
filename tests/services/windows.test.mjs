// shell/services/js/windows.js: minimize / restore logic (cases measured on
// Hyprland 0.56.2 in the nested session).
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const W = load("services/js/windows.js")
const win = (address, workspace, focusedAt) => ({ address, workspace, workspaceId: Number(workspace) || -1, focusedAt: focusedAt || 0 })
const M = "special:minimized"

test("isMinimized: only the parking workspace", () => {
  assert.equal(W.MINIMIZED, M)
  assert.equal(W.isMinimized(win("0x1", M)), true)
  assert.equal(W.isMinimized(win("0x1", "1")), false)
  assert.equal(W.isMinimized(win("0x1", "special:scratch")), false)
  assert.equal(W.isMinimized(null), false)
})

test("workspaceTarget: ids, named and special workspaces", () => {
  assert.equal(W.workspaceTarget("1", 1), "1")
  assert.equal(W.workspaceTarget("3", undefined), "3")
  assert.equal(W.workspaceTarget("web", -1337), "name:web")
  assert.equal(W.workspaceTarget("special:scratch", -98), "special:scratch")
  assert.equal(W.workspaceTarget("", 0), "")
  assert.equal(W.workspaceTarget(null, null), "")
})

test("minimizedList: oldest first, unknown origins before known ones", () => {
  const ws = [win("0xa", M), win("0xb", "1"), win("0xc", M), win("0xd", M)]
  const origins = { "0xa": { workspace: "1", at: 300 }, "0xc": { workspace: "2", at: 100 } }
  assert.deepEqual(plain(W.minimizedList(ws, origins).map(w => w.address)), ["0xd", "0xc", "0xa"])
  assert.deepEqual(plain(W.minimizedList(ws, null).map(w => w.address)), ["0xa", "0xc", "0xd"])
  assert.deepEqual(plain(W.minimizedList([], {})), [])
})

test("lastMinimized: the newest one, or null", () => {
  const ws = [win("0xa", M), win("0xc", M)]
  assert.equal(W.lastMinimized(ws, { "0xa": { workspace: "1", at: 5 }, "0xc": { workspace: "1", at: 9 } }).address, "0xc")
  assert.equal(W.lastMinimized(ws, { "0xa": { workspace: "1", at: 50 }, "0xc": { workspace: "1", at: 9 } }).address, "0xa")
  assert.equal(W.lastMinimized([win("0xb", "1")], {}), null)
})

test("handoffTarget: the most recently focused window of the same workspace", () => {
  const ws = [win("0xa", "1", 3), win("0xb", "1", 7), win("0xc", "1", 9), win("0xd", "2", 20)]
  // 0xc leaves: 0xb (7) beats 0xa (3); 0xd is newer but on another workspace
  assert.equal(W.handoffTarget(ws, "0xc", "1"), "0xb")
})

test("handoffTarget: never another workspace, never a minimized window", () => {
  const ws = [win("0xa", "1", 9), win("0xb", "2", 20), win("0xc", M, 30)]
  assert.equal(W.handoffTarget(ws, "0xa", "1"), "")
  // windows never focused still count (any window of the workspace)
  assert.equal(W.handoffTarget([win("0xa", "1", 9), win("0xe", "1", 0)], "0xa", "1"), "0xe")
})

test("restoreTarget: origin by default, current when asked or unknown", () => {
  const o = { workspace: "3", at: 1 }
  assert.equal(W.restoreTarget(o, "1", "origin", ""), "3")
  assert.equal(W.restoreTarget(o, "1", "current", ""), "1")
  assert.equal(W.restoreTarget(o, "1", "", ""), "3")
  assert.equal(W.restoreTarget(o, "1", "current", "origin"), "3")
  assert.equal(W.restoreTarget(o, "1", "origin", "current"), "1")
  assert.equal(W.restoreTarget(null, "1", "origin", ""), "1")
  assert.equal(W.restoreTarget({ workspace: M }, "2", "origin", ""), "2")
})

test("prune: drops the windows that are gone", () => {
  const o = { "0xa": { workspace: "1", at: 1 }, "0xb": { workspace: "2", at: 2 } }
  assert.deepEqual(plain(W.prune(o, ["0xa", "0xz"])), { origins: { "0xa": { workspace: "1", at: 1 } }, changed: true })
  assert.deepEqual(plain(W.prune(o, ["0xa", "0xb"])), { origins: o, changed: false })
  assert.deepEqual(plain(W.prune({}, [])), { origins: {}, changed: false })
})

test("parseState / stateText round trip; broken files are empty", () => {
  const o = { "0xab": { workspace: "name:web", at: 1764000000000 } }
  assert.deepEqual(plain(W.parseState(W.stateText(o))), { origins: o, error: "" })
  assert.deepEqual(plain(W.parseState("")), { origins: {}, error: "" })
  assert.deepEqual(plain(W.parseState(null)), { origins: {}, error: "" })
  assert.equal(W.parseState("{nope").error !== "", true)
  assert.equal(W.parseState("[]").error, "no \"windows\" object")
  // bad entries are dropped, good ones kept
  const mixed = JSON.stringify({ version: 1, windows: { "0x1": { workspace: "2", at: 5 }, nope: { workspace: "1" }, "0x2": { at: 3 }, "0x3": null } })
  assert.deepEqual(plain(W.parseState(mixed).origins), { "0x1": { workspace: "2", at: 5 } })
})

test("minimizeLua: silent move, then the hand-off, warps off around both", () => {
  const lua = W.minimizeLua("0xa", "0xb")
  const move = lua.indexOf('hl.dsp.window.move({ window = "address:0xa", workspace = "special:minimized", follow = false })')
  const focus = lua.indexOf('hl.dsp.focus({ window = "address:0xb" })')
  const on = lua.indexOf("no_warps = true")
  const back = lua.indexOf("no_warps = nagi_nw")
  assert.ok(on >= 0 && on < move && move < focus && focus < back)
  assert.equal(W.minimizeLua("0xa", "").indexOf("hl.dsp.focus"), -1)
})

test("restoreLua: move to the target, then focus it", () => {
  const lua = W.restoreLua("0xa", "name:we\"b")
  assert.ok(lua.includes('workspace = "name:we\\"b", follow = false'))
  assert.ok(lua.indexOf("hl.dsp.window.move") < lua.indexOf('hl.dsp.focus({ window = "address:0xa" })'))
  assert.ok(lua.includes("no_warps = true") && lua.trim().endsWith("hl.config({ cursor = { no_warps = nagi_nw } })"))
})

test("effect: fade only with a positive time", () => {
  assert.equal(JSON.stringify(W.effect("fade", 200)), JSON.stringify({ kind: "fade", ms: 200 }))
  assert.equal(JSON.stringify(W.effect("fade", 0)), JSON.stringify({ kind: "none", ms: 0 }))
  assert.equal(JSON.stringify(W.effect("fade", "x")), JSON.stringify({ kind: "none", ms: 0 }))
  assert.equal(JSON.stringify(W.effect("none", 200)), JSON.stringify({ kind: "none", ms: 0 }))
  assert.equal(JSON.stringify(W.effect("", 200)), JSON.stringify({ kind: "none", ms: 0 }))
})

test("minimizeLua with a fade: tag now, hand-off now, move and untag in the timer", () => {
  const lua = W.minimizeLua("0xa", "0xb", 200)
  const tagOn = lua.indexOf('tag = "+nagi-minimizing"')
  const timer = lua.indexOf("hl.timer(nagi_park, { timeout = 200, type = \"oneshot\" })")
  const park = lua.indexOf("local function nagi_park()")
  const move = lua.indexOf('workspace = "special:minimized", follow = false')
  const tagOff = lua.indexOf('tag = "-nagi-minimizing"')
  const focus = lua.indexOf('hl.dsp.focus({ window = "address:0xb" })')
  assert.ok(park >= 0 && park < move && move < tagOff && tagOff < tagOn && tagOn < timer && timer < focus)
  // animations off in Hyprland: no tag, the plain move at once
  assert.ok(lua.includes('if hl.get_config("animations.enabled") then'))
  assert.ok(/else\n\s*nagi_park\(\)\nend/.test(lua))
  // the window may be gone when the timer fires
  assert.ok(lua.includes('if not hl.get_window("address:0xa") then return end'))
  assert.ok(lua.trim().endsWith("hl.config({ cursor = { no_warps = nagi_nw } })"))
})

test("minimizeLua with no fade time is the plain move", () => {
  assert.equal(W.minimizeLua("0xa", "0xb", 0), W.minimizeLua("0xa", "0xb"))
  assert.equal(W.minimizeLua("0xa", "", 0).indexOf("nagi-minimizing"), -1)
})

test("restoreLua: the fade tag comes off first; no_anim around the move for none", () => {
  const plain = W.restoreLua("0xa", "1")
  assert.ok(plain.indexOf('tag = "-nagi-minimizing"') < plain.indexOf("hl.dsp.window.move"))
  assert.equal(plain.indexOf("no_anim"), -1)
  const none = W.restoreLua("0xa", "1", 200)
  const set = none.indexOf('prop = "no_anim", value = "1"')
  const move = none.indexOf("hl.dsp.window.move")
  const timer = none.indexOf("hl.timer(function()")
  const unset = none.indexOf('prop = "no_anim", value = "unset"')
  assert.ok(set >= 0 && set < move && move < timer && timer < unset)
  assert.ok(none.includes("timeout = 200"))
})

test("parseMinimizedEvent: Hyprland's minimized>> data", () => {
  assert.deepEqual(plain(W.parseMinimizedEvent("55683f3c2020,1")), { address: "0x55683f3c2020", minimize: true })
  assert.deepEqual(plain(W.parseMinimizedEvent("0xab,0")), { address: "0xab", minimize: false })
  assert.equal(W.parseMinimizedEvent("ab"), null)
  assert.equal(W.parseMinimizedEvent("ab,2"), null)
  assert.equal(W.parseMinimizedEvent(""), null)
})

test("normalizeAddress", () => {
  assert.equal(W.normalizeAddress("abc"), "0xabc")
  assert.equal(W.normalizeAddress("0xabc"), "0xabc")
  assert.equal(W.normalizeAddress(""), "")
  assert.equal(W.normalizeAddress(null), "")
})

test("focusLua: one focus, warps off around it", () => {
  const lua = W.focusLua("0xa")
  assert.ok(lua.indexOf("no_warps = true") < lua.indexOf('hl.dsp.focus({ window = "address:0xa" })'))
  assert.ok(lua.trim().endsWith("hl.config({ cursor = { no_warps = nagi_nw } })"))
  assert.equal(lua.split("hl.dispatch").length - 1, 1)
})

test("focusLua, restoreLua with pointer: the cursor is looked after once the focus is there; never without", () => {
  for (const lua of [W.focusLua("0xa", true), W.restoreLua("0xa", "1", 0, true)]) {
    assert.ok(lua.indexOf("hl.dsp.focus") < lua.indexOf("hl.get_cursor_pos"))
    assert.ok(lua.indexOf("hl.get_cursor_pos") < lua.indexOf("hl.dsp.cursor.move"))
    assert.ok(lua.trim().endsWith("no_warps = nagi_nw } })"))
  }
  assert.doesNotMatch(W.focusLua("0xa") + W.restoreLua("0xa", "1"), /cursor\.move|alter_zorder/)
})

test("moveLua: a silent move, the fade tag off, no pointer warp", () => {
  const l = W.moveLua("0xa", "name:web")
  assert.match(l, /window\.move\(\{ window = "address:0xa", workspace = "name:web", follow = false \}\)/)
  assert.match(l, /tag = "-nagi-minimizing"/)
  assert.match(l, /no_warps = true/)
  assert.doesNotMatch(l, /hl\.dsp\.focus/)
})
