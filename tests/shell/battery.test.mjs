import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load } from "../dock/load.mjs"

const B = load("../shell/js/battery.js")
const bat = o => Object.assign({ present: true, percent: 82, state: "discharging", timeToEmpty: 13200, timeToFull: null, health: 91 }, o)

test("status: the panel's words", () => {
  assert.equal(B.status("discharging", 13200, 0), "3 h 40 min left")
  assert.equal(B.status("discharging", 0, 0), "on battery")
  assert.equal(B.status("charging", 0, 3000), "charging · full in 50 min")
  assert.equal(B.status("charging", 0, 60), "charging · full in < 10 min")
  assert.equal(B.status("charging", 0, 0), "charging")
  assert.equal(B.status("full", 0, 0), "full")
  assert.equal(B.status("pending-charge", 0, 0), "plugged in")
})

test("summary: charge, status and health, only what there is", () => {
  assert.equal(B.level(bat()), "82%")
  assert.equal(B.rest(bat()), "3 h 40 min left · health 91%")
  assert.equal(B.rest(bat({ state: "fully-charged", percent: 100, health: null })), "full")
  assert.equal(B.level(bat({ present: false })), "No battery")
  assert.equal(B.rest(bat({ present: false })), "")
  assert.equal(B.level(null) + B.rest(null), "")
})
