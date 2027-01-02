#!/usr/bin/env node
// The fake system behind tests/fake-bin/ (docs/agents/system.md, "Fake system"): nmcli,
// rfkill, bluetoothctl, wpctl, pactl, powerprofilesctl, upower, timedatectl, xdg-mime and
// xdg-settings (and pacman, paru, yay, chwd, loginctl, sudo, systemctl, gsettings,
// dconf for install.sh; fzf, gum, fwupdmgr, curl for the installers), only as much of each as bin/nagi uses. Each call reads and writes one
// state file and appends itself to a log; nothing here touches the real system.
//   NAGI_FAKE_SYSTEM   the folder (default $XDG_RUNTIME_DIR/nagi-dev/fake-system):
//                      state.json (made from the seed below when missing), calls.log
//                      (one JSON line per call: { tool, args }; stdin is never logged)
// Failures to try: state.denied = ["timedatectl", "powerprofilesctl", …] → "Access denied"
// (as polkit); state.wifi.passwords[ssid] is what a secured network takes (seed: nagitest).
// Slow on purpose (milliseconds, in the state): wifi.scanMs (`device wifi list --rescan yes`),
// a device's connectMs, wifi.listMs (every `device wifi list`, slow load), wifi.slowMs (every nmcli call) and bluetooth.listMs (`devices`), bluetooth.pairMs (after the code is confirmed). A device's
// connectFails: its connect fails with that reason (after connectMs). bluetoothctl's
// `--timeout N scan on` adds bluetooth.nearby to the devices after 1 s and lasts N s (SIGTERM
// ends it; calls.log gets { tool, event: "scan ended", by }). bluetoothctl with no argument is
// its interactive mode: commands on stdin, each logged as { tool, args }; a device with a
// passkey asks "Confirm passkey N (yes/no)".
import fs from "node:fs"
import { spawn, spawnSync } from "node:child_process"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const dir = process.env.NAGI_FAKE_SYSTEM
  || path.join(process.env.XDG_RUNTIME_DIR || "/tmp", "nagi-dev", "fake-system")
const stateFile = path.join(dir, "state.json")
const [tool, ...args] = process.argv.slice(2)

const SEED = {
  denied: [],
  // the extra applets (36a). docker.daemon false: stopped; <tool>.fail: that tool's
  // actions (status too for gh and tailscale) fail with that message
  docker: {
    daemon: true,
    containers: [
      { name: "postgres", image: "postgres:17", running: true, status: "Up 2 hours", ports: "0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp" },
      { name: "redis", image: "redis:8", running: true, status: "Up 2 hours", ports: "0.0.0.0:6379->6379/tcp" },
      { name: "test-api", image: "test-api:dev", running: true, status: "Up 14 minutes", ports: "0.0.0.0:3000->3000/tcp" },
      { name: "mailpit", image: "axllent/mailpit", running: false, status: "Exited (0) 2 days ago", ports: "" },
    ],
  },
  tailscale: {
    state: "Running", self: { name: "nagi-test", ip: "100.64.0.1" }, exitNode: "",
    peers: [
      { name: "test-mini", ip: "100.64.0.2", online: true, exitOption: true, lastSeen: "" },
      { name: "test-box", ip: "100.64.0.3", online: false, exitOption: false, lastSeen: "2026-01-01T10:00:00Z" },
    ],
  },
  // gh.fail: every call fails with that message; gh.failOnly: { review | notifications | mine |
  // issues | mark: message }, only that one. gh.markMs: how long marking takes. A notification's `at` (ISO) wins over hoursAgo
  gh: {
    signedIn: true, fail: "", failOnly: {},
    review: [{ title: "feat: applet contract", number: 41, repo: "nagi", hoursAgo: 2 }],
    notifications: [
      { id: "1001", title: "Retry policy for webhooks", repo: "signal-worker", type: "PullRequest", number: 38, reason: "mention", unread: true, hoursAgo: 1 },
      { id: "1002", title: "CI failed on main", repo: "nagi", type: "CheckSuite", reason: "ci_activity", unread: true, hoursAgo: 3 },
      { id: "1003", title: "Add cursor pagination", repo: "nebula-api", type: "PullRequest", number: 7, reason: "comment", unread: true, hoursAgo: 26 },
      { id: "1004", title: "An old one, read", repo: "nagi", type: "Issue", number: 5, reason: "subscribed", unread: false, hoursAgo: 30 },
    ],
    mine: [
      { title: "fix: polkit focus ring", number: 40, repo: "nagi", draft: false, checks: "FAILURE" },
      { title: "feat: add a version command", number: 19, repo: "taildropper", draft: false, checks: "SUCCESS" },
      { title: "chore: drop old leftovers", number: 12, repo: "dotfiles", draft: true, checks: "" },
    ],
    issues: [{ title: "Expose delivery latency", number: 88, repo: "signal-worker", hoursAgo: 6 }],
  },
  disks: [
    { drive: "sdz", model: "Test Stick", parts: [{ name: "sdz1", label: "TESTSTICK", fstype: "vfat", size: 32000000000, mountpoint: "/run/media/test/TESTSTICK", fsavail: 12000000000 }] },
    { drive: "sdy", model: "Test Disk", parts: [{ name: "sdy1", label: "Backup HD", fstype: "ext4", size: 1000000000000, mountpoint: null, fsavail: null }] },
  ],
  wifi: {
    radio: true, device: "wlan0", active: "Nagi Home",
    networks: [
      { ssid: "Nagi Home", signal: 82, security: "WPA2" },
      { ssid: "Nagi Cafe", signal: 54, security: "" },
      { ssid: "Nagi Office", signal: 40, security: "WPA2 WPA3" },
      { ssid: "Nagi Lab", signal: 22, security: "WPA3" },
    ],
    saved: [
      { uuid: "11111111-1111-4111-8111-111111111111", name: "Nagi Home", ssid: "Nagi Home", keyMgmt: "wpa-psk" },
      { uuid: "44444444-4444-4444-8444-444444444444", name: "Nagi Hotspot", ssid: "Nagi Hotspot", keyMgmt: "wpa-psk" },
    ],
    passwords: { "Nagi Office": "nagitest", "Nagi Lab": "nagitest" },
    scanMs: 1500,
    ip: { address: "10.0.0.23/24", gateway: "10.0.0.1", dns: ["10.0.0.1", "9.9.9.9"] },
  },
  wired: { device: "enp1s0", connected: false },
  rfkill: { wlan: false, bluetooth: false },
  bluetooth: {
    adapter: { name: "nagi-test", address: "00:11:22:33:44:55" },
    powered: true, discoverable: false,
    devices: [
      { address: "AA:BB:CC:00:00:01", name: "Test Headphones", icon: "audio-headphones", paired: true, trusted: true, connected: true, battery: 80 },
      { address: "AA:BB:CC:00:00:02", name: "Test Mouse", icon: "input-mouse", paired: true, trusted: true, connected: false, battery: null, connectMs: 2500 },
      { address: "AA:BB:CC:00:00:03", name: "Test Speaker", icon: "audio-card", paired: false, trusted: false, connected: false, battery: null, passkey: "482913" },
    ],
    // found by a scan
    nearby: [
      // pairs, but its connection fails
      { address: "AA:BB:CC:00:00:04", name: "Test Phone", icon: "phone", connectFails: "org.bluez.Error.Failed br-connection-profile-unavailable" },
      { address: "AA:BB:CC:00:00:05", name: null, icon: "" },
    ],
    pairMs: 4000,
  },
  audio: {
    sinks: [
      { name: "test.sink.speakers", description: "Test Speakers", volume: 0.5, mute: false },
      { name: "test.sink.hdmi", description: "Test HDMI Output", volume: 0.8, mute: false },
    ],
    sources: [
      { name: "test.source.mic", description: "Test Microphone", volume: 0.7, mute: false },
      { name: "test.sink.speakers.monitor", description: "Monitor of Test Speakers", volume: 1, mute: false, monitorOf: "test.sink.speakers" },
    ],
    defaultSink: "test.sink.speakers", defaultSource: "test.source.mic",
  },
  power: { profiles: ["performance", "balanced", "power-saver"], active: "balanced" },
  battery: { present: true, percentage: 76, state: "discharging", timeToEmpty: "3.4 hours", timeToFull: "", capacity: 91.3 },
  time: { timezone: "Europe/Lisbon", zones: ["America/New_York", "America/Sao_Paulo", "Asia/Tokyo", "Europe/Berlin", "Europe/Lisbon", "UTC"] },
  mime: { defaults: { "text/plain": "test-editor.desktop", "inode/directory": "test-files.desktop" }, browser: "test-browser.desktop" },
}

fs.mkdirSync(dir, { recursive: true })
fs.appendFileSync(path.join(dir, "calls.log"), JSON.stringify({ tool, args }) + "\n")
const load = () => { try { return JSON.parse(fs.readFileSync(stateFile, "utf8")) } catch (e) { return JSON.parse(JSON.stringify(SEED)) } }
let st = load()
for (const k of ["docker", "tailscale", "gh", "disks"]) if (st[k] === undefined) st[k] = JSON.parse(JSON.stringify(SEED[k]))
const sleep = ms => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) }
const logEvent = o => fs.appendFileSync(path.join(dir, "calls.log"), JSON.stringify(Object.assign({ tool }, o)) + "\n")
const save = () => {
  // calls run together (`nagi wifi list`): a temp file each
  const tmp = stateFile + "." + process.pid + ".tmp"
  fs.writeFileSync(tmp, JSON.stringify(st, null, 2))
  fs.renameSync(tmp, stateFile)
}
if (!fs.existsSync(stateFile)) save()
const out = s => process.stdout.write(s + (s.endsWith("\n") || s === "" ? "" : "\n"))
function die(msg, code) {
  process.stderr.write(msg + "\n")
  process.exit(code || 1)
}
const stdin = () => { try { return fs.readFileSync(0, "utf8") } catch (e) { return "" } }
const denied = () => (st.denied || []).indexOf(tool) >= 0
const esc = s => String(s).replace(/\\/g, "\\\\").replace(/:/g, "\\:")
const is = (...want) => want.every((w, i) => args[i] === w)

// ── nmcli ───────────────────────────────────────────────────────────────

function nmcli() {
  const w = st.wifi
  sleep(w.slowMs || 0)
  if (is("networking", "connectivity")) return out(st.connectivity || "full")
  const radioOn = () => w.radio && !st.rfkill.wlan
  const wifiState = () => radioOn() ? (w.active ? "connected" : "disconnected") : "unavailable"
  const savedBy = (how, v) => w.saved.find(c => (how === "uuid" ? c.uuid : c.name) === v)
  const activate = (ssid, secret) => {
    if (!radioOn()) die("Error: Connection activation failed: No suitable device found for this connection.", 4)
    const net = w.networks.find(n => n.ssid === ssid)
    if (!net) die("Error: Connection activation failed: The Wi-Fi network could not be found.", 4)
    const want = w.passwords[ssid]
    if (net.security && want !== undefined) {
      const m = /^802-11-wireless-security\.psk:(.*)$/m.exec(secret || "")
      if (!m || m[1] !== want) die("Error: Connection activation failed: Secrets were required, but not provided.", 4)
    }
    w.active = ssid
    save()
    out("Connection successfully activated (D-Bus active path: /org/freedesktop/NetworkManager/ActiveConnection/7)")
  }
  if (is("radio", "wifi")) {
    if (args.length === 2) return out(w.radio ? "enabled" : "disabled")
    w.radio = args[2] === "on"
    if (!w.radio) w.active = ""
    return save()
  }
  if (is("-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device")) {
    out([w.device, "wifi", wifiState(), esc(w.active || "")].join(":"))
    out([st.wired.device, "ethernet", st.wired.connected ? "connected" : "unavailable", st.wired.connected ? "Wired connection 1" : ""].join(":"))
    return out("lo:loopback:connected (externally):lo")
  }
  if (is("-t", "-f", "UUID,NAME,TYPE", "connection", "show")) {
    for (const c of w.saved) out([c.uuid, esc(c.name), "802-11-wireless"].join(":"))
    return out("22222222-2222-4222-8222-222222222222:lo:loopback")
  }
  if (is("-g", "802-11-wireless.ssid", "connection", "show")) {
    const c = savedBy(args[4], args[5])
    if (!c) die("Error: " + args[5] + " - no such connection profile.", 10)
    return out(c.ssid)
  }
  // several profiles in one call: "uuid <u> uuid <u>…", a block for each, a blank line between
  if (is("-t", "-f", "connection.uuid,802-11-wireless.ssid,802-11-wireless-security.key-mgmt", "connection", "show")) {
    const list = args.slice(5).filter((_, i) => i % 2 === 1).map(u => savedBy("uuid", u) || die("Error: " + u + " - no such connection profile.", 10))
    return out(list.map(c => ["connection.uuid:" + c.uuid, "802-11-wireless.ssid:" + c.ssid]
      .concat(c.keyMgmt ? ["802-11-wireless-security.key-mgmt:" + c.keyMgmt] : []).join("\n")).join("\n\n"))
  }
  if (is("-t", "-f", "GENERAL.TYPE,IP4.ADDRESS", "device", "show"))
    return out([["GENERAL.TYPE:wifi"].concat(w.active && radioOn() ? ["IP4.ADDRESS[1]:" + w.ip.address] : []), ["GENERAL.TYPE:ethernet"], ["GENERAL.TYPE:loopback", "IP4.ADDRESS[1]:127.0.0.1/8"]]
      .map(b => b.join("\n")).join("\n\n"))
  if (is("-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list")) {
    if (!radioOn()) return
    sleep(w.listMs || 0)
    if (is("-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list", "--rescan", "yes")) sleep(w.scanMs || 0)
    for (const n of w.networks) out([n.ssid === w.active ? "*" : " ", esc(n.ssid), n.signal, n.security || "--"].join(":"))
    return
  }
  if (is("-g", "IP4.ADDRESS,IP4.GATEWAY,IP4.DNS", "device", "show")) {
    if (args[4] === w.device && w.active) return out([w.ip.address, w.ip.gateway, w.ip.dns.join(" | ")].join("\n"))
    if (args[4] === st.wired.device && st.wired.connected) return out(["192.168.50.5/24", "192.168.50.1", "192.168.50.1"].join("\n"))
    return out("\n\n")
  }
  // as NetworkManager: connecting to a network saves a profile for it
  if (is("device", "wifi", "connect")) {
    if (!w.saved.some(c => c.ssid === args[3]) && w.networks.some(n => n.ssid === args[3]))
      w.saved.push({ uuid: "55555555-5555-4555-8555-" + String(Date.now()).slice(-12).padStart(12, "0"), name: args[3], ssid: args[3], keyMgmt: "" })
    return activate(args[3], "")
  }
  if (is("connection", "up")) {
    const c = savedBy(args[2], args[3])
    if (!c) die("Error: unknown connection '" + args[3] + "'.", 10)
    return activate(c.ssid, args.indexOf("passwd-file") >= 0 ? stdin() : "")
  }
  if (is("connection", "add")) {
    const opt = k => args[args.indexOf(k) + 1]
    const c = { uuid: "33333333-3333-4333-8333-" + String(Date.now()).slice(-12).padStart(12, "0"), name: opt("con-name"), ssid: opt("ssid") }
    w.saved.push(c)
    save()
    return out("Connection '" + c.name + "' (" + c.uuid + ") successfully added.")
  }
  if (is("connection", "delete")) {
    const c = savedBy(args[2], args[3])
    if (!c) die("Error: unknown connection '" + args[3] + "'.", 10)
    w.saved = w.saved.filter(x => x !== c)
    if (w.active === c.ssid) w.active = ""
    save()
    return out("Connection '" + c.name + "' (" + c.uuid + ") successfully deleted.")
  }
  if (is("device", "disconnect")) {
    if (args[2] !== w.device) die("Error: Device '" + args[2] + "' not found.", 10)
    w.active = ""
    save()
    return out("Device '" + w.device + "' successfully disconnected.")
  }
  die("fake nmcli: not faked: " + args.join(" "), 2)
}

// ── rfkill ──────────────────────────────────────────────────────────────

function rfkill() {
  const r = st.rfkill
  const row = (id, type, device, blocked) => ({ id, type, device, soft: blocked ? "blocked" : "unblocked", hard: "unblocked" })
  if (is("-J")) return out(JSON.stringify({ "": [row(0, "wlan", "phy0", r.wlan), row(1, "bluetooth", "hci0", r.bluetooth)] }))
  if ((is("block") || is("unblock")) && args.length === 2) {
    if (denied()) die("rfkill: cannot open /dev/rfkill: Permission denied")
    const on = args[0] === "block"
    if (args[1] === "all" || args[1] === "wlan" || args[1] === "wifi") r.wlan = on
    if (args[1] === "all" || args[1] === "bluetooth") r.bluetooth = on
    if (r.wlan) st.wifi.active = ""
    if (r.bluetooth) { st.bluetooth.powered = false; for (const d of st.bluetooth.devices) d.connected = false }
    return save()
  }
  // the kernel's event stream: a line whenever the state file changes (until killed)
  if (is("event")) return events("fake: idx 0 type 1 op 2 soft 0 hard 0")
  die("fake rfkill: not faked: " + args.join(" "), 2)
}

// ── bluetoothctl ────────────────────────────────────────────────────────

function bluetoothctl() {
  const b = st.bluetooth
  const yes = v => v ? "yes" : "no"
  if (!b.adapter || b.stopped) return out("No default controller available")
  if (args.length === 0) return btInteractive()
  if (args[0] === "--timeout" && is("--timeout", args[1], "scan", "on")) return btScan(Number(args[1]) || 10)
  const dev = () => b.devices.find(d => d.address.toUpperCase() === String(args[1]).toUpperCase())
  if (is("show")) {
    return out(["Controller " + b.adapter.address + " (public)", "\tName: " + b.adapter.name, "\tAlias: " + b.adapter.name,
      "\tPowered: " + yes(b.powered), "\tDiscoverable: " + yes(b.discoverable), "\tPairable: yes"].join("\n"))
  }
  if ((is("power") || is("discoverable")) && args.length === 2) {
    if (args[0] === "power" && args[1] === "on" && st.rfkill.bluetooth) return out("Failed to set power on: org.bluez.Error.Blocked")
    if (args[0] === "power") {
      b.powered = args[1] === "on"
      if (!b.powered) { b.discoverable = false; for (const d of b.devices) d.connected = false }
    } else {
      if (!b.powered) return out("Failed to set discoverable on: org.bluez.Error.NotReady")
      b.discoverable = args[1] === "on"
    }
    save()
    return out("Changing " + args[0] + " " + args[1] + " succeeded")
  }
  if (is("devices")) {
    sleep(b.listMs || 0)
    for (const d of b.devices) out("Device " + d.address + " " + (d.name || d.address.replace(/:/g, "-")))
    return
  }
  if (is("info")) {
    const d = dev()
    if (!d) return out("Device " + args[1] + " not available")
    // no name: no Name line, the alias is the address with dashes (as BlueZ)
    const lines = ["Device " + d.address + " (public)"].concat(d.name ? ["\tName: " + d.name] : [],
      ["\tAlias: " + (d.name || d.address.replace(/:/g, "-"))], d.icon ? ["\tIcon: " + d.icon] : [],
      ["\tPaired: " + yes(d.paired), "\tTrusted: " + yes(d.trusted), "\tConnected: " + yes(d.connected)])
    if (d.battery !== null) lines.push("\tBattery Percentage: 0x" + d.battery.toString(16).padStart(2, "0") + " (" + d.battery + ")")
    return out(lines.join("\n"))
  }
  if (["connect", "disconnect", "pair", "trust", "remove"].indexOf(args[0]) >= 0 && args.length === 2) {
    const d = dev()
    if (!d) return out("Device " + args[1] + " not available")
    if (!b.powered && args[0] !== "remove") return out("Failed to " + args[0] + ": org.bluez.Error.NotReady")
    if (args[0] === "connect") {
      sleep(d.connectMs || 0)
      if (d.connectFails) return out("Failed to connect: " + d.connectFails)
      st = load()
      const again = st.bluetooth.devices.find(x => x.address === d.address)
      if (!again) return out("Failed to connect: org.bluez.Error.Failed")
      again.connected = true
      again.paired = true
      save()
      return out("Connection successful")
    }
    if (args[0] === "disconnect") d.connected = false
    if (args[0] === "pair") d.paired = true
    if (args[0] === "trust") d.trusted = true
    if (args[0] === "remove") b.devices = b.devices.filter(x => x !== d)
    save()
    return out({ connect: "Connection successful", disconnect: "Successful disconnected", pair: "Pairing successful",
      trust: "Changing " + d.address + " trust succeeded", remove: "Device has been removed" }[args[0]])
  }
  die("fake bluetoothctl: not faked: " + args.join(" "), 2)
}

// `--timeout N scan on`: the nearby devices appear after 1 s; it lasts N s or until SIGTERM
function btScan(secs) {
  out("Discovery started")
  const end = by => { logEvent({ event: "scan ended", by }); process.exit(0) }
  process.on("SIGTERM", () => end("SIGTERM"))
  process.on("SIGINT", () => end("SIGINT"))
  setTimeout(() => {
    st = load()
    const b = st.bluetooth
    for (const n of b.nearby || [])
      if (!b.devices.some(d => d.address === n.address))
        b.devices.push(Object.assign({ paired: false, trusted: false, connected: false, battery: null }, n))
    save()
  }, 1000)
  setTimeout(() => end("timeout"), secs * 1000)
}

// bluetoothctl's interactive mode: a command per stdin line (default-agent, pair, yes, no,
// cancel-pairing, trust, quit); pair of a device with a passkey waits for "yes"
function btInteractive() {
  out("Agent registered")
  let pairing = null   // { address, timer }
  const find = a => st.bluetooth.devices.find(d => d.address.toUpperCase() === String(a).toUpperCase())
  const done = address => {
    pairing = null
    st = load()
    const d = find(address)
    if (!d) return out("Failed to pair: org.bluez.Error.Failed")
    d.paired = true
    save()
    out("Pairing successful")
  }
  let rest = ""
  const line = text => {
    const words = text.trim().split(/\s+/).filter(Boolean)
    if (words.length === 0) return
    fs.appendFileSync(path.join(dir, "calls.log"), JSON.stringify({ tool, args: words }) + "\n")
    st = load()
    const b = st.bluetooth
    const cmd = words[0]
    if (cmd === "default-agent") return out("Default agent request successful")
    if (cmd === "quit") process.exit(0)
    if (cmd === "pair") {
      const d = find(words[1])
      if (!d) return out("Device " + words[1] + " not available")
      if (!b.powered) return out("Failed to pair: org.bluez.Error.NotReady")
      out("Attempting to pair with " + d.address)
      if (!d.passkey) return done(d.address)
      pairing = { address: d.address, timer: null }
      return process.stdout.write("[agent] Confirm passkey " + d.passkey + " (yes/no): ")
    }
    if (cmd === "yes" && pairing && !pairing.timer) {
      const a = pairing.address
      pairing.timer = setTimeout(() => done(a), b.pairMs || 0)
      return
    }
    if (cmd === "no" && pairing) {
      clearTimeout(pairing.timer)
      pairing = null
      return out("Failed to pair: org.bluez.Error.AuthenticationRejected")
    }
    if (cmd === "cancel-pairing") {
      if (!pairing) return out("Failed to cancel pairing: org.bluez.Error.DoesNotExist")
      clearTimeout(pairing.timer)
      pairing = null
      out("Failed to pair: org.bluez.Error.AuthenticationCanceled")
      return out("Pairing canceled")
    }
    if (cmd === "connect") {
      const d = find(words[1])
      if (!d) return out("Device " + words[1] + " not available")
      out("Attempting to connect to " + d.address)
      setTimeout(() => {
        if (d.connectFails) return out("Failed to connect: " + d.connectFails)
        st = load()
        const again = find(d.address)
        if (!again) return out("Failed to connect: org.bluez.Error.Failed")
        again.connected = true
        save()
        out("Connection successful")
      }, d.connectMs || 0)
      return
    }
    if (cmd === "trust") {
      const d = find(words[1])
      if (!d) return out("Device " + words[1] + " not available")
      d.trusted = true
      save()
      return out("Changing " + d.address + " trust succeeded")
    }
    out("Invalid command in menu main: " + cmd)
  }
  process.stdin.setEncoding("utf8")
  process.stdin.on("data", d => {
    rest += d
    const lines = rest.split("\n")
    rest = lines.pop()
    for (const l of lines) line(l)
  })
  process.stdin.on("end", () => { if (!pairing) process.exit(0) })
}

// ── wpctl, pactl ────────────────────────────────────────────────────────

function audioDevice(id) {
  const a = st.audio
  if (id === "@DEFAULT_AUDIO_SINK@" || id === "@DEFAULT_SINK@") return a.sinks.find(s => s.name === a.defaultSink)
  if (id === "@DEFAULT_AUDIO_SOURCE@" || id === "@DEFAULT_SOURCE@") return a.sources.find(s => s.name === a.defaultSource)
  return a.sinks.concat(a.sources).find(s => s.name === id)
}

function wpctl() {
  const d = audioDevice(args[args.length - (args[0] === "get-volume" ? 1 : 2)])
  if (!d) die("Object not found", 1)
  if (is("get-volume")) return out("Volume: " + d.volume.toFixed(2) + (d.mute ? " [MUTED]" : ""))
  if (is("set-volume")) {
    const limit = args[1] === "-l" ? Number(args[2]) : Infinity
    const m = /^(\d+(?:\.\d+)?)%([+-]?)$/.exec(args[args.length - 1])
    if (!m) die("bad volume")
    const n = Number(m[1]) / 100
    let v = m[2] === "+" ? Math.min(d.volume + n, Math.max(limit, d.volume)) : m[2] === "-" ? Math.max(0, d.volume - n) : n
    d.volume = Math.round(v * 100) / 100
    return save()
  }
  if (is("set-mute")) {
    const w = args[2]
    d.mute = w === "toggle" ? !d.mute : w === "1"
    return save()
  }
  die("fake wpctl: not faked: " + args.join(" "), 2)
}

function pactl() {
  const a = st.audio
  const vol = v => ({ "front-left": { value: Math.round(v * 65536), value_percent: Math.round(v * 100) + "%", db: "0 dB" },
    "front-right": { value: Math.round(v * 65536), value_percent: Math.round(v * 100) + "%", db: "0 dB" } })
  if (is("-f", "json", "list", "sinks"))
    return out(JSON.stringify(a.sinks.map((s, i) => ({ index: 50 + i, state: "SUSPENDED", name: s.name, description: s.description, mute: s.mute, volume: vol(s.volume) }))))
  if (is("-f", "json", "list", "sources"))
    return out(JSON.stringify(a.sources.map((s, i) => ({ index: 70 + i, name: s.name, description: s.description, mute: s.mute, volume: vol(s.volume), monitor_of_sink: s.monitorOf || "n/a" }))))
  if (is("get-default-sink")) return out(a.defaultSink)
  if (is("get-default-source")) return out(a.defaultSource)
  if ((is("set-default-sink") || is("set-default-source")) && args.length === 2) {
    const list = args[0] === "set-default-sink" ? a.sinks : a.sources
    if (!list.some(s => s.name === args[1])) die("Failure: No such entity")
    if (args[0] === "set-default-sink") a.defaultSink = args[1]
    else a.defaultSource = args[1]
    return save()
  }
  die("fake pactl: not faked: " + args.join(" "), 2)
}

// ── powerprofilesctl, upower, timedatectl ───────────────────────────────

function powerprofilesctl() {
  const p = st.power
  if (is("get")) return out(p.active)
  if (is("list"))
    return out(p.profiles.map(n => (n === p.active ? "* " : "  ") + n + ":\n    CpuDriver:\tamd_pstate\n    PlatformDriver:\tplatform_profile\n").join("\n"))
  if (is("set") && args.length === 2) {
    if (denied()) die("Failed to communicate with power-profiles-daemon: GDBus.Error:org.freedesktop.DBus.Error.AccessDenied: Access denied")
    if (p.profiles.indexOf(args[1]) < 0) die("Profile '" + args[1] + "' not available")
    p.active = args[1]
    return save()
  }
  die("fake powerprofilesctl: not faked: " + args.join(" "), 2)
}

function upower() {
  const b = st.battery
  const bat = "/org/freedesktop/UPower/devices/battery_BAT0"
  if (is("-e")) return out((b.present ? bat + "\n" : "") + "/org/freedesktop/UPower/devices/line_power_AC\n/org/freedesktop/UPower/devices/DisplayDevice")
  if (is("-i", bat) && b.present) {
    const lines = ["  native-path:          BAT0", "  power supply:         yes", "  battery", "    present:             yes",
      "    state:               " + b.state, "    percentage:          " + b.percentage + "%"]
    if (b.timeToEmpty) lines.push("    time to empty:       " + b.timeToEmpty)
    if (b.timeToFull) lines.push("    time to full:        " + b.timeToFull)
    lines.push("    capacity:            " + b.capacity + "%")
    return out(lines.join("\n"))
  }
  die("fake upower: not faked: " + args.join(" "), 2)
}

function timedatectl() {
  const t = st.time
  if (is("show", "-p", "Timezone", "--value")) return out(t.timezone)
  if (is("list-timezones")) return out(t.zones.join("\n"))
  if (is("set-timezone") && args.length === 2) {
    if (denied()) die("Failed to set time zone: Access denied")
    if (t.zones.indexOf(args[1]) < 0) die("Failed to set time zone: Invalid or not installed time zone '" + args[1] + "'")
    t.timezone = args[1]
    return save()
  }
  die("fake timedatectl: not faked: " + args.join(" "), 2)
}

// ── xdg-mime, xdg-settings ──────────────────────────────────────────────

function xdgMime() {
  const m = st.mime
  if (is("query", "default") && args.length === 3) return out(m.defaults[args[2]] || "")
  if (is("default") && args.length >= 3) {
    for (const t of args.slice(2)) m.defaults[t] = args[1]
    return save()
  }
  die("fake xdg-mime: not faked: " + args.join(" "), 2)
}

function xdgSettings() {
  const m = st.mime
  if (is("get", "default-web-browser")) return out(m.browser || "")
  if (is("set", "default-web-browser") && args.length === 3) {
    m.browser = args[2]
    for (const t of ["x-scheme-handler/http", "x-scheme-handler/https", "text/html"]) m.defaults[t] = args[2]
    return save()
  }
  die("fake xdg-settings: not faked: " + args.join(" "), 2)
}

// gsettings set <schema> <key> <value>, dconf read <path>: state.dconf, path → value
function gsettings() {
  if (args[0] === "get" && args.length === 3) {
    const v = (st.dconf || {})["/" + args[1].replace(/\./g, "/") + "/" + args[2]]
    return out(v || "''")
  }
  if (args[0] !== "set") die("fake gsettings: not faked: " + args.join(" "), 2)
  const keys = st.dconf || (st.dconf = {})
  keys["/" + args[1].replace(/\./g, "/") + "/" + args[2]] = "'" + args[3] + "'"
  return save()
}

function dconf() {
  if (args[0] !== "read") die("fake dconf: not faked: " + args.join(" "), 2)
  const v = (st.dconf || {})[args[1]]
  if (v) out(v)
}

// ── pacman, paru, yay, sudo, systemctl (install.sh, nagi doctor, nagi shell) ─
// Only records and keeps the fake state: nothing is installed, enabled or run.

// -Q, -Qua, -Syu (nagi-update): state.versions (name → version), state.updates.repo / .aur
// ("name old -> new" lines), state.syuFails, state.aurFails
//
// The installers (nagi install / remove / update aur) read st.pkgdb (PKGDB below when missing):
//   sync   the repositories, in pacman's order: { repo, name, version, size, deps, conflicts }
//   aur    { name, version, votes, deps, make, conflicts, buildFails }
//   installed   name → { version, size, deps, explicit, aur, provides }
//   sync and aur: desktop { id, name, mime, categories, exec }: the entry it installs, in the first of
//   $NAGI_APP_DIRS (gone with the package; its owner is the package)
//   any of them: desc, url, optional (lines "name: what for"), info (more or other fields of -Si / -Qi, whole lines)
//   owners file → package (else: the installed package named as the program)
// Failures: a package's fails (what pacman says on stderr), st.offline, st.pkgLocked,
// st.aurListMs (the AUR's list takes that long), st.aurCut ("error", "quiet", "line": cut, and how it ends),
// st.togetherFails (a transaction of several), st.syuConflict (-Syu with --noconfirm), st.sudoDenied
const PKGDB = {
  sync: [
    { repo: "cachyos", name: "btop", version: "1.4.5-1.1", size: 700000, deps: [] },
    { repo: "cachyos", name: "lazygit", version: "0.55.1-1", size: 6100000, deps: ["git"] },
    { repo: "core", name: "git", version: "2.52.0-1", size: 7000000, deps: ["perl-error"] },
    { repo: "extra", name: "btop", version: "1.4.5-1", size: 700000, deps: [] },
    { repo: "extra", name: "perl-error", version: "0.17030-1", size: 20000, deps: [] },
    { repo: "extra", name: "fastfetch", version: "2.56.0-1", size: 1500000, deps: [] },
    { repo: "extra", name: "helix", version: "25.07-2", size: 19000000, deps: [] },
    { repo: "extra", name: "vlc", version: "3.0.21-30", size: 15000000, deps: ["vlc-libs"] },
    { repo: "extra", name: "vlc-libs", version: "3.0.21-30", size: 12000000, deps: [] },
    { repo: "extra", name: "yazi", version: "25.12-1", size: 8000000, deps: [] },
  ],
  aur: [
    { name: "nagi-test-tool", version: "1.2.0-1", votes: 41, deps: ["git"], make: ["go"] },
    { name: "zen-browser-bin", version: "1.18-1", votes: 512, deps: ["gtk3"], make: [] },
    { name: "test-font-git", version: "r12.abc-1", votes: 3, deps: [], make: [] },
  ],
  installed: {
    base: { version: "3-2", size: 0, deps: ["filesystem"], explicit: true },
    filesystem: { version: "2025.10-1", size: 40000, deps: [] },
    hyprland: { version: "0.57.2-1", size: 9000000, deps: [], explicit: true },
    "linux-test": { version: "7.3-1", size: 150000000, deps: [], explicit: true },
    limine: { version: "10-1", size: 3000000, deps: [], explicit: true },
    yay: { version: "12.5-1", size: 9000000, deps: [], explicit: true },
    fastfetch: { version: "2.56.0-1", size: 1500000, deps: ["yyjson"], explicit: true },
    yyjson: { version: "0.12-1", size: 300000, deps: [] },
    "zen-browser-bin": { version: "1.17-1", size: 260000000, deps: [], explicit: true, aur: true },
    "nagi-test-tool": { version: "1.1.0-1", size: 9000000, deps: [], explicit: true, aur: true },
  },
}

// a package that is a shell (shell: "/usr/bin/fish"): its file and its line in /etc/shells, only under a test's
// $NAGI_SYSROOT
function shellOf(db, name) {
  const file = db.sync.find(p => p.name === name)?.shell, root = process.env.NAGI_SYSROOT
  if (!file || !root) return
  fs.mkdirSync(path.dirname(root + file), { recursive: true })
  fs.mkdirSync(root + "/etc", { recursive: true })
  fs.writeFileSync(root + file, "", { mode: 0o755 })
  fs.appendFileSync(root + "/etc/shells", file.replace("/usr", "") + "\n" + file + "\n")
  ;(db.owners || (db.owners = {}))[file] = name
}

// the desktop entry of a package that comes or goes: only in a test's folder
function desktopOf(db, name, comes) {
  const d = [...db.sync, ...db.aur].find(p => p.name === name)?.desktop
  const dir = (process.env.NAGI_APP_DIRS || "").split(":")[0]
  if (!d || !dir || dir === fileURLToPath(new URL("fake-apps", import.meta.url))) return
  const file = path.join(dir, "applications", d.id)
  if (!comes) return fs.rmSync(file, { force: true })
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, "[Desktop Entry]\nType=Application\nName=" + d.name + "\nExec=" + (d.exec || name) + " %U\nMimeType=" + (d.mime || []).map(m => m + ";").join("")
    + "\nCategories=" + (d.categories || "") + "\n")
  ;(db.owners || (db.owners = {}))[file] = name
}

function packageDb() {
  const db = st.pkgdb || (st.pkgdb = structuredClone(PKGDB))
  const inst = db.installed
  const letters = args[0].slice(0, 2)
  const flags = args[0].slice(2) + args.filter(a => /^-[a-z]+$/.test(a)).join("")
  const dashes = args.indexOf("--")
  const aur = tool !== "pacman"
  const names = (dashes >= 0 ? args.slice(dashes + 1) : args.slice(1).filter((a, i, all) => a[0] !== "-" && !/^--(answer|print-format|color)/.test(all[i - 1] || "")))
  const err = (text, code = 1) => { save(); console.error(text); process.exit(code) }
  const find = n => db.sync.find(p => p.name === n && (!p.repoOnly))
  const has = n => inst[n] || Object.values(inst).some(p => (p.provides || []).includes(n)) || (st.packages || []).includes(n)
  const byName = n => inst[n] ? n : Object.keys(inst).find(k => (inst[k].provides || []).includes(n))
  const format = args[args.indexOf("--print-format") + 1]
  const print = (p, size) => out(format.replace("%r", p.repo || "").replace("%n", p.name).replace("%v", p.version).replace("%s", String(size)))
  const printing = args.includes("--print-format") || args.includes("--print")

  const joined = names => (names || []).join("  ") || "None"
  const mib = bytes => (bytes / 1048576).toFixed(2) + " MiB"
  const info = (p, fields, width) => [...fields.filter(([k]) => !(p.info || []).some(l => l.startsWith(k + " "))).map(([k, v]) => k.padEnd(width) + ": " + v), ...(p.info || []), ""].join("\n")
  if (letters === "-Q") {
    if (flags.includes("o")) {
      const own = (db.owners || {})[names[0]] || byName(path.basename(names[0]))
      return own ? out(own) : err("error: No package owns " + names[0])
    }
    if (names.length) {
      let bad = 0
      for (const n of names) {
        const k = byName(n)
        if (!k) { console.error("error: package '" + n + "' was not found"); bad = 1; continue }
        const p = inst[k], by = Object.keys(inst).filter(x => (inst[x].deps || []).includes(k))
        out(flags.includes("q") ? k : flags.includes("i") ? info(p, [["Installed From", p.aur ? "local" : "extra"], ["Name", k], ["Version", p.version], ["Description", p.desc || "A test package"], ["URL", p.url || "None"],
          ["Depends On", joined(p.deps)], ["Optional Deps", (p.optional || []).join("\n                  ") || "None"], ["Required By", joined(by)], ["Installed Size", mib(p.size)], ["Install Date", "Fri Dec  4 23:41:51 2026"]], 16)
          : k + " " + p.version)
      }
      process.exit(bad)
    }
    const list = Object.keys(inst).sort().filter(n => (!flags.includes("m") || inst[n].aur) && (!flags.includes("n") || !inst[n].aur) && (!flags.includes("e") || inst[n].explicit))
    return out(list.map(n => flags.includes("q") ? n : n + " " + inst[n].version).join("\n"))
  }

  if (letters === "-R") {
    // refused by the real one (7.1) before anything else
    if (args.includes("--needed")) err("error: invalid option '--needed'")
    if (flags.includes("n") && printing) err("error: invalid option: '--nosave' and '--print' may not be used together")
    const go = new Set()
    for (const n of names) if (!inst[n]) err("error: target not found: " + n); else go.add(n)
    for (let more = true; more;) {
      more = false
      for (const n of [...go]) for (const d of inst[n].deps || []) {
        if (go.has(d) || !inst[d] || inst[d].explicit) continue
        if (Object.keys(inst).some(k => !go.has(k) && (inst[k].deps || []).includes(d))) continue
        go.add(d); more = true
      }
    }
    for (const n of go) for (const k of Object.keys(inst)) if (!go.has(k) && (inst[k].deps || []).includes(n)) {
      out(":: removing " + n + " breaks dependency '" + n + "' required by " + k)
      err("error: failed to prepare transaction (could not satisfy dependencies)")
    }
    if (printing) return [...go].forEach(n => print({ name: n, version: inst[n].version }, inst[n].size))
    if (st.pkgLocked) err("error: failed to init transaction (unable to lock database)")
    if (!args.includes("--noconfirm")) logEvent({ event: "asked" })
    for (const n of go) { delete inst[n]; desktopOf(db, n, false) }
    return save()
  }

  if (letters === "-G") return out("# Maintainer: test\npkgname=" + names[0] + "\nbuild() { make; }")
  if (letters === "-S" && flags.includes("l")) {
    if (aur && flags.includes("a")) {
      if (st.offline) err("Get \"https://aur.archlinux.org/packages.gz\": dial tcp: lookup aur.archlinux.org: no such host")
      const names = db.aur.map(p => p.name).join("\n") + "\n"
      if (st.aurListMs) logEvent({ event: "aur list", pid: process.pid })
      sleep(st.aurListMs || 0)
      // a download cut in the middle: a part of it, ending badly, or well ("quiet")
      if (st.aurCut) {
        fs.writeSync(1, names.slice(0, st.aurCut === "line" ? names.indexOf("\n") + 1 : names.length - 4))
        return st.aurCut === "error" ? err("unexpected EOF") : undefined
      }
      return out(names.trimEnd())
    }
    return out(db.sync.map(p => [p.repo, p.name, p.version, inst[p.name] ? "[installed]" : ""].join(" ").trim()).join("\n"))
  }
  if (letters === "-S" && flags.includes("i")) {
    let bad = 0
    if (aur && st.offline) err("Post \"https://aur.archlinux.org/rpc\": dial tcp: lookup aur.archlinux.org: no such host")
    for (const full of names) {
      const n = full.split("/").pop()
      const p = aur ? db.aur.find(x => x.name === n) : find(n)
      if (!p) { console.error(aur ? " -> No AUR package found for " + n : "error: package '" + n + "' was not found"); bad = 1; continue }
      out(aur
        ? info(p, [["Repository", "aur"], ["Name", n], ["Version", p.version], ["Description", p.desc || "A test package"], ["URL", p.url || "None"], ["Depends On", joined(p.deps)], ["Make Deps", joined(p.make)],
          ["Last Modified", "Sat 05 Dec 2026 09:11:30 AM -03"], ["Maintainer", "tester"], ["Votes", p.votes], ["Out-of-date", "No"]], 30)
        : info(p, [["Repository", p.repo], ["Name", n], ["Version", p.version], ["Description", p.desc || "A test package"], ["URL", p.url || "None"], ["Depends On", joined(p.deps)],
          ["Optional Deps", (p.optional || []).join("\n                  ") || "None"], ["Download Size", mib(p.size)], ["Installed Size", mib(p.size * 3)]], 16))
    }
    process.exit(bad)
  }

  // -S: what comes, then what goes wrong, then the fake state
  if (!printing && !args.includes("--noconfirm")) logEvent({ event: "asked" })
  const coming = []
  const add = (n, asDep) => {
    if (coming.some(p => p.name === n)) return
    const p = find(n)
    if (!p) err("error: target not found: " + n)
    if (inst[n] && (asDep || (args.includes("--needed") && inst[n].version === p.version))) return
    for (const d of p.deps || []) if (!has(d)) add(d, true)
    coming.push({ ...p, asDep })
  }
  const conflict = p => (p.conflicts || []).find(c => inst[c] || coming.some(x => x.name === c && x.name !== p.name))
  if (aur && names[0]?.startsWith("aur/")) {
    for (const full of names) {
      const n = full.slice(4), p = db.aur.find(x => x.name === n)
      if (st.offline) err("Post \"https://aur.archlinux.org/rpc\": dial tcp: lookup aur.archlinux.org: no such host")
      if (!p) err(" -> No AUR package found for " + n)
      if (conflict(p)) err(":: " + n + " and " + conflict(p) + " are in conflict\n -> package conflicts can not be resolved with noconfirm, aborting")
      out("==> Making package: " + n)
      if (p.fails) err(p.fails)
      if (p.buildFails) { out("main.c:3:1: error: test"); err("==> ERROR: A failure occurred in build().\n    Aborting...\n -> error making: " + n + "-exit status 4") }
      inst[n] = { version: p.version, size: 1000000, deps: p.deps, explicit: true, aur: true }
      desktopOf(db, n, true)
      if (st.updates) st.updates.aur = st.updates.aur.filter(l => !l.startsWith(n + " "))
    }
    return save()
  }
  for (const n of names) add(n)
  for (const p of coming) if (conflict(p)) {
    out(":: " + p.name + "-" + p.version + " and " + conflict(p) + " are in conflict. Remove " + conflict(p) + "? [y/N]")
    err("error: unresolvable package conflicts detected\nerror: failed to prepare transaction (conflicting dependencies)")
  }
  if (printing) return coming.forEach(p => print(p, p.size))
  if (st.pkgLocked) err("error: failed to synchronize all databases (unable to lock database)")
  if (st.offline) err("error: failed retrieving file '" + names[0] + ".pkg.tar.zst' from mirror.test : Could not resolve host: mirror.test\nwarning: failed to retrieve some files\nerror: failed to commit transaction (failed to retrieve some files)")
  if (names.length > 1 && st.togetherFails) err(st.togetherFails)
  for (const p of coming) if (p.fails) err(p.fails)
  if (st.installMs) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, st.installMs)
  for (const p of coming) inst[p.name] = { version: p.version, size: p.size * 3, deps: p.deps || [], explicit: !p.asDep }
  for (const p of coming) { desktopOf(db, p.name, true); shellOf(db, p.name) }
  save()
}

function pacman() {
  const p = st.packages || (st.packages = [])
  const u = st.updates || (st.updates = { repo: [], aur: [] })
  const v = st.versions || (st.versions = {})
  if (is("-Q") && args.length === 1) return out(Object.keys(v).sort().map(n => n + " " + v[n]).join("\n"))
  if (is("-Qua")) {
    if (st.aurFails) die("error: request failed: timeout", 1)
    if (!u.aur.length) process.exit(1)
    return out(u.aur.join("\n"))
  }
  if (args[0] === "-Qq" && args.length === 1) return out([...p, ...Object.keys((st.pkgdb || {}).installed || {})].join("\n"))
  // install.sh: the update with what is missing. st.slowMs: in small steps, ends well on Ctrl+C (INT)
  if (is("-Syu") && args.includes("--") || args[0] === "-S" && args.includes("yay") && args.includes("--")) {
    const names = args.slice(args.indexOf("--") + 1)
    if (st.syuFails) die("error: failed retrieving file 'core.db'", 1)
    // nagi update: the updates and the new packages, together
    if (tool !== "pacman" || u.repo.length) {
      for (const line of u.repo.concat(tool === "pacman" ? [] : u.aur)) v[line.split(" ")[0]] = line.split(" ")[3]
      st.updates = { repo: [], aur: tool === "pacman" ? u.aur : [] }
    }
    if (st.repoFails) die("error: failed retrieving file 'extra.db' from mirror.test : Could not resolve host: mirror.test\nerror: failed to synchronize all databases (failed to retrieve some files)", 1)
    if (names.includes("yay") && st.noYay) die("error: target not found: yay", 1)
    out(":: Synchronizing package databases...")
    // known by its name to who stops it, as the real one (/proc/<pid>/comm)
    process.title = "pacman"
    const go = names.slice()
    // as pacman says it with no terminal. st.brings: dependencies that come along
    const all = [...names, ...(st.brings || [])]
    out("Packages (" + all.length + ") " + all.map(n => n + "-1.0-1").join("  ") + "\n")
    for (const n of all) out(" " + n + "-1.0-1-x86_64 downloading...")
    go.push(...(st.brings || []))
    const next = () => {
      const n = go.shift()
      if (n === undefined) { out(":: Running post-transaction hooks..."); save(); process.exit(0) }
      out("installing " + n + "...")
      if (p.indexOf(n) < 0) p.push(n)
      if (n === "yay") yayComes()
    }
    if (!st.slowMs) while (true) next()
    process.on("SIGINT", () => { save(); console.error("\nInterrupt signal received\n"); process.exit(130) })
    return setInterval(next, st.slowMs)
  }
  // the AUR, one at a time (install.sh): st.aurOffline, st.aurFail (a name)
  if (tool !== "pacman" && args[0] === "-S" && args.some(a => a.startsWith("aur/")) && args.includes("--sudoflags")) {
    const n = args.at(-1).slice(4)
    if (st.aurOffline) die("Post \"https://aur.archlinux.org/rpc\": dial tcp: lookup aur.archlinux.org: no such host", 1)
    if (st.aurFail === n) die("==> ERROR: A failure occurred in build().\n -> error making: " + n, 1)
    out("==> Making package: " + n)
    p.push(n)
    return save()
  }
  if (is("-Syu")) {
    if (st.syuConflict && args.includes("--noconfirm")) die("error: unresolvable package conflicts detected\nerror: failed to prepare transaction (conflicting dependencies)", 1)
    if (st.syuFails) die("error: failed retrieving file 'core.db'", 1)
    for (const line of [...u.repo, ...u.aur]) {
      const [name, , , to] = line.split(" ")
      v[name] = to
    }
    st.updates = { repo: [], aur: [] }
    return save()
  }
  if (args[0] === "-T") {
    const inst = (st.pkgdb || {}).installed || {}
    const missing = args.slice(1).filter(n => n !== "--" && p.indexOf(n) < 0 && !inst[n])
    if (missing.length) { out(missing.join("\n")); process.exit(127) }
    return
  }
  if (args[0] === "-S") {
    // install.sh (and what it installs by hand); the installers always say --noconfirm
    if (!args.includes("--noconfirm") && !args.includes("--print")) {
      for (const n of args.slice(1)) if (n[0] !== "-" && p.indexOf(n) < 0) p.push(n)
      return save()
    }
  }
  if (/^-(Q[a-z]*|S[a-z]*|Rn?s|Gp)$/.test(args[0]) && !/y/.test(args[0])) return packageDb()
  die("fake " + tool + ": not faked: " + args.join(" "), 2)
}

// a test that starts without the AUR helper: its command comes with the package, in st.binDir
function yayComes() {
  if (st.binDir) fs.symlinkSync(fileURLToPath(new URL("fake-bin/yay", import.meta.url)), path.join(st.binDir, "yay"))
}

// chwd -a (install.sh): st.chwd "fails", "nothing" (it ends well and installs none), else NVIDIA's driver
function chwd() {
  if (args[0] !== "-a") die("fake chwd: not faked: " + args.join(" "), 2)
  if (st.chwd === "fails") die("error: chwd: failed to install", 1)
  if (st.chwd !== "nothing") { (st.packages || (st.packages = [])).push("nvidia-utils"); save() }
}

// the graphical sessions: st.sessions [{ id, type, class, desktop }]
function loginctl() {
  const list = st.sessions || [{ id: "1", type: "tty", class: "user", desktop: "" }]
  if (args[0] === "list-sessions") return out(list.map(s => s.id + " 1000 me seat0 tty1").join("\n"))
  const s = list.find(s => s.id === args[1])
  if (args[0] !== "show-session" || !s) die("fake loginctl: not faked: " + args.join(" "), 2)
  out("Type=" + s.type + "\nClass=" + s.class + "\nDesktop=" + s.desktop)
}

function checkupdates() {
  if (st.checkupdatesFails) die("==> ERROR: Cannot fetch updates", 1)
  const repo = (st.updates || {}).repo || []
  if (!repo.length) process.exit(2)
  out(repo.join("\n"))
}

// create and list of the root config; state.snapshots
function snapper() {
  if (denied()) die("No permissions.")
  const list = st.snapshots || (st.snapshots = [
    { number: 1, date: "2026-11-01 10:00:00", description: "timeline", userdata: null },
  ])
  if (args.indexOf("create") >= 0) {
    const arg = name => args[args.indexOf(name) + 1]
    const number = list[list.length - 1].number + 1
    const [key, value] = arg("--userdata").split("=")
    list.push({ number, date: "2026-12-05 14:00:00", description: arg("--description"), userdata: { [key]: value } })
    save()
    if (args.indexOf("--print-number") >= 0) out(String(number))
    return
  }
  if (args.indexOf("list") >= 0) return out(JSON.stringify({ root: list }))
  die("fake snapper: not faked: " + args.join(" "), 2)
}

// df -B1 --output=avail <path>: state.df, bytes by "boot" / "root"; --output=used,avail (the kit's
// system recipe): state.df.used too
function df() {
  const free = st.df || {}
  if (args.includes("--output=used,avail")) return out("         Used        Avail\n" + (free.used ?? 260e9) + " " + (free.root ?? 212e9))
  const boot = args[args.length - 1].endsWith("/boot")
  out("      Avail\n" + (boot ? free.boot ?? 3e9 : free.root ?? 200e9))
}

// never asked for in a test: logged only
function pkexec() {}

// the session's tools (tests/fake-session). qs list: state.shellPids that are alive, as this
// repo's shell. hyprctl version: fails with state.hyprDown. uwsm: state.uwsm = a session
function qs() {
  if (args[0] !== "list") return
  const config = fileURLToPath(new URL("../shell/shell.qml", import.meta.url))
  const alive = (st.shellPids || []).filter(pid => {
    try { return !/\) Z/.test(fs.readFileSync("/proc/" + pid + "/stat", "utf8")) } catch (e) { return false }
  })
  out(JSON.stringify(alive.map(pid => ({ pid, config_path: config }))))
}

function hyprctl() {
  // the layers on the screen: st.layers, their namespaces; the running binds: none
  if (args[0] === "layers") return out(JSON.stringify({ "DP-1": { levels: { 2: (st.layers || []).map(namespace => ({ namespace })) } } }))
  if (args[0] === "binds") return out("[]")
  if (args[0] === "reload") return out("ok")
  // no Hyprland is running: what 0.57.2 answers then
  if (args.join(" ") === "instances -j") return out("\n]\n")
  if (args[0] !== "version") die("fake hyprctl: not faked: " + args.join(" "), 2)
  if (st.hyprDown) die("Couldn't connect to socket", 1)
  out("Hyprland (fake)")
}

function uwsm() {
  if (args[0] === "check") process.exit(st.uwsm ? 0 : 1)
}

function app2unit() {}

// only logged
function notifySend() {}

// the login shell: st.loginShell. getent knows only this user; chsh: st.chshDenied (a wrong password)
function getent() {
  const me = os.userInfo()
  if (args[0] !== "passwd" || ![me.username, String(me.uid)].includes(args[1])) process.exit(2)
  out([me.username, "x", me.uid, me.gid, "", process.env.HOME, st.loginShell || "/usr/bin/bash"].join(":"))
}

function chsh() {
  // root's (sudo chsh -s <shell> <user>) asks for nothing
  const root = process.env.NAGI_FAKE_ROOT === "1"
  if (st.chshDenied && !root) die("Password: chsh: PAM: Authentication failure")
  if (args[0] !== "-s" || args.length !== (root ? 3 : 2) || (root && args[2] !== os.userInfo().username)) die("chsh: unexpected arguments")
  if (st.chshDies) process.kill(process.pid, "SIGINT")
  st.loginShell = args[1]
  save()
  out("Shell changed.")
}

// sudo runs only the fakes of pacman, chwd, systemctl and snapper; anything else is just logged.
//   st.sudoAsks   it wants a password: -n fails until `sudo -v` (st.sudoDenied: that fails too); -k forgets it
//   st.root       install, tee, cp and install/greeter.sh really run, under $NAGI_SYSROOT only;
//                 st.rootFails: one of them ("install", "greeter.sh"…) fails
function sudo() {
  if (args.includes("-v") && args[0] !== "-n") {
    if (st.sudoAsks) process.stdout.write("  Password for tester: ")
    if (st.sudoDenied) die("sudo: 3 incorrect password attempts")
    st.sudoOpen = true
    return save()
  }
  if (args[0] === "-k") { delete st.sudoOpen; return save() }
  if (args[0] === "-n") {
    args.shift()
    if (st.sudoAsks && !st.sudoOpen) die("sudo: a password is required")
    if (args[0] === "true" || args[0] === "-v") return
  }
  const what = path.basename(args[0]), root = process.env.NAGI_SYSROOT
  let command = null
  if (args[0] === "chsh") process.env.NAGI_FAKE_ROOT = "1"
  if (["pacman", "chwd", "systemctl", "snapper", "chsh"].includes(args[0])) command = [process.execPath, process.argv[1], ...args]
  else if (st.root && ["install", "tee", "cp", "greeter.sh"].includes(what)) {
    if (st.rootFails === what) die(what + ": cannot write: No space left on device")
    if (!root || !/^\/(tmp|var\/tmp|dev\/shm)\//.test(root)) die("fake sudo: no temporary NAGI_SYSROOT")
    command = what === "greeter.sh" ? args : args.map(a => /^\/(etc|usr\/local|var)\//.test(a) ? root + a : a)
  }
  if (!command) return
  // it is root's process: a user's signal doesn't reach it, only the program under it (`sudo kill`)
  process.on("SIGTERM", () => {})
  const child = spawn(command[0], command.slice(1), { stdio: "inherit", env: what === "greeter.sh" ? { ...process.env, NAGI_ROOT: root } : process.env })
  child.on("exit", status => process.exit(status === null ? 1 : status))
}

function systemctl() {
  const user = args.indexOf("--user") >= 0
  const now = args.indexOf("--now") >= 0
  const [verb, ...units] = args.filter(a => a[0] !== "-")
  const all = st.systemd || (st.systemd = { system: { enabled: [], active: [] }, user: { enabled: [], active: [] } })
  const s = user ? all.user : all.system
  const add = (list, u) => { if (list.indexOf(u) < 0) list.push(u) }
  const drop = (list, u) => { const i = list.indexOf(u); if (i >= 0) list.splice(i, 1) }
  // a user unit exists as a file in the test config, or comes with its package
  const exists = u => fs.existsSync(path.join(process.env.XDG_CONFIG_HOME || path.join(process.env.HOME, ".config"), "systemd/user", u))
    || (st.packages || []).indexOf({ "hyprmoncfgd.service": "hyprmoncfg-bin",
      "hyprpolkitagent.service": "hyprpolkitagent", "gnome-keyring-daemon.socket": "gnome-keyring" }[u]) >= 0
  if (verb === "cat") process.exit(units.every(exists) ? 0 : 1)
  if (verb === "is-enabled") process.exit(units.every(u => s.enabled.indexOf(u) >= 0) ? 0 : 1)
  if (verb === "is-active") {
    const on = units.every(u => s.active.indexOf(u) >= 0)
    if (args.indexOf("--quiet") < 0) out(on ? "active" : "inactive")
    process.exit(on ? 0 : 3)
  }
  // NeedDaemonReload: st.needDaemonReload until a daemon-reload
  if (verb === "show" && args.some(a => a.includes("NeedDaemonReload"))) return out(st.needDaemonReload ? "yes" : "no")
  if (verb === "show") return out(String(st.mainPid || 0))
  if (verb === "reload" || verb === "try-restart") return
  if (verb === "is-system-running") return out(st.stopping ? "stopping" : "running")
  if (verb === "get-default") return out(st.defaultTarget || "graphical.target")
  if (verb === "set-default") { st.defaultTarget = units[0]; return save() }
  if (verb === "reboot") { st.rebooted = true; return save() }
  if (verb === "enable" && units.includes(st.enableFails)) die("Failed to enable unit: " + units[0])
  if (verb === "daemon-reload") { delete st.needDaemonReload; return save() }
  if (verb === "reset-failed" || verb === "import-environment") return
  if (verb === "enable") {
    if (user && !units.every(exists)) die("Failed to enable unit: Unit " + units.join(" ") + " does not exist")
    for (const u of units) { add(s.enabled, u); if (now) add(s.active, u) }
    return save()
  }
  // a shell that ends as it starts: while the file st.brokenShell is there
  if (verb === "restart" && st.brokenShell && fs.existsSync(st.brokenShell)) { for (const u of units) drop(s.active, u); return save() }
  if (verb === "start" || verb === "restart") { for (const u of units) add(s.active, u); return save() }
  if (verb === "stop") { for (const u of units) drop(s.active, u); return save() }
  die("fake systemctl: not faked: " + args.join(" "), 2)
}

// ── the extra applets (36a) ──────────────────────────────────────────────

// a line whenever the state file changes, until SIGTERM (docker events, udisksctl monitor)
function events(line) {
  const stamp = () => { try { return fs.statSync(stateFile).mtimeMs } catch (e) { return 0 } }
  let last = stamp()
  process.on("SIGTERM", () => process.exit(0))
  setInterval(() => {
    if (stamp() !== last) { last = stamp(); out(line) }
    if (process.ppid === 1) process.exit(0)
  }, 200)
}

// `gdbus monitor --system --dest org.bluez` (services/BluetoothPower): a line for each change of the state's
// adapter and its power (bluetooth.stopped: BlueZ isn't there). Any other gdbus call is the real one's (fake-bin/gdbus)
function gdbus() {
  const at = "/org/bluez/hci0", owned = () => !st.bluetooth.stopped
  const was = () => { try { st = load() } catch (e) {} return { up: owned(), adapter: !!st.bluetooth.adapter, on: !!st.bluetooth.powered } }
  const name = up => out("The name org.bluez " + (up ? "is owned by :1.5" : "does not have an owner"))
  let last = was()
  out("Monitoring signals from all objects owned by org.bluez")
  name(last.up)
  process.on("SIGTERM", () => process.exit(0))
  setInterval(() => {
    if (process.ppid === 1) process.exit(0)
    const now = was()
    if (now.up !== last.up) name(now.up)
    if (now.adapter !== last.adapter) out(now.adapter
      ? "/: org.freedesktop.DBus.ObjectManager.InterfacesAdded (objectpath '" + at + "', {'org.bluez.Adapter1': {'Powered': <" + now.on + ">}})"
      : "/: org.freedesktop.DBus.ObjectManager.InterfacesRemoved (objectpath '" + at + "', ['org.bluez.Adapter1'])")
    else if (now.on !== last.on) out(at + ": org.freedesktop.DBus.Properties.PropertiesChanged ('org.bluez.Adapter1', {'Powered': <" + now.on + ">}, @as [])")
    last = now
  }, 100)
}

const ago = hours => new Date(Date.now() - hours * 3600000).toISOString()

function docker() {
  const d = st.docker
  if (!d.daemon) die("Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?")
  if (is("events")) return events(JSON.stringify({ Type: "container" }))
  if (is("ps")) {
    return out(d.containers.map(c => JSON.stringify({ Names: c.name, Image: c.image, State: c.running ? "running" : "exited", Status: c.status, Ports: c.ports })).join("\n"))
  }
  if (is("start") || is("stop")) {
    if (d.fail) die("Error response from daemon: " + d.fail)
    const c = d.containers.find(c => c.name === args[1])
    if (!c) die("Error response from daemon: No such container: " + args[1])
    c.running = args[0] === "start"
    c.status = c.running ? "Up 1 second" : "Exited (0) 1 second ago"
    save()
    return out(c.name)
  }
  die("fake docker: not faked: " + args.join(" "), 2)
}

function tailscale() {
  const t = st.tailscale
  const node = (n, exit) => ({ HostName: n.name, DNSName: n.name + ".test-net.ts.net.", TailscaleIPs: [n.ip, "fd7a::1"],
    Online: n.online !== false, LastSeen: n.lastSeen || "0001-01-01T00:00:00Z", ExitNodeOption: n.exitOption === true, ExitNode: exit })
  if (is("status")) {
    if (t.fail) die(t.fail)
    const peers = {}
    t.peers.forEach((p, i) => peers["key" + i] = node(p, t.exitNode === p.name))
    return out(JSON.stringify({ BackendState: t.state, Self: node(t.self, false), Peer: peers }))
  }
  if (denied()) die("Access denied: checkprefs access denied\n\nUse 'sudo tailscale up'.")
  if (t.fail) die(t.fail)
  if (is("up")) t.state = "Running"
  else if (is("down")) t.state = "Stopped"
  else if (is("set") && args[1].startsWith("--exit-node=")) t.exitNode = args[1].slice(12)
  else die("fake tailscale: not faked: " + args.join(" "), 2)
  save()
}

// `ss -Htn state established`: the tailscale seed's `connections` as [local, peer]
function ss() {
  const t = st.tailscale
  if (t.ssFail) die(t.ssFail)
  return out((t.connections || []).map(([local, peer]) => "0 0 " + local + " " + peer).join("\n"))
}

function gh() {
  // marking may be slow, and two at once: each saves what it reads after the wait
  if (args.includes("PATCH") || args.includes("PUT")) { sleep(st.gh.markMs); st = load() }
  const g = st.gh
  if (!g.signedIn) die("To get started with GitHub CLI, please run:  gh auth login", 4)
  if (g.fail) die("error connecting to api.github.com: " + g.fail)
  const may = what => { if (g.failOnly && g.failOnly[what]) die("gh: " + g.failOnly[what]) }
  const option = name => { const i = args.indexOf(name); return i < 0 ? "" : String(args[i + 1]) }
  const repo = r => ({ name: r, nameWithOwner: "test/" + r })
  const url = (p, kind) => "https://github.com/test/" + p.repo + "/" + kind + "/" + p.number
  // the same moment in every call (hoursAgo counts from the fake system's first one), in whole
  // seconds like GitHub's
  const at = n => n.at || new Date(fs.statSync(dir).birthtimeMs - n.hoursAgo * 3600000).toISOString().replace(/\.\d+Z$/, "Z")
  if (is("api", "--method", "PUT", "notifications")) {
    may("mark")
    const before = option("-f").replace(/^last_read_at=/, "")
    g.notifications.forEach(n => { if (!before || Date.parse(at(n)) <= Date.parse(before)) n.unread = false })
    return save()
  }
  const thread = /^notifications\/threads\/(.+)$/.exec(args[3] || "")
  if (is("api", "--method", "PATCH") && thread) {
    may("mark")
    const n = g.notifications.find(x => x.id === thread[1])
    if (!n) die("gh: Not Found (HTTP 404)")
    n.unread = false
    return save()
  }
  if (is("api") && String(args[1]).startsWith("notifications")) {
    may("notifications")
    const query = new URLSearchParams(String(args[1]).split("?")[1])
    return out(JSON.stringify(g.notifications.filter(n => n.unread || query.get("all") === "true")
      .sort((a, b) => Date.parse(at(b)) - Date.parse(at(a))).slice(0, Math.min(50, Number(query.get("per_page")) || 50))
      .map(n => ({ id: n.id, unread: n.unread, reason: n.reason, updated_at: at(n),
        subject: { title: n.title, type: n.type, url: n.number
          ? "https://api.github.com/repos/test/" + n.repo + (n.type === "Issue" ? "/issues/" : "/pulls/") + n.number : null },
        repository: { name: n.repo, full_name: "test/" + n.repo } }))))
  }
  const search = (list, kind) => out(JSON.stringify(list.slice(0, Number(option("--limit")) || 30)
    .map(p => ({ title: p.title, number: p.number, repository: repo(p.repo), url: url(p, kind), updatedAt: ago(p.hoursAgo) }))))
  if (is("search", "prs") && args.includes("--review-requested=@me")) { may("review"); return search(g.review, "pull") }
  if (is("search", "issues") && args.includes("--assignee=@me")) { may("issues"); return search(g.issues, "issues") }
  if (is("api", "graphql")) {
    may("mine")
    return out(JSON.stringify({ data: { search: { nodes: g.mine.map(p => ({ title: p.title, number: p.number, url: url(p, "pull"), isDraft: p.draft,
      repository: { name: p.repo }, commits: { nodes: [{ commit: { statusCheckRollup: p.checks ? { state: p.checks } : null } }] } })) } } }))
  }
  die("fake gh: not faked: " + args.join(" "), 2)
}

function lsblk() {
  out(JSON.stringify({ blockdevices: [
    { name: "nvme9n1", path: "/dev/nvme9n1", type: "disk", rm: false, hotplug: false, tran: "nvme", children: [
      { name: "nvme9n1p1", path: "/dev/nvme9n1p1", type: "part", fstype: "btrfs", size: 500000000000, mountpoints: ["/"] }] },
    ...st.disks.map(d => ({ name: d.drive, path: "/dev/" + d.drive, type: "disk", rm: true, hotplug: true, tran: "usb", model: d.model,
      children: d.parts.map(p => ({ name: p.name, path: "/dev/" + p.name, type: "part", label: p.label, fstype: p.fstype,
        size: p.size, fsavail: p.fsavail, mountpoints: [p.mountpoint] })) })),
  ] }))
}

function udisksctl() {
  if (is("monitor")) return events("changed")
  const dev = String(args[args.indexOf("-b") + 1]).replace("/dev/", "")
  const drive = st.disks.find(d => d.drive === dev)
  const part = st.disks.flatMap(d => d.parts).find(p => p.name === dev)
  if (st.udisksFail) die("Error " + args[0] + "ing /dev/" + dev + ": " + st.udisksFail)
  if (is("mount") && part) { part.mountpoint = "/run/media/test/" + part.label; part.fsavail = part.size / 2 }
  else if (is("unmount") && part) { part.mountpoint = null; part.fsavail = null }
  else if (is("power-off") && drive) st.disks = st.disks.filter(d => d !== drive)
  else die("fake udisksctl: not faked: " + args.join(" "), 2)
  save()
}

// fzf and gum (bin/nagi-ui.sh) with $NAGI_FAKE_ANSWERS, a JSON list: each question takes the
// next one. None left: it fails with 99 and says so in the log, "unexpected question".
// "cancel" (every one) = Esc. fzf: [the first word, or field, of the lines to choose]. gum confirm:
// "yes" / "no"; input: the text (null: the value offered).
// Without that variable the shims run the real ones.
function answer() {
  const file = process.env.NAGI_FAKE_ANSWERS
  const list = JSON.parse(fs.readFileSync(file, "utf8"))
  if (!list.length) {
    logEvent({ event: "unexpected question" })
    die("unexpected question: " + tool + " " + args.join(" "), 99)
  }
  const a = list.shift()
  fs.writeFileSync(file, JSON.stringify(list))
  if (a === "cancel") process.exit(130)
  return a
}

function fzf() {
  const text = fs.readFileSync(0, "utf8")
  const lines = (args.includes("--ansi") ? text.replace(/\x1b\[[0-9;]*m/g, "") : text).split("\n").filter(Boolean)
  logEvent({ event: "offered", lines })
  // closed by its own load bind, as the real one would (the AUR's list that did not come)
  if (!lines.length && args.some(a => /^--bind=load:transform:.*abort/.test(a))) process.exit(130)
  const a = [answer()].flat()   // one word: ui_choose's
  const hit = a.map(n => lines.find(l => l.split(/\s+/)[0] === n || l.split("\t").some(f => f.trim() === n)))
  if (hit.includes(undefined)) die("fake fzf: not in the list: " + a, 98)
  out(hit.join("\n"))
}

function gum() {
  const a = answer()
  if (args[0] === "confirm") process.exit(a === "yes" ? 0 : 1)
  const offered = args.find(x => x.startsWith("--value="))
  out(a === null ? (offered || "--value=").slice(8) : a)
}

// state.firmware: { refresh, list, json, update } — exit codes, and the device list's JSON
function fwupdmgr() {
  const f = st.firmware || {}
  if (is("refresh")) process.exit(f.refresh || 0)
  if (is("get-updates")) {
    if (args.includes("--json")) return out(JSON.stringify(f.json || { Devices: [] }))
    if (f.list) process.exit(f.list)
    return out("Test Device\n  New version: 1.2")
  }
  if (is("update")) process.exit(f.update || 0)
  die("fake fwupdmgr: not faked: " + args.join(" "), 2)
}

// state.web: address → { body, base64, to }: to = where it ends after redirects. Never the network
function curl() {
  const url = args[args.length - 1]
  // install.sh: is there a network?
  if (args.includes("-fsSI")) process.exit(st.noNetwork ? 6 : 0)
  const page = (st.web || {})[url]
  if (!page) die("curl: (6) Could not resolve host", 6)
  // no -o: the body alone, as curl does (kit/applets.md's rates)
  if (!args.includes("-o")) return void process.stdout.write(page.body || "")
  fs.writeFileSync(args[args.indexOf("-o") + 1], page.base64 ? Buffer.from(page.base64, "base64") : page.body || "")
  process.stdout.write(page.to || url)
}

// there to be found (the applets' `requires`); a call is only logged
function present() {}

const tools = { gdbus, chwd, loginctl, getent, chsh, fzf, gum, fwupdmgr, curl, docker, tailscale, ss, gh, lsblk, udisksctl, localsend: present, claude: present, ssh: present, checkupdates, snapper, df, pkexec, qs, quickshell: qs, hyprctl, uwsm, app2unit, "notify-send": notifySend, pacman, paru: pacman, yay: pacman, gsettings, dconf, sudo, systemctl, nmcli, rfkill, bluetoothctl, wpctl, pactl, powerprofilesctl, upower, timedatectl, "xdg-mime": xdgMime, "xdg-settings": xdgSettings }
if (!tools[tool]) die("fake-system: unknown tool " + tool, 2)
tools[tool]()
