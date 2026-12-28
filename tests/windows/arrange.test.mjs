// shell/windows/js/arrange.js: the overview's miniature, its edges, and the Lua behind them
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { load, plain } from "../dock/load.mjs"

const A = load("windows/js/arrange.js")
const MON = { x: 0, y: 0, width: 1280, height: 720 }
const row = (address, x, y, width, height, more = {}) => ({
  address, x, y, width, height, floating: false, fullscreen: 0, z: 1, workspace: 1, monitor: "M", layout: "dwindle", group: [], current: true, ...more
})
// a | b over c
const a = row("0xa", 10, 50, 620, 660), b = row("0xb", 650, 50, 620, 320), c = row("0xc", 650, 390, 620, 320)
const byId = (...l) => Object.fromEntries(l.map(r => [r.address, r]))
const wins = (...l) => l.map(r => ({ address: r.address, minimized: false }))
const ids = l => plain(l).map(r => r.address)

test("parseReport: monitors, windows, refusals, the end", () => {
  assert.deepEqual(plain(A.parseReport("nagi-windows,3,m,0.000,0.000,1536.000,864.000,eDP-1")), { serial: 3, monitor: { x: 0, y: 0, width: 1536, height: 864, name: "eDP-1" } })
  assert.deepEqual(plain(A.parseReport("nagi-windows,3,w,0xa,1,2,30,40,1,0,7,-1337,0,dwindle,0xa+0xb,DP-1")), {
    serial: 3, row: { address: "0xa", x: 1, y: 2, width: 30, height: 40, floating: true, fullscreen: 0, z: 7, workspace: -1337, current: false, layout: "dwindle", group: ["0xa", "0xb"], monitor: "DP-1" } })
  assert.deepEqual(plain(A.parseReport("nagi-windows,3,no,why, and more")), { serial: 3, refused: "why, and more" })
  assert.deepEqual(plain(A.parseReport("nagi-windows,3,end")), { serial: 3, end: true })
  for (const d of ["", "nagi-switch,alttab,next", "nagi-windows,3,w,0xa", "nagi-windows,3,m,x,0,1,1,M"]) assert.equal(A.parseReport(d), null)
})

test("arrange: tiled under floating; no window is lost", () => {
  const f = row("0xf", 300, 200, 300, 200, { floating: true, z: 0 })
  const min = { address: "0x1", minimized: true }
  const g = row("0xe", 10, 50, 620, 660, { group: ["0xa", "0xe"], current: false })
  const r = A.arrange([...wins(f, a, b, c, g), min, { address: "0x9" }], byId(a, b, c, f, g), MON)
  assert.deepEqual(ids(r.shown), ["0xa", "0xb", "0xc", "0xf"])
  assert.deepEqual(plain(r.aside).map(x => x.address + x.why).sort(), ["0x1minimized", "0x9hidden", "0xegroup"])
})

test("arrange: behind a full screen or maximized one, and off the screen", () => {
  const full = { ...b, fullscreen: 1, z: 5, x: 10, y: 50, width: 1260, height: 660 }
  const over = row("0xf", 300, 200, 300, 200, { floating: true, z: 6 }), under = row("0xd", 300, 200, 300, 200, { floating: true, z: 2 })
  const r = A.arrange(wins(a, full, c, over, under), byId(a, full, c, over, under), MON)
  assert.deepEqual(ids(r.shown), ["0xb", "0xf"])
  assert.deepEqual(plain(r.aside).map(x => x.address).sort(), ["0xa", "0xc", "0xd"])
  assert.deepEqual(plain(A.arrange(wins(row("0xf", 2000, 0, 10, 10)), byId(row("0xf", 2000, 0, 10, 10)), MON).aside), [{ address: "0xf", why: "hidden" }])
})

test("stage: the monitor's proportion, centred, never larger than life", () => {
  const s = A.stage({ width: 1000, height: 360 }, MON)
  assert.deepEqual(plain(s), { x: 180, y: 0, width: 640, height: 360, k: 0.5 })
  assert.equal(A.stage({ width: 5000, height: 5000 }, MON).k, 1)
  assert.equal(A.stage({ width: 0, height: 10 }, MON).k, 0)
  assert.deepEqual(plain(A.toStage(b, s, MON)), { x: 505, y: 25, width: 310, height: 160 })
  assert.deepEqual(plain(A.toStage({ ...b, x: b.x + 1280 }, s, { ...MON, x: 1280 })), { x: 505, y: 25, width: 310, height: 160 })
})

test("asideRects: centred, narrower when they don't fit", () => {
  const m = { width: 100, height: 60, gap: 20 }
  assert.deepEqual(plain(A.asideRects(2, 400, 9, m)), [{ x: 90, y: 9, width: 100, height: 60 }, { x: 210, y: 9, width: 100, height: 60 }])
  const many = plain(A.asideRects(10, 400, 0, m))
  assert.ok(many[0].x >= -1e-6 && many[9].x + many[9].width <= 400 + 1e-6)
  assert.equal(A.asideRects(0, 400, 0, m).length, 0)
})

test("neighbour and sequence: by place", () => {
  const r = [c, a, b]
  assert.deepEqual(plain(A.sequence(r)), [1, 2, 0])
  assert.equal(A.neighbour(r, 1, "right"), 2)
  assert.equal(A.neighbour(r, 2, "down"), 0)
  assert.equal(A.neighbour(r, 0, "left"), 1)
  assert.equal(A.neighbour(r, 1, "left"), 1)
  assert.equal(A.neighbour(r, 0, "next"), 1)
  assert.equal(A.neighbour(r, 1, "prev"), 0)
  assert.equal(A.neighbour(r, -1, "next"), 1)
  assert.equal(A.neighbour([], 0, "next"), -1)
})

test("heir: the next in the order, else the previous", () => {
  const o = ["a", "b", "c"]
  assert.equal(A.heir(o, "b", ["a", "c"]), "c")
  assert.equal(A.heir(o, "c", ["a", "b"]), "b")
  assert.equal(A.heir(o, "x", o), "")
  assert.equal(A.heir(["a"], "a", []), "")
})

test("windowAt: the topmost", () => {
  const f = row("0xf", 0, 0, 200, 200, { floating: true })
  assert.equal(A.windowAt([a, f], 100, 100).address, "0xf")
  assert.equal(A.windowAt([a, f], 100, 300).address, "0xa")
  assert.equal(A.windowAt([a, f], 640, 300), null)
})

test("beside and swapProblem", () => {
  const shown = [a, b, c]
  assert.equal(A.beside(shown, a, "right").address, "0xb")
  assert.equal(A.beside(shown, c, "up").address, "0xb")
  assert.equal(A.beside(shown, a, "left"), null)
  assert.equal(A.swapProblem(a, b), "")
  assert.notEqual(A.swapProblem(a, a), "")
  assert.notEqual(A.swapProblem(a, { ...b, floating: true }), "")
  assert.notEqual(A.swapProblem({ ...a, fullscreen: 2 }, b), "")
  assert.match(A.swapProblem({ ...a, layout: "master" }, b), /dwindle/)
  assert.notEqual(A.swapProblem(undefined, b), "")
})

test("edges: windows that share one are one edge; it keeps them at the minimum", () => {
  const e = plain(A.edges([a, b, c]))
  assert.equal(e.length, 2)
  const x = e.find(o => o.axis === "x"), y = e.find(o => o.axis === "y")
  assert.deepEqual([x.at, x.gap, x.from, x.to, x.before, x.after.sort()], [630, 20, 50, 710, ["0xa"], ["0xb", "0xc"]])
  assert.deepEqual([y.at, y.before, y.after], [370, ["0xb"], ["0xc"]])
  assert.equal(A.edgeOf(e, "0xc", "left").id, x.id)
  assert.equal(A.edgeOf(e, "0xc", "bottom"), null)
  assert.equal(A.clampEdge(x, [a, b, c], 0), 110)
  assert.equal(A.clampEdge(x, [a, b, c], 5000), 1270 - 100 - 20)
  assert.equal(A.clampEdge(x, [a, b, c], 700.4), 700)
  // one already smaller than the minimum keeps what it has
  assert.equal(A.clampEdge({ ...x, before: ["0xs"] }, [row("0xs", 10, 50, 60, 660), b, c], 0), 70)
})

test("floating: moved, pulled and grown stay on the screen and over the minimum", () => {
  const f = row("0xf", 100, 100, 300, 200, { floating: true })
  assert.deepEqual(plain(A.moved(f, 5000, -5000, MON)), { x: 980, y: 0, width: 300, height: 200 })
  assert.deepEqual(plain(A.pulled(f, "right", 5000, 50, MON)), { x: 100, y: 100, width: 1180, height: 200 })
  assert.deepEqual(plain(A.pulled(f, "top left", 5000, 5000, MON)), { x: 300, y: 200, width: 100, height: 100 })
  assert.deepEqual(plain(A.grown(f, 100, 0, MON)), { x: 50, y: 100, width: 400, height: 200 })
  assert.deepEqual(plain(A.grown(f, -5000, 0, MON)), { x: 200, y: 100, width: 100, height: 200 })
})

test("sidesAt and resizeBy", () => {
  assert.equal(A.sidesAt(1, 50, 200, 100, 10), "left")
  assert.equal(A.sidesAt(199, 99, 200, 100, 10), "bottom right")
  assert.equal(A.sidesAt(100, 50, 200, 100, 10), "")
  assert.deepEqual(plain(A.resizeBy("wider")), { dx: 100, dy: 0 })
  assert.deepEqual(plain(A.resizeBy("0 -30")), { dx: 0, dy: -30 })
  for (const v of ["", "wide", "1", "1 2 3"]) assert.equal(A.resizeBy(v), null)
})

test("the Lua: only window addresses get in, and it parses", t => {
  for (const f of [() => A.swapLua("0xa", '0xb" }))'), () => A.placeLua("a", a), () => A.resizeLua("0xzz", 1, 1)]) assert.throws(f, /not a window address/)
  const e = A.edges([a, b, c])
  const all = ["", A.swapLua("0xa", "0xb"), A.placeLua("0xa", a), A.resizeLua("0xa", 100, 0), ...e.map(o => A.edgeLua(o, o.at + 10))].map((body, i) => A.chunk(i, body))
  if (spawnSync("lua", ["-v"]).error) return t.skip("no lua here")
  for (const code of all) {
    const r = spawnSync("lua", ["-e", 'assert(load("return " .. io.read("a")))'], { input: code, encoding: "utf8" })
    assert.equal(r.status, 0, r.stderr)
  }
})
