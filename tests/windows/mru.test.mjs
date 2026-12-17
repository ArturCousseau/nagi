// shell/windows/js/mru.js: windows by recency
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const M = load("windows/js/mru.js")
const win = (address, id, focusedAt, more) => Object.assign({ address, appId: "foot", title: address, workspace: String(id), workspaceId: id, focusedAt, minimized: false }, more)
const parked = (address, focusedAt) => win(address, -98, focusedAt, { workspace: "special:minimized", minimized: true })

test("seedFromClients: focusHistoryID 0 is the newest, all older than a new focus", () => {
  const s = M.seedFromClients(JSON.stringify([{ address: "0xa", focusHistoryID: 1 }, { address: "0xb", focusHistoryID: 0 }, { address: "0xc", focusHistoryID: -1 }]))
  assert.deepEqual(Object.keys(plain(s)).sort(), ["0xa", "0xb"])
  assert.ok(s["0xb"] > s["0xa"])
  assert.ok(s["0xb"] < M.SEED_BASE + 1)
  assert.deepEqual(plain(M.seedFromClients("nope")), {})
})

test("activeFrom: hyprctl activewindow, or nothing", () => {
  assert.equal(M.activeFrom('{"address":"0xa"}'), "0xa")
  assert.equal(M.activeFrom("{}"), "")
  assert.equal(M.activeFrom(""), "")
})

test("withSeed: a focus seen wins over the seed", () => {
  assert.deepEqual(plain(M.withSeed({ a: 1000005 }, { a: 1, b: 2 })), { a: 1000005, b: 2 })
})

test("sortMru: newest first, never focused last in the given order", () => {
  const l = [win("0x1", 1, 0), win("0x2", 1, 5), win("0x3", 2, 9), win("0x4", 2, 0)]
  assert.deepEqual(plain(M.sortMru(l).map(w => w.address)), ["0x3", "0x2", "0x1", "0x4"])
})

test("byWorkspace and onWorkspace: a minimized window belongs to its origin", () => {
  const l = [win("0x1", 2, 1), win("0x2", 1, 2), parked("0x3", 3), parked("0x4", 0), win("0x5", -1337, 4, { workspace: "web" })]
  const o = { "0x3": { workspace: "1" } }
  assert.deepEqual(plain(M.byWorkspace(l, o)), [
    { workspace: "1", windows: ["0x3", "0x2"] },
    { workspace: "2", windows: ["0x1"] },
    { workspace: "", windows: ["0x4"] },
    { workspace: "name:web", windows: ["0x5"] }
  ])
  assert.deepEqual(plain(M.onWorkspace(l, "1", o).map(w => w.address)), ["0x2", "0x3"])
  assert.deepEqual(plain(M.onWorkspace(l, "", o)), [])
})

test("listRows: order, filter, rank over all windows, marks", () => {
  const l = [win("0x1", 1, 1), win("0x2", 2, 3), parked("0x3", 2)]
  const o = { "0x3": { workspace: "1" } }
  const rows = plain(M.listRows(l, o, { mru: true, workspace: "1", active: "0x2" }))
  assert.deepEqual(rows.map(r => [r.address, r.mru, r.minimized, r.origin]), [["0x3", 2, true, "1"], ["0x1", 3, false, ""]])
  assert.deepEqual(plain(M.listRows(l, o, { active: "0x2" }).map(r => [r.address, r.focused])), [["0x1", false], ["0x2", true], ["0x3", false]])
})
