// shell/windows/js/layout.js: the overview's thumbnails
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const L = load("windows/js/layout.js")
const area = { width: 1200, height: 500 }
const GAP = 12
const std = { width: 1280, height: 720 }

// inside the area, proportions kept, never larger than the window, no overlap
function check(windows, a = area, gap = GAP) {
  const r = plain(L.layout(windows, a, gap))
  assert.equal(r.rects.length, windows.length)
  r.rects.forEach((q, i) => {
    assert.ok(q.x >= -1e-6 && q.y >= -1e-6 && q.x + q.width <= a.width + 1e-6 && q.y + q.height <= a.height + 1e-6, "inside " + JSON.stringify(q))
    assert.ok(Math.abs(q.width / q.height - windows[i].width / windows[i].height) < 1e-6, "proportion")
    assert.ok(q.height <= windows[i].height + 1e-6, "not upscaled")
    for (const p of r.rects.slice(i + 1))
      assert.ok(q.x + q.width + gap <= p.x + 1e-6 || p.x + p.width + gap <= q.x + 1e-6 || q.y + q.height + gap <= p.y + 1e-6 || p.y + p.height + gap <= q.y + 1e-6, "apart")
  })
  return r
}

test("nothing to lay out", () => {
  assert.deepEqual(plain(L.layout([], area, GAP)), { rows: 0, rects: [] })
  assert.deepEqual(plain(L.layout([std], { width: 0, height: 10 }, GAP)), { rows: 0, rects: [] })
})

test("1 window: the area's height, centred", () => {
  const r = check([std])
  assert.equal(r.rows, 1)
  assert.equal(r.rects[0].height, 500)
  assert.ok(Math.abs(r.rects[0].x - (1200 - r.rects[0].width) / 2) < 1e-6)
})

test("1 small window keeps its size", () => {
  const r = check([{ width: 300, height: 200 }])
  assert.deepEqual([r.rects[0].width, r.rects[0].height, r.rects[0].x, r.rects[0].y], [300, 200, 450, 150])
})

test("2 windows side by side", () => {
  const r = check([std, std])
  assert.equal(r.rows, 1)
  assert.equal(r.rects[0].height, r.rects[1].height)
  assert.ok(r.rects[0].x < r.rects[1].x)
})

test("5 windows: two rows, in order", () => {
  const r = check([std, std, std, std, std])
  assert.deepEqual(r.rects.map(q => q.row), [0, 0, 0, 1, 1])
})

test("12 windows: three rows of four", () => {
  const r = check(Array(12).fill(std))
  assert.equal(r.rows, 3)
  assert.deepEqual(r.rects.map(q => q.row), [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2])
})

test("a very wide window shrinks only its own row", () => {
  const r = check([{ width: 5000, height: 500 }, std, std])
  assert.ok(r.rows >= 2)
  assert.ok(r.rects[2].height > r.rects[0].height)
})

test("very tall windows stay in one row", () => {
  const r = check(Array(4).fill({ width: 300, height: 1400 }))
  assert.equal(r.rows, 1)
  assert.equal(r.rects[0].height, 500)
})

test("mixed shapes, a window with no size, gaps larger than the area", () => {
  check([{ width: 3000, height: 200 }, { width: 200, height: 3000 }, std, { width: 800, height: 800 }])
  assert.equal(plain(L.layout([{ width: 0, height: 0 }], area, GAP)).rects[0].height, 500)
  assert.deepEqual(plain(L.layout([std], { width: 10, height: 10 }, 50)).rows, 1)
})

test("ordered by position on screen (x, then y), rects in the caller's order", () => {
  const at = (x, y) => ({ ...std, x, y })
  const r = check([at(640, 0), at(0, 400), at(0, 0)])
  const reading = r.rects.map((q, i) => i).sort((a, b) => r.rects[a].row - r.rects[b].row || r.rects[a].x - r.rects[b].x)
  assert.deepEqual(reading, [2, 1, 0])
  const same = check([at(0, 0), at(640, 0)])
  const swapped = check([at(640, 0), at(0, 0)])
  assert.deepEqual(swapped.rects, [same.rects[1], same.rects[0]])
})

test("extra height under each row: rects leave room for the labels", () => {
  const e = 40
  const r = plain(L.layout([std, std, std, std], { width: 600, height: 500 }, GAP, e))
  const rows = Math.max(...r.rects.map(q => q.row)) + 1
  const bottom = Math.max(...r.rects.map(q => q.y + q.height))
  assert.ok(bottom + e <= 500 + 1e-6, "labels of the last row fit")
  for (let k = 1; k < rows; k++) {
    const above = Math.max(...r.rects.filter(q => q.row === k - 1).map(q => q.y + q.height))
    const top = Math.min(...r.rects.filter(q => q.row === k).map(q => q.y))
    assert.ok(top - above >= e + GAP - 1e-6, "a row's labels before the next row")
  }
  const plainRows = plain(L.layout([std], { width: 2000, height: 300 }, GAP, e)).rects[0]
  assert.equal(plainRows.height, 260)
})

test("neighbour: arrows over the rects, next / prev in reading order", () => {
  // two rows: 0 1 2 / 3 4
  const q = (x, y, row) => ({ x, y, width: 100, height: 60, row })
  const rects = [q(0, 0, 0), q(120, 0, 0), q(240, 0, 0), q(60, 100, 1), q(180, 100, 1)]
  assert.equal(L.neighbour(rects, 0, "right"), 1)
  assert.equal(L.neighbour(rects, 2, "right"), 2)
  assert.equal(L.neighbour(rects, 1, "left"), 0)
  assert.equal(L.neighbour(rects, 1, "down"), 3)
  assert.equal(L.neighbour(rects, 2, "down"), 4)
  assert.equal(L.neighbour(rects, 4, "up"), 1)
  assert.equal(L.neighbour(rects, 3, "up"), 0)
  assert.equal(L.neighbour(rects, 0, "up"), 0)
  assert.equal(L.neighbour(rects, 2, "next"), 3)
  assert.equal(L.neighbour(rects, 4, "next"), 0)
  assert.equal(L.neighbour(rects, 0, "prev"), 4)
  assert.equal(L.neighbour(rects, -1, "right"), 0)
  assert.equal(L.neighbour([], 0, "right"), -1)
  assert.deepEqual(plain(L.sequence([q(200, 0, 1), q(0, 0, 0), q(0, 0, 1)])), [1, 2, 0])
})

test("heir: the next in reading order, the previous after the last", () => {
  const order = ["a", "b", "c", "d"]
  assert.equal(L.heir(order, "b", ["a", "c", "d"]), "c")
  assert.equal(L.heir(order, "d", ["a", "b", "c"]), "c")
  assert.equal(L.heir(order, "a", ["b", "c", "d"]), "b")
  // moved one after another: each time the neighbour
  assert.equal(L.heir(["a", "c", "d"], "c", ["a", "d"]), "d")
  // the neighbours went too
  assert.equal(L.heir(order, "b", ["a", "d"]), "d")
  assert.equal(L.heir(order, "c", ["a"]), "a")
})

test("heir: nothing to take over", () => {
  assert.equal(L.heir(["a"], "a", []), "")
  assert.equal(L.heir(["a", "b"], "z", ["a", "b"]), "")
  assert.equal(L.heir([], "", ["a"]), "")
})
