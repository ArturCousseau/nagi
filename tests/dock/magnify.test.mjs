// shell/dock/js/magnify.js: the dock's magnification wave.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const M = load("dock/js/magnify.js")

// the dock with the theme's sizes: 2 apps · divider · 2 minimized tiles · divider · 2 folders
const icon = gap => ({ kind: "item", width: 36, gap, top: -2, bottom: 36 })
const tile = gap => ({ kind: "item", width: 56, gap, top: -1, bottom: 37 })
const divider = () => ({ kind: "divider", width: 1, gap: 12, top: 0, bottom: 36 })
const row = [icon(0), icon(12), divider(), tile(12), tile(12), divider(), icon(12), icon(12)]
const o = { peak: 1.5, range: 120, presence: 1 }
const sum = a => a.reduce((s, v) => s + v, 0)

test("normalizeOn / normalizeScale: off and the theme's scale by default, a warning for bad values", () => {
  assert.deepEqual(plain(M.normalizeOn(undefined)), { on: false, error: "" })
  assert.deepEqual(plain(M.normalizeOn(true)), { on: true, error: "" })
  assert.equal(M.normalizeOn("yes").on, false)
  assert.notEqual(M.normalizeOn("yes").error, "")
  assert.deepEqual(plain(M.normalizeScale(undefined, 1.5)), { scale: 1.5, error: "" })
  assert.deepEqual(plain(M.normalizeScale(1.8, 1.5)), { scale: 1.8, error: "" })
  for (const bad of [0.5, 4, "2", NaN, null]) assert.equal(M.normalizeScale(bad, 1.5).scale, 1.5)
  assert.notEqual(M.normalizeScale(4, 1.5).error, "")
})

test("weight: 1 on the pointer, 0 from the range on, smooth and symmetric", () => {
  assert.equal(M.weight(0, 120), 1)
  assert.equal(M.weight(120, 120), 0)
  assert.equal(M.weight(500, 120), 0)
  assert.equal(M.weight(30, 120), M.weight(-30, 120))
  assert.ok(M.weight(30, 120) > M.weight(60, 120))
  assert.ok(Math.abs(M.weight(60, 120) - 0.5) < 1e-9)
  assert.equal(M.weight(10, 0), 0)
  // flat at both ends: no jump where the wave starts
  assert.ok(1 - M.weight(0.5, 120) < 1e-4)
  assert.ok(M.weight(119.5, 120) < 1e-4)
})

test("scale by distance: the item under the pointer reaches the peak, neighbours less", () => {
  const c = M.restCenters(row)
  assert.deepEqual(plain(c.slice(0, 3)), [18, 66, 96.5])
  const lay = M.layout(row, c[0], o)
  const s = lay.items.map(i => i.scale)
  assert.equal(s[0], 1.5)
  assert.ok(s[1] > 1 && s[1] < 1.5)
  assert.ok(s[2] > 1 && s[2] < s[1])
  assert.equal(s.length, 6)
  assert.equal(s[5], 1)
  // dividers never grow
  assert.equal(lay.slots[2].scale, 1)
  assert.equal(lay.slots[2].width, 1)
})

test("no wave: presence 0, peak 1, or no pointer → the resting row", () => {
  for (const opts of [{ ...o, presence: 0 }, { ...o, peak: 1 }]) {
    const lay = M.layout(row, 40, opts)
    assert.ok(lay.slots.every(s => s.scale === 1))
    assert.equal(lay.width, lay.restWidth)
  }
  assert.equal(M.layout(row, NaN, o).width, M.restWidth(row))
  assert.equal(M.restWidth(row), 342)
})

test("the row's width is the sum of the slots' widths and the gaps", () => {
  for (const p of [-50, 0, 18, 90, 96.5, 170, 250, 342, 400]) {
    const lay = M.layout(row, p, o)
    const w = sum(lay.slots.map(s => s.width)) + sum(row.map(s => s.gap))
    assert.ok(Math.abs(lay.width - w) < 1e-9, "at " + p)
    // slots follow one another: x = previous right edge + gap
    for (let i = 1; i < row.length; i++) {
      const prev = lay.slots[i - 1]
      assert.ok(Math.abs(lay.slots[i].x - (prev.x + prev.width + row[i].gap)) < 1e-9)
    }
    // half the presence: never wider than the full wave
    assert.ok(M.layout(row, p, { ...o, presence: 0.5 }).width <= lay.width + 1e-9)
  }
})

test("no jump: sweeping the pointer across the row (edges and dividers) moves every slot a little at a time", () => {
  let prev = M.layout(row, -200, o)
  let most = 0
  for (let p = -200; p <= 560; p += 0.25) {
    const lay = M.layout(row, p, o)
    for (let i = 0; i < row.length; i++) {
      most = Math.max(most, Math.abs(lay.slots[i].x - prev.slots[i].x), Math.abs(lay.slots[i].width - prev.slots[i].width))
    }
    prev = lay
  }
  // a quarter px of pointer never moves anything by more than a quarter px
  assert.ok(most < 0.25, "largest step " + most)
  // far from the row: at rest
  assert.equal(M.layout(row, -200, o).width, 342)
  assert.equal(M.layout(row, 560, o).width, 342)
})

test("presence grows the wave in and out without a jump", () => {
  let prev = M.layout(row, 170, { ...o, presence: 0 }).width
  for (let k = 1; k <= 100; k++) {
    const w = M.layout(row, 170, { ...o, presence: k / 100 }).width
    assert.ok(w >= prev - 1e-9 && w - prev < 1)
    prev = w
  }
})

test("pointerInRow reads the resting card: the same window x gives the same row x whatever the wave does", () => {
  // window 420 wide, resting card 378 (342 + 2 × 18) centred in it
  assert.equal(M.pointerInRow(21 + 18, 420, 378, 18), 0)
  assert.equal(M.pointerInRow(21 + 18 + 18, 420, 378, 18), 18)
  // an odd card in a wide window: its resting left edge is on a whole px
  assert.equal(M.pointerInRow(452 + 18, 1280, 377, 18), 0)
})

test("headroom: how far above the card the tallest art reaches, even", () => {
  // icon with its badge: 36 - 38 × 1.5 = -21 → 11 above a 10 px padding → 12
  assert.equal(M.headroom([{ top: -2, bottom: 36 }, { top: -1, bottom: 37 }], 1.5, 10), 12)
  assert.equal(M.headroom([{ top: 0, bottom: 36 }], 1.5, 10), 8)
  assert.equal(M.headroom([{ top: 0, bottom: 36 }], 1.2, 10), 0)
  assert.equal(M.headroom([{ top: 0, bottom: 36 }], 1, 10), 0)
  assert.equal(M.headroom([{ top: 0, bottom: 36 }], 2, 10), 26)
})

test("artRect: the items that stick out above the card, nothing else", () => {
  const c = M.restCenters(row)
  const lay = M.layout(row, c[0], o)
  const r = M.artRect(row, lay, 10)
  assert.equal(r.x, 0)
  // the first icon (54 wide) and maybe its neighbour, not the far ones
  assert.ok(r.width >= 54 && r.width < lay.slots[2].x)
  assert.ok(Math.abs(r.top - (36 - 38 * 1.5)) < 1e-9)
  assert.equal(M.artRect(row, M.layout(row, c[0], { ...o, presence: 0 }), 10), null)
  // a pointer on the divider between two sections: whatever grows is in the rect
  const onDivider = M.layout(row, c[2], o)
  const rd = M.artRect(row, onDivider, 10)
  if (rd) assert.ok(rd.top < -10)
})

test("follow: steps toward the target by time, not by event count", () => {
  assert.equal(M.follow(0, 100, 16, 0), 100)
  const a = M.follow(0, 100, 16, 40)
  assert.ok(a > 0 && a < 100)
  // two 8 ms steps land where one 16 ms step does
  const b = M.follow(M.follow(0, 100, 8, 40), 100, 8, 40)
  assert.ok(Math.abs(a - b) < 1e-9)
  // a long pause counts as 50 ms
  assert.equal(M.follow(0, 100, 5000, 40), M.follow(0, 100, 50, 40))
  // no previous value: on the target
  assert.equal(M.follow(NaN, 100, 16, 40), 100)
})
