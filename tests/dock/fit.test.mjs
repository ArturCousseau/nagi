import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const F = load("dock/js/fit.js")
const o = (width, extra) => ({ available: width - 24 - 36, size: 36, minSize: 32, gap: 12, dividerGap: 12,
  dividerWidth: 1, thumbWidth: 56, magnify: false, peak: 1.5, range: 120, ...extra })
const counts = open => ({ pinned: 4, open, minimized: 0, folders: 2 })
const run = (open, width, extra) => plain(F.fit(counts(open), o(width, extra)))

// what is left on the row really fits
function fits(open, width, extra) {
  const opts = o(width, extra), c = counts(open), r = run(open, width, extra)
  const apps = c.pinned - r.hidden.pinned + c.open - r.hidden.open + (r.overflow ? 1 : 0)
  assert.ok(F.rowWidth(r.size, apps, 0, c.folders, opts) + F.growth(r.size, opts) <= opts.available)
  return r
}

test("5, 20 and 40 apps on 1280 and 1920", () => {
  assert.deepEqual(run(1, 1280), { size: 36, hidden: { pinned: 0, open: 0, minimized: 0 }, overflow: false })
  assert.equal(fits(16, 1920).size, 36)
  assert.equal(fits(16, 1280).overflow, false)
  // 40 apps still fit on 1920, shrunk
  assert.deepEqual([fits(36, 1920).size, fits(36, 1920).overflow], [32, false])
  const small = fits(36, 1280)
  assert.deepEqual([small.size, small.overflow], [32, true])
  assert.ok(small.hidden.open > fits(46, 1920).hidden.open - 10)
  assert.equal(small.hidden.pinned, 0)
})

test("the icons shrink before anything goes into ⋯", () => {
  const sizes = []
  for (let open = 10; open < 30; open++) {
    const r = fits(open, 1280)
    if (!r.overflow) sizes.push(r.size)
    else assert.equal(r.size, 32)
  }
  assert.ok(sizes.some(s => s > 32 && s < 36))
})

test("the magnification keeps room for its wave", () => {
  assert.ok(F.growth(36, o(1280, { magnify: true })) > 30)
  assert.ok(fits(36, 1280, { magnify: true }).hidden.open > run(36, 1280).hidden.open)
})

test("open apps go first, then minimized, then pinned; folders stay", () => {
  const r = plain(F.fit({ pinned: 30, open: 3, minimized: 2, folders: 2 }, o(800)))
  assert.deepEqual([r.hidden.open, r.hidden.minimized], [3, 2])
  assert.ok(r.hidden.pinned > 0)
})

test("one item over: two go, as ⋯ takes a place; no width: no limit", () => {
  let n = 1
  while (!run(n, 1280).overflow) n++
  assert.ok(run(n, 1280).hidden.open >= 2)
  assert.equal(plain(F.fit(counts(99), o(0, { available: 0 }))).overflow, false)
})
