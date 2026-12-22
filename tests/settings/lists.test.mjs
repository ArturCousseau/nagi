// shell/settings/js/lists.js: the Network and Bluetooth pages' lists
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const L = load("settings/js/lists.js")

const net = (ssid, signal, o) => Object.assign({ ssid, signal, security: "WPA2", known: false, active: false, inRange: true, ip: null }, o)

test("wifi: a line's state", () => {
  const home = net("Home", 82, { known: true, active: true, ip: "10.0.0.23" })
  // the active one: Disconnect on hover, no ×
  assert.deepEqual(plain(L.wifiRow(home, {})), { stamp: true, detail: "Connected · WPA2 · 10.0.0.23", warning: false, dim: false, locked: true, forget: true, disconnect: true })
  const leaving = L.wifiRow(home, { busy: "disconnect" })
  assert.deepEqual([leaving.detail, leaving.disconnect], ["Disconnecting…", false])
  // after disconnecting: a saved one in range, "Saved", × on hover
  const saved = L.wifiRow(net("Home", 82, { known: true }), {})
  assert.deepEqual([saved.detail, saved.stamp, saved.forget, saved.disconnect], ["Saved", false, true, false])
  assert.equal(L.line(L.wifiArgs(home, "disconnect")), "nagi wifi disconnect")
  assert.equal(L.wifiRow(net("Home", 82, { known: true, active: true }), {}).detail, "Connected · WPA2")
  const away = net("Hotspot", 0, { known: true, inRange: false })
  assert.equal(L.wifiRow(away, {}).detail, "Saved")
  assert.equal(L.wifiRow(away, {}).dim, true, "out of range: color off (41c)")
  assert.equal(L.signalIcon(away), "")
  const lab = net("Lab", 22)
  assert.equal(L.wifiRow(lab, {}).dim, true)
  assert.equal(L.wifiRow(lab, {}).forget, false)
  assert.deepEqual([L.signalIcon(net("a", 90)), L.signalIcon(net("a", 50)), L.signalIcon(lab)], ["wifi", "wifi-2", "wifi-1"])
  assert.equal(L.wifiRow(lab, { busy: "connect" }).detail, "Connecting…")
  const wrong = L.wifiRow(lab, { error: "Wrong password" })
  assert.deepEqual([wrong.detail, wrong.warning], ["Wrong password", true])
  assert.equal(L.wifiRow(net("Cafe", 54, { security: "" }), {}).locked, false)
})

test("wifi: what a click does, and the commands", () => {
  assert.equal(L.wifiClick(net("Cafe", 54, { security: "" }), {}), "connect")
  assert.equal(L.wifiClick(net("Office", 40), {}), "password")
  assert.equal(L.wifiClick(net("Work", 40, { known: true }), {}), "connect", "saved: no password")
  assert.equal(L.wifiClick(net("Home", 40, { known: true, active: true }), {}), "")
  assert.equal(L.wifiClick(net("Away", 0, { known: true, inRange: false }), {}), "")
  assert.equal(L.wifiClick(net("Cafe", 54, { security: "" }), { busy: "connect" }), "")
  const o = net("Nagi Office", 40)
  assert.equal(L.line(L.wifiArgs(o, "connect", true)), "nagi wifi connect 'Nagi Office' --password-stdin")
  assert.equal(L.line(L.wifiArgs(o, "forget")), "nagi wifi forget 'Nagi Office'")
  assert.equal(L.line(["wifi", "connect", "it's"]), "nagi wifi connect 'it'\\''s'")
  assert.equal(L.wifiReason("nagi: connect to Nagi Office: Connection activation failed: Secrets were required, but not provided."), "Wrong password")
  assert.equal(L.wifiReason("nagi: no network 'X' in range"), "no network 'X' in range")
  assert.equal(L.wifiReason(""), "Couldn't connect")
})

const dev = (name, o) => Object.assign({ name, address: "AA:BB:CC:00:00:0" + name.length, icon: "", named: true, paired: false, connected: false, battery: null }, o)

test("bluetooth: my devices (connected first, by name), other devices (named by name, then nameless)", () => {
  const list = [
    dev("Mouse", { paired: true }), dev("Speaker"), dev("AA-BB", { named: false, address: "AA:BB:CC:00:00:09" }),
    dev("Headphones", { paired: true, connected: true }), dev("Keyboard", { paired: true }), dev("Phone"),
    dev("AA-BB-2", { named: false, address: "AA:BB:CC:00:00:01" })
  ]
  const s = plain(L.btSections(list))
  assert.deepEqual(s.mine.map(d => d.name), ["Headphones", "Keyboard", "Mouse"])
  assert.deepEqual(s.other.map(d => d.name), ["Phone", "Speaker", "AA-BB-2", "AA-BB"])
})

test("bluetooth: a device's line", () => {
  const h = plain(L.btRow(dev("Headphones", { paired: true, connected: true, battery: 80, icon: "audio-headphones" }), {}))
  assert.deepEqual(h, { label: "Headphones", detail: "Connected · 80%", warning: false, stamp: true, dim: false, icon: "headphones",
    action: "disconnect", button: "Disconnect", buttonEnabled: true, forget: true })
  const k = L.btRow(dev("Keyboard", { paired: true, icon: "input-keyboard" }), {})
  assert.deepEqual([k.detail, k.button, k.icon, k.stamp], ["Not connected", "Connect", "keyboard", false])
  const m = L.btRow(dev("Mouse", { paired: true, icon: "input-mouse" }), { busy: "connect" })
  assert.deepEqual([m.detail, m.button, m.buttonEnabled, m.forget], ["Connecting…", "Connect", false, false])
  const p = L.btRow(dev("Speaker", { icon: "audio-card" }), { busy: "pair", code: "482913" })
  assert.deepEqual([p.detail, p.button, p.action, p.buttonEnabled, p.icon], ["Pairing… confirm the code 482 913 on the device", "Cancel", "cancel", true, "speaker"])
  assert.equal(L.btRow(dev("Speaker"), { busy: "pair" }).detail, "Pairing…")
  const u = L.btRow(dev("x", { named: false, address: "4C:7A:00:00:00:1F" }), {})
  assert.deepEqual([u.label, u.detail, u.dim, u.button, u.icon, u.forget], ["Unknown device", "4C:7A:…:1F", true, "Pair", "bluetooth", false])
  assert.equal(L.btRow(dev("Phone", { icon: "phone" }), { error: "Failed to pair" }).warning, true)
  assert.equal(L.line(L.btArgs(dev("Phone", { address: "AA:BB:CC:00:00:04" }), "pair")), "nagi bluetooth pair AA:BB:CC:00:00:04")
  assert.equal(L.formatCode("0042"), "0042")
})
