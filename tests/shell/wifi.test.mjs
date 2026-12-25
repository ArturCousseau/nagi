// shell/js/wifi.js: the Wi-Fi model the bar's panel and Settings › Network share (41c)
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const W = load("js/wifi.js")

const net = (ssid, signal, o) => Object.assign({ ssid, signal, security: "WPA2", known: false, active: false, inRange: true, ip: null }, o)
const away = ssid => net(ssid, 0, { known: true, inRange: false })

test("known: active, saved in range by signal, saved out of range by name; available by signal", () => {
  const list = [
    net("Cafe", 54, { security: "" }), net("Lab", 22), net("Office", 54),
    away("Zed"), away("Away"),
    net("Work", 40, { known: true }), net("Home", 30, { known: true, active: true }), net("Near", 90, { known: true })
  ]
  const s = plain(W.sections(list))
  assert.deepEqual(s.known.map(n => n.ssid), ["Home", "Near", "Work", "Away", "Zed"])
  assert.deepEqual(s.available.map(n => n.ssid), ["Cafe", "Office", "Lab"])
  assert.equal(s.away, 2)
  assert.deepEqual(plain(W.sections(null)), { known: [], available: [], away: 0 })
  assert.deepEqual(plain(W.sections(list, { max: 2 })).available.map(n => n.ssid), ["Cafe", "Office"])
})

test("more than 5 saved out of range: 5 and Show all (N); showAll lists them all", () => {
  const list = [net("Home", 80, { known: true, active: true })].concat("abcdefg".split("").map(c => away("Net " + c)))
  const s = plain(W.sections(list))
  assert.deepEqual(s.known.map(n => n.ssid), ["Home", "Net a", "Net b", "Net c", "Net d", "Net e"])
  assert.equal(W.showAllText(s, false), "Show all (7)")
  const all = plain(W.sections(list, { showAll: true }))
  assert.equal(all.known.length, 8)
  assert.equal(W.showAllText(all, true), "")
  assert.equal(W.showAllText(plain(W.sections(list.slice(0, 6))), false), "")
})

test("the search only completes the list: a network keeps its place, new ones go to available", () => {
  const cached = [net("Home", 80, { known: true, active: true }), net("Work", 40, { known: true }), away("Old")]
  const scanned = cached.map(n => n.ssid === "Old" ? n : Object.assign({}, n, { signal: n.signal + 5 })).concat(net("New", 70))
  const before = plain(W.sections(cached)), after = plain(W.sections(scanned))
  assert.deepEqual(after.known.map(n => n.ssid), before.known.map(n => n.ssid))
  assert.deepEqual(before.available, [])
  assert.deepEqual(after.available.map(n => n.ssid), ["New"])
})

test("the connected network is the live one, never the kept list's (47a)", () => {
  const list = [net("Home", 80, { known: true, active: true, ip: "10.0.0.2" }), net("Cafe", 50)]
  const live = (ssid, o) => Object.assign({ ssid, signal: 61, security: "WPA2", known: true }, o)
  // no list yet: the live one alone
  assert.deepEqual(plain(W.merge([], live("Home"), false)), [net("Home", 61, { known: true, active: true, portal: false })])
  // the same one: live signal and portal, the list's address
  const same = plain(W.merge(list, live("Home"), true))
  assert.deepEqual([same[0].signal, same[0].ip, same[0].active, same[0].portal], [61, "10.0.0.2", true, true])
  // it dropped: nobody is active, no address
  const dropped = plain(W.merge(list, null, false))
  assert.deepEqual(dropped.map(n => [n.ssid, n.active, n.ip]), [["Home", false, null], ["Cafe", false, null]])
  // another one took over: the address isn't its own
  const other = plain(W.merge(list, live("Cafe"), false))
  assert.deepEqual(other.map(n => [n.ssid, n.active, n.ip]), [["Home", false, null], ["Cafe", true, null]])
  // a saved one the kept list had out of range
  assert.equal(plain(W.merge([away("Work")], live("Work"), false))[0].inRange, true)
  // it dropped and came back: the address is read again
  assert.equal(plain(W.merge(W.withoutAddress(list), live("Home"), false))[0].ip, null)
})
