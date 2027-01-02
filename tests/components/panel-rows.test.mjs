// applets/network/js/rows.js and applets/bluetooth/js/rows.js: the Wi-Fi and Bluetooth
// panels' sections, how each item stands and the `nagi` command a click runs (35b)
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const W = load("../applets/network/js/rows.js")
const S = load("../shell/js/wifi.js")
const B = Object.assign({}, load("../applets/bluetooth/js/rows.js"), load("../shell/js/bluetooth.js"))

const net = (ssid, signal, o) => Object.assign({ ssid, signal, security: "WPA2", known: false, active: false, inRange: true, ip: null, portal: false }, o)
const dev = (name, o) => Object.assign({ name, address: "AA:BB:CC:00:00:0" + name.length, icon: "", named: true, paired: false, connected: false, battery: null }, o)

test("wifi: a saved network out of range: away, no signal icon, no click, × stays (41c)", () => {
  const away = plain(W.itemState(net("Away", 0, { known: true, inRange: false }), null))
  assert.deepEqual([away.away, away.signal, away.action, away.forget, away.weak], [true, "wifi", "", true, false])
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

test("github: reasons in words, counts, the cut at 5", () => {
  const G = load("../applets/github/js/data.js")
  assert.deepEqual(["review_requested", "team_mention", "ci_activity", "assign", "mention", "some_new_reason", "constructor", ""].map(G.reasonText),
    ["review", "team mention", "workflow", "assigned", "mention", "some new reason", "constructor", ""])
  assert.deepEqual([[3, 1], [0, 2], [1, 0], [0, 0], [50, 50]].map(([n, r]) => G.summary(n, r)),
    ["3 unread · 1 review", "2 reviews", "1 unread", "", "50+ unread · 50+ reviews"])
  assert.deepEqual([0, 5, 6, 49, 50].map(G.more), ["", "", "1 more on GitHub", "44 more on GitHub", "45+ more on GitHub"])
  for (const url of Object.values(G.PAGES)) assert.ok(G.validUrl(url), url)
})

test("github: dates in, one form out", () => {
  const G = load("../applets/github/js/data.js")
  assert.equal(G.moment("2026-12-05T10:00:00+02:00"), "2026-12-05T08:00:00Z")
  assert.equal(G.moment("2026-12-05T10:00:00.900Z"), "2026-12-05T10:00:00Z")
  for (const bad of ["2026-02-30T00:00:00Z", "2026-13-01T00:00:00Z", "2026-12-05T10:60:00Z", "2026-12-05", "x", "", undefined]) assert.equal(G.moment(bad), "", bad)
  assert.equal(G.reach([{ updatedAt: "2026-12-05T10:00:00Z" }, { updatedAt: "2026-12-05T10:59:59Z" }]), "2026-12-05T11:00:00Z")
  assert.equal(G.reach([]), "")
})

// ---- layout.connection headline (44c) ----

test("wifi headline: the connected network, its state in words, nothing connected", () => {
  const list = [net("Cafe", 50), net("Home", 82, { known: true, active: true })]
  assert.equal(S.activeNetwork(list).ssid, "Home")
  assert.equal(S.activeNetwork([net("Cafe", 50)]), null)
  assert.deepEqual(plain(W.headlineState(list[1], null)), { lead: "", strong: "Strong", tail: ", connected", error: false, busy: false, buttons: true, login: false })
  assert.equal(W.headlineState(net("Mid", 50, { active: true }), null).strong, "Fair")
  assert.equal(W.headlineState(net("Low", 20, { active: true }), null).strong, "Weak")
  assert.deepEqual(plain(W.headlineState(null, null)), { lead: "", strong: "", tail: "", error: false, busy: false, buttons: false, login: false })
})

test("wifi headline: busy and failed take the state line; a portal asks for the login", () => {
  const home = net("Home", 82, { known: true, active: true })
  const busy = plain(W.headlineState(home, { busy: "disconnect" }))
  assert.deepEqual([busy.lead, busy.busy, busy.buttons], ["disconnecting…", true, true])
  const failed = plain(W.headlineState(home, { error: "couldn't connect" }))
  assert.deepEqual([failed.lead, failed.error], ["couldn't connect", true])
  const portal = plain(W.headlineState(net("Hotel", 70, { active: true, portal: true }), null))
  assert.deepEqual([portal.tail, portal.login], [", sign-in needed", true])
})

test("bluetooth headline: the one playing audio, else the last that connected", () => {
  const a = dev("A", { address: "AA:BB:CC:00:00:01", paired: true, connected: true })
  const b = dev("B", { address: "AA:BB:CC:00:00:02", paired: true, connected: true })
  const c = dev("C", { address: "AA:BB:CC:00:00:03", paired: true, connected: true })
  const outputs = [{ id: "test.sink.speakers", default: false }, { id: "bluez_output.AA_BB_CC_00_00_02.1", default: true }]
  assert.equal(B.playingAddress(outputs, [a, b, c]), "AA:BB:CC:00:00:02")
  assert.equal(B.playingAddress([{ id: "test.sink.speakers", default: true }], [a, b]), "")
  assert.equal(B.playingAddress([{ id: "bluez_output.AA_BB_CC_00_00_09.1", default: true }], [a, b]), "")
  assert.equal(B.pickHeadline([a, b, c], "AA:BB:CC:00:00:02", []).name, "B")
  assert.equal(B.pickHeadline([a, b, c], "", ["AA:BB:CC:00:00:03", "AA:BB:CC:00:00:01", "AA:BB:CC:00:00:02"]).name, "B")
  assert.equal(B.pickHeadline([a, b], "", []).name, "B")
  assert.equal(B.pickHeadline([], "", []), null)
})

test("bluetooth headline: the connection order keeps those still connected, new ones last", () => {
  assert.deepEqual(plain(B.trackOrder([], ["x", "y"])), ["x", "y"])
  assert.deepEqual(plain(B.trackOrder(["x", "y"], ["y", "z"])), ["y", "z"])
  assert.deepEqual(plain(B.trackOrder(["y", "x"], ["x", "y", "w"])), ["y", "x", "w"])
})

test("bluetooth headline: the state line", () => {
  const d = dev("Pods", { paired: true, connected: true, battery: 70 })
  assert.deepEqual(plain(B.headlineState(d, true, null, true)), { lead: "Playing audio, ", strong: "70%", tail: " battery", error: false, busy: false, buttons: true })
  assert.deepEqual(plain(B.headlineState(Object.assign({}, d, { battery: null }), false, null, true)), { lead: "Connected", strong: "", tail: "", error: false, busy: false, buttons: true })
  assert.equal(B.headlineState(d, false, { busy: "disconnect" }, true).lead, "disconnecting…")
  assert.equal(B.headlineState(null, false, null, true).lead, "")
})

// ---- 44c2: the headline never says "Not connected" ----
// Cause (44c): the panels load in a chain, power / radio first and the list after. `on` turned
// true when the first answer came and the headline was drawn then, with the list still empty:
// "Not connected" flashed (Bluetooth) or stayed while the search ran (Wi-Fi).

test("headline: nothing is drawn until the first list arrived, even with the power already on (the old gap)", () => {
  const dev = { name: "Buds", address: "AA:BB:CC:00:00:01", paired: true, connected: true }
  const cur = B.pickHeadline(B.sections([dev], true, false).connected, "", [])
  // after the power answer, before the list: loaded false, no devices yet
  assert.equal(B.headlineShown(false, true, B.pickHeadline([], "", [])), false)
  // the list arrived: the block is born with the connected device
  assert.equal(B.headlineShown(true, true, cur), true)
  assert.equal(B.emptyShown(false, 0), false)
  assert.equal(B.emptyShown(true, 0), true)
})

test("headline: nothing connected, no block (Bluetooth and Wi-Fi); off, no block", () => {
  assert.equal(B.headlineShown(true, true, null), false)
  assert.equal(S.headlineShown(true, S.activeNetwork([net("Cafe", 60, {})])), false)
  assert.equal(S.headlineShown(false, net("Home", 80, { active: true })), false)
})

test("wifi headline: the connected network is there with no list at all, and goes when it drops (47a)", () => {
  const live = { ssid: "Home", signal: 80, security: "WPA2", known: true }
  assert.equal(S.headlineShown(true, S.activeNetwork(S.merge([], live, false))), true)
  assert.equal(S.headlineShown(true, S.activeNetwork(S.merge([net("Home", 80, { active: true })], null, false))), false)
})
