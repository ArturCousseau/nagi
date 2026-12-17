// applets/network/js/rows.js and applets/bluetooth/js/rows.js: the Wi-Fi and Bluetooth
// panels' sections, how each item stands and the `nagi` command a click runs (35b)
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const W = load("../applets/network/js/rows.js")
const B = load("../applets/bluetooth/js/rows.js")

const net = (ssid, signal, o) => Object.assign({ ssid, signal, security: "WPA2", known: false, active: false, inRange: true, ip: null, portal: false }, o)
const dev = (name, o) => Object.assign({ name, address: "AA:BB:CC:00:00:0" + name.length, icon: "", named: true, paired: false, connected: false, battery: null }, o)

test("wifi: a saved network out of range: away, no signal icon, no click, × stays (41c)", () => {
  const away = plain(W.itemState(net("Away", 0, { known: true, inRange: false }), null))
  assert.deepEqual([away.away, away.signal, away.action, away.forget, away.weak], [true, "", "", true, false])
})

test("wifi: fixed columns: × only on known ones, lock on protected ones, signal in three levels", () => {
  const home = plain(W.itemState(net("Home", 82, { known: true, active: true }), null))
  assert.deepEqual(home, { away: false, chosen: true, portal: false, meta: "", error: false, forget: true, locked: true, signal: "wifi", weak: false, action: "disconnect" })
  const cafe = plain(W.itemState(net("Cafe", 50, { security: "" }), null))
  assert.deepEqual([cafe.forget, cafe.locked, cafe.signal, cafe.action], [false, false, "wifi-2", "connect"])
  const lab = plain(W.itemState(net("Lab", 22), null))
  assert.deepEqual([lab.signal, lab.weak, lab.action], ["wifi-1", true, "password"])
  const saved = plain(W.itemState(net("Work", 40, { known: true }), null))
  assert.deepEqual([saved.forget, saved.action], [true, "connect"])
})

test("wifi: behind a captive portal: the login in the signal's column, a click opens it", () => {
  const s = plain(W.itemState(net("Guest", 70, { security: "", known: true, active: true, portal: true }), null))
  assert.deepEqual([s.portal, s.signal, s.weak, s.action, s.chosen], [true, "login", false, "login", true])
  // a portal only counts on the active network
  assert.equal(W.itemState(net("Guest", 70, { portal: true }), null).portal, false)
})

test("wifi: busy and failed states take the meta; busy ones can't be clicked", () => {
  const n = net("Home", 82, { known: true })
  const busy = plain(W.itemState(n, { busy: "connect" }))
  assert.deepEqual([busy.meta, busy.action, busy.forget, busy.error], ["connecting…", "", false, false])
  const failed = plain(W.itemState(n, { error: "wrong password" }))
  assert.deepEqual([failed.meta, failed.error, failed.action], ["wrong password", true, "connect"])
  assert.equal(W.reason("nagi: connect to X: Error: Secrets were required, but not provided."), "wrong password")
  assert.equal(W.reason("nagi: something else"), "couldn't connect")
})

test("wifi: the commands", () => {
  const n = net("Nagi Cafe", 50)
  assert.deepEqual(plain(W.args(n, "connect")), ["wifi", "connect", "Nagi Cafe"])
  assert.deepEqual(plain(W.args(n, "connect", true)), ["wifi", "connect", "Nagi Cafe", "--password-stdin"])
  assert.deepEqual(plain(W.args(n, "disconnect")), ["wifi", "disconnect"])
  assert.deepEqual(plain(W.args(n, "forget")), ["wifi", "forget", "Nagi Cafe"])
  assert.deepEqual(plain(W.args(n, "login")), ["wifi", "login"])
  assert.deepEqual(plain(W.args(null, "off")), ["wifi", "radio", "off"])
})

test("bluetooth: sections; off keeps only the paired ones", () => {
  const list = [
    dev("Phone"), dev("Mouse", { paired: true }), dev("Headphones", { paired: true, connected: true, battery: 80 }),
    dev("AA:BB", { named: false }), dev("Keyboard", { paired: true })
  ]
  const on = plain(B.sections(list, true, true))
  assert.deepEqual(on.connected.map(d => d.name), ["Headphones"])
  assert.deepEqual(on.paired.map(d => d.name), ["Keyboard", "Mouse"])
  assert.deepEqual(on.available.map(d => d.name), ["Phone"])
  const off = plain(B.sections(list, false, true))
  assert.deepEqual([off.connected.length, off.paired.map(d => d.name), off.available.length], [0, ["Headphones", "Keyboard", "Mouse"], 0])
})

test("bluetooth: a click on the name connects / disconnects / pairs; × forgets; pair icon", () => {
  const conn = plain(B.itemState(dev("Headphones", { paired: true, connected: true, battery: 20 }), null, true))
  assert.deepEqual(conn, { chosen: true, battery: 20, meta: "", error: false, forget: true, pair: false, action: "disconnect" })
  const paired = plain(B.itemState(dev("Mouse", { paired: true }), null, true))
  assert.deepEqual([paired.action, paired.forget, paired.pair, paired.battery], ["connect", true, false, null])
  const found = plain(B.itemState(dev("Phone"), null, true))
  assert.deepEqual([found.action, found.forget, found.pair], ["pair", false, true])
  // off: grey, nothing to click
  const off = plain(B.itemState(dev("Mouse", { paired: true, connected: true }), null, false))
  assert.deepEqual([off.chosen, off.action, off.forget, off.battery], [false, "", false, null])
})

test("bluetooth: busy states and the pairing code take the meta", () => {
  const d = dev("Speaker")
  assert.equal(B.itemState(d, { busy: "pair", code: "" }, true).meta, "pairing…")
  assert.equal(B.itemState(d, { busy: "pair", code: "482913" }, true).meta, "code 482 913")
  const busy = plain(B.itemState(dev("Mouse", { paired: true }), { busy: "connect" }, true))
  assert.deepEqual([busy.meta, busy.action, busy.forget], ["connecting…", "", false])
  assert.equal(B.reason("nagi: connect AA:BB:CC:00:00:01: Failed to connect: org.bluez.Error.Failed"), "Failed to connect")
})

test("bluetooth: the commands", () => {
  const d = dev("Mouse", { address: "AA:BB:CC:00:00:02" })
  for (const a of ["connect", "disconnect", "pair", "forget"])
    assert.deepEqual(plain(B.args(d, a)), ["bluetooth", a, "AA:BB:CC:00:00:02"])
  assert.deepEqual(plain(B.args(null, "on")), ["bluetooth", "power", "on"])
})

// 36a: the extra applets' parsing (applets/*/js/data.js)
test("docker statuses, ports and names", () => {
  const D = load("../applets/docker/js/data.js")
  assert.equal(D.shortStatus("Up About an hour (healthy)"), "up 1 h")
  assert.equal(D.shortStatus("Exited (137) 3 weeks ago"), "exited 3 w ago")
  assert.deepEqual(plain(D.hostPorts("0.0.0.0:8080->80/tcp, :::8080->80/tcp, 9000/tcp")), ["8080"])
  assert.equal(D.validName("-f"), false)
})

test("removable media: a system drive on usb is never listed", () => {
  const M = load("../applets/media/js/data.js")
  const disk = (name, children) => ({ name, path: "/dev/" + name, type: "disk", rm: false, hotplug: true, tran: "usb", children })
  const part = (name, mount, fstype) => ({ name, path: "/dev/" + name, type: "part", fstype: fstype || "ext4", size: 1e9, mountpoints: [mount] })
  const out = M.parse({ blockdevices: [disk("sda", [part("sda1", "/"), part("sda2", null)]), disk("sdb", [part("sdb1", null, "crypto_LUKS"), part("sdb2", null)])] })
  assert.deepEqual(plain(out).map(v => v.dev), ["/dev/sdb2"])
})

test("github pages only on github.com", () => {
  const G = load("../applets/github/js/data.js")
  assert.equal(G.validUrl("https://github.com.evil.test/x"), false)
  assert.equal(G.pageUrl({ repository: { full_name: "a/b" }, subject: { url: "https://api.github.com/repos/a/b/issues/3" } }), "https://github.com/a/b/issues/3")
})
