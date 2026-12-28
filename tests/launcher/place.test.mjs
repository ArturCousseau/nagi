// Where the launcher's window goes when SUPER + left button drags it (47b, js/place.js).
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load } from "../dock/load.mjs"

const P = load("launcher/js/place.js")
const size = { width: 760, height: 480 }
const screen = { x: 1920, y: 0, width: 1707, height: 960 }
const xy = v => [v.x, v.y]

test("the event: only Nagi's own, whole numbers, either side of zero", () => {
  const e = P.parse("nagi-launcher-drag,move,-12,340")
  assert.deepEqual([e.what, e.x, e.y], ["move", -12, 340])
  for (const bad of ["", "nagi-launcher-drag,jump,1,2", "nagi-launcher-drag,move,a,2", "x nagi-launcher-drag,move,1,2", undefined])
    assert.equal(P.parse(bad), null)
})

test("the window follows the pointer from where it was taken, whole on its screen", () => {
  const held = P.grab({ x: 500, y: 200 }, { x: 473, y: 190 })
  assert.deepEqual(xy(P.follow(held, { x: 510, y: 220 }, size, screen)), [483, 210])
  assert.deepEqual(xy(P.follow(held, { x: -900, y: -900 }, size, screen)), [0, 0])
  assert.deepEqual(xy(P.follow(held, { x: 9000, y: 9000 }, size, screen)), [1707 - 760, 960 - 480])
  // a screen that shrank under a remembered place, one smaller than the window
  assert.deepEqual(xy(P.clamp({ x: 900, y: 470 }, size, { width: 1280, height: 720 })), [520, 240])
  assert.deepEqual(xy(P.clamp({ x: 900, y: 470 }, size, { width: 700, height: 400 })), [0, 0])
})

test("a double press: soon and in the same place", () => {
  const first = { x: 100, y: 100, time: 1000 }
  assert.equal(P.isDouble(null, first, 400), false)
  assert.equal(P.isDouble(first, { x: 102, y: 99, time: 1300 }, 400), true)
  assert.equal(P.isDouble(first, { x: 102, y: 99, time: 1500 }, 400), false)
  assert.equal(P.isDouble(first, { x: 160, y: 99, time: 1300 }, 400), false)
})

test("moved: somewhere else than the centre of this monitor (Reset Position shows only then)", () => {
  const centre = { x: 473, y: 190 }
  assert.equal(P.moved(undefined, centre), false)
  assert.equal(P.moved({ x: 473, y: 190 }, centre), false)
  assert.equal(P.moved({ x: 473, y: 191 }, centre), true)
})
