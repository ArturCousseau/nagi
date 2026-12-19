// shell/js/osdgroup.js: one OSD per action (44d2). Airplane mode turns Wi-Fi and Bluetooth
// off (or on) as well; those changes reach the shell first, the airplane state ~200 ms later
// (rfkill settles). Before 44d2 each change showed its own OSD, three in a row.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load } from "../dock/load.mjs"

const G = load("js/osdgroup.js")
const o = { delay: 400, window: 2000 }

// runs a timeline of real changes ({ at, source }) and the hold timer the way Osd.qml does:
// the timer starts at the first held change and fires `delay` ms later (again while
// `busy`, the rfkill read pending, says so); returns the sources shown, in order
function run(events, busyUntil = 0) {
  const st = G.initial()
  const shown = []
  let timerAt = -1
  const timeline = events.slice()
  for (let now = 0; now <= 6000; now += 10) {
    if (timerAt >= 0 && now >= timerAt) {
      const r = G.onTimer(st, now < busyUntil)
      timerAt = r === G.WAIT ? now + o.delay : -1
      if (r !== G.WAIT && r !== "") shown.push(r)
    }
    while (timeline.length && timeline[0].at <= now) {
      const e = timeline.shift()
      const r = G.onEvent(st, e.source, now, o)
      if (r === G.SHOW) shown.push(e.source)
      else if (r === G.HOLD && timerAt < 0) timerAt = now + o.delay
    }
  }
  return shown
}

test("airplane on: Wi-Fi off, Bluetooth off, then airplane: one OSD, the airplane one", () => {
  assert.deepEqual(run([
    { at: 0, source: "wifi" }, { at: 20, source: "wifi" },      // radio off, then the SSID gone
    { at: 30, source: "bluetooth" }, { at: 220, source: "airplane" },
  ], 220), ["airplane"])
})

test("airplane off: the radios coming back late are still part of it", () => {
  assert.deepEqual(run([
    { at: 0, source: "airplane" }, { at: 300, source: "wifi" }, { at: 900, source: "bluetooth" },
  ]), ["airplane"])
})

test("the airplane state read late (rfkill busy past the delay): still one OSD", () => {
  assert.deepEqual(run([
    { at: 0, source: "wifi" }, { at: 10, source: "bluetooth" }, { at: 700, source: "airplane" },
  ], 700), ["airplane"])
})

test("Wi-Fi alone: shown, once, after the delay", () => {
  assert.deepEqual(run([{ at: 0, source: "wifi" }, { at: 50, source: "wifi" }]), ["wifi"])
})

test("a reconnect long after airplane mode is its own change", () => {
  assert.deepEqual(run([{ at: 0, source: "airplane" }, { at: 4000, source: "wifi" }]), ["airplane", "wifi"])
})

test("another type replaces a held radio change: one OSD, the newer", () => {
  assert.deepEqual(run([{ at: 0, source: "bluetooth" }, { at: 100, source: "volume" }]), ["volume"])
})

test("other types show at once", () => {
  const st = G.initial()
  for (const s of ["volume", "mute", "mic", "brightness", "caps", "profile", "keyboard"])
    assert.equal(G.onEvent(st, s, 0, o), G.SHOW)
})
