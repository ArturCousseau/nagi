#!/usr/bin/env node
// The system commands behind the settings pages (docs/agents/system.md): Wi-Fi and network
// (nmcli, rfkill), Bluetooth (bluetoothctl), audio devices (pactl), power profiles
// (powerprofilesctl), the battery (upower), time zone (timedatectl), locale (environment)
// and default apps (xdg-mime, xdg-settings, settings.json apps.terminal).
//   nagi-system.mjs wifi … | airplane … | network … | bluetooth … | audio-devices … |
//                   power-profile … | battery … | timezone … | locale … | default-app …
// Reads never need root. A write that the system refuses (polkit, rfkill, a wrong
// password) exits 1 with the reason. Lists take --json; a --json list of choices carries
// `value` and `label` on each item, so a settings row can use it as its optionsCommand.
// A Wi-Fi password only ever comes on stdin (--password-stdin) and goes to nmcli on stdin:
// never in an argument, a file or a log.
// NAGI_PATH: the repo (bin/nagi passes it).
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { spawn, spawnSync } from "node:child_process"
import { appList, dataDirs, desktopEntries } from "./nagi-apps-lib.mjs"

const root = process.env.NAGI_PATH || path.resolve(import.meta.dirname, "..")

function fail(m) {
  console.error("nagi: " + m)
  process.exit(1)
}

function has(cmd) {
  return String(process.env.PATH || "").split(":").filter(Boolean).some(d => {
    try {
      fs.accessSync(path.join(d, cmd), fs.constants.X_OK)
      return true
    } catch (e) { return false }
  })
}

function need(cmd) {
  if (!has(cmd)) fail("needs '" + cmd + "' (not in PATH)")
}

// cmd args → { code, out, err }; input: text for its stdin
function run(cmd, args, input, timeout) {
  const r = spawnSync(cmd, args, { encoding: "utf8", input: input === undefined ? "" : input, timeout: timeout || 15000 })
  if (r.error && r.error.code === "ENOENT") fail("needs '" + cmd + "' (not in PATH)")
  if (r.error) return { code: 1, out: "", err: r.error.code === "ETIMEDOUT" ? cmd + " took too long" : r.error.message }
  return { code: r.status, out: r.stdout || "", err: r.stderr || "" }
}

// the reason a command gives, on one line
function reason(r) {
  const text = (r.err.trim() || r.out.trim()).split("\n").filter(Boolean)
  return (text.length ? text[text.length - 1] : "failed (" + r.code + ")").replace(/^Error:\s*/, "")
}

// stdout of a command that must work, else exit 1 with `what` and its reason
function must(cmd, args, what, input, timeout) {
  const r = run(cmd, args, input, timeout)
  if (r.code !== 0) fail((what ? what + ": " : "") + reason(r))
  return r.out
}

function onOff(word, what) {
  if (word === "on" || word === "off") return word === "on"
  fail("usage: " + what + " [on|off]")
}

// "--json" anywhere in the words → [the other words, json]
function takeJson(words) {
  return [words.filter(w => w !== "--json"), words.indexOf("--json") >= 0]
}

const print = v => console.log(typeof v === "string" ? v : JSON.stringify(v))

// ── nmcli ───────────────────────────────────────────────────────────────

// one line of `nmcli -t` → its fields (":" and "\" are escaped with "\")
function terse(line) {
  const out = []
  let cur = ""
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === "\\" && i + 1 < line.length) cur += line[++i]
    else if (c === ":") { out.push(cur); cur = "" }
    else cur += c
  }
  out.push(cur)
  return out
}

const nmcli = (args, what, input) => must("nmcli", args, what, input)
const nmLines = (args, what) => nmcli(args, what).split("\n").filter(l => l !== "").map(terse)

function devices() {
  return nmLines(["-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device"], "network devices")
    .map(([device, type, state, connection]) => ({ device, type, state, connection }))
}

const connected = d => d.state === "connected" || /^connected/.test(d.state)

// as nmcli() without waiting: a promise of the output (the calls of one `wifi list` that don't
// need each other run together)
function nmcliAsync(args, what, optional) {
  return new Promise(resolve => {
    const p = spawn("nmcli", args, { stdio: ["ignore", "pipe", "pipe"], timeout: 15000 })
    let out = "", err = ""
    p.stdout.setEncoding("utf8").on("data", d => { out += d })
    p.stderr.setEncoding("utf8").on("data", d => { err += d })
    p.on("error", e => fail(e.code === "ENOENT" ? "needs 'nmcli' (not in PATH)" : e.message))
    p.on("close", (code, signal) => {
      if (code === 0) return resolve(out)
      if (optional) return resolve(null)
      fail(what + ": " + (signal ? "nmcli took too long" : reason({ code, out, err })))
    })
  })
}

// `nmcli -t` in its multiline form (one "field:value" per line, the value not escaped; a
// blank line between entries) → [{ field: value }]; "IP4.ADDRESS[1]" keeps its index
function blocks(text) {
  return text.split(/\n\s*\n/).map(b => Object.fromEntries(b.split("\n").filter(l => l.includes(":"))
    .map(l => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1)]))).filter(o => Object.keys(o).length > 0)
}

// the saved Wi-Fi connections: { uuid, name, ssid, mgmt }. One question for all of them, not
// one per network. A profile deleted between the two calls makes nmcli refuse: asked again once
async function wifiConnections(again) {
  const list = (await nmcliAsync(["-t", "-f", "UUID,NAME,TYPE", "connection", "show"], "connections"))
    .split("\n").filter(l => l !== "").map(terse)
    .filter(c => c[2] === "802-11-wireless" || c[2] === "wifi")
  if (list.length === 0) return []
  const text = await nmcliAsync(["-t", "-f", "connection.uuid,802-11-wireless.ssid,802-11-wireless-security.key-mgmt", "connection", "show"]
    .concat(...list.map(([uuid]) => ["uuid", uuid])), "saved networks", !again)
  if (text === null) return wifiConnections(true)
  const of = new Map(blocks(text).map(b => [b["connection.uuid"], b]))
  return list.map(([uuid, name]) => {
    const b = of.get(uuid) || {}
    return { uuid, name, ssid: b["802-11-wireless.ssid"] || "", mgmt: b["802-11-wireless-security.key-mgmt"] || "" }
  })
}

function wifiRadio(words) {
  if (words.length === 0) {
    print(nmcli(["radio", "wifi"], "Wi-Fi radio").trim() === "enabled" ? "on" : "off")
    return
  }
  const on = onOff(words[0], "nagi wifi radio")
  nmcli(["radio", "wifi", on ? "on" : "off"], "Wi-Fi " + words[0])
  print("nagi: Wi-Fi " + words[0])
}

// the active network's address and whether it is behind a captive portal
async function wifiAddress() {
  const [shown, connectivity] = await Promise.all([
    nmcliAsync(["-t", "-f", "GENERAL.TYPE,IP4.ADDRESS", "device", "show"], "network devices", true),
    nmcliAsync(["networking", "connectivity"], "connectivity", true)
  ])
  const dev = blocks(shown || "").find(d => d["GENERAL.TYPE"] === "wifi")
  return { ip: dev && dev["IP4.ADDRESS[1]"] ? dev["IP4.ADDRESS[1]"].replace(/\/\d+$/, "").trim() : null, portal: (connectivity || "").trim() === "portal" }
}

// the networks: those in range (one entry per SSID, the strongest), then the saved ones out
// of range (inRange false, signal 0). rescan: "yes": nmcli scans first and waits for it; "no": what
// NetworkManager has now; not given: nmcli decides (it scans, and waits, when its list is over 30 s old).
// { ssid, signal, security, known, active, inRange, ip, portal } (ip: the active one's, else
// null; portal: the active one is behind a captive portal, NetworkManager's connectivity)
async function wifiNetworks(rescan) {
  // the address only after a scan (seconds): it is the active network's of that moment
  const early = rescan === "no" ? wifiAddress() : null
  const [saved, seenText] = await Promise.all([
    wifiConnections(),
    nmcliAsync(["-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list"].concat(rescan ? ["--rescan", rescan] : []), "Wi-Fi networks")
  ])
  const known = new Set(saved.map(c => c.ssid))
  const seen = new Map()
  for (const [inUse, ssid, signal, security] of seenText.split("\n").filter(l => l !== "").map(terse)) {
    if (ssid === "") continue
    const n = { ssid, signal: Number(signal) || 0, security: security === "--" ? "" : security, known: known.has(ssid), active: inUse === "*", inRange: true, ip: null, portal: false }
    const old = seen.get(ssid)
    if (!old) seen.set(ssid, n)
    else seen.set(ssid, Object.assign(n.signal > old.signal ? n : old, { active: old.active || n.active }))
  }
  const list = [...seen.values()].sort((a, b) => (b.active - a.active) || (b.signal - a.signal) || a.ssid.localeCompare(b.ssid))
  const active = list.find(n => n.active)
  if (active) Object.assign(active, await (early || wifiAddress()))
  for (const c of saved) {
    if (seen.has(c.ssid)) continue
    const security = c.mgmt === "sae" ? "WPA3" : c.mgmt === "" || c.mgmt === "none" ? "" : c.mgmt === "wpa-eap" ? "802.1X" : "WPA2"
    list.push({ ssid: c.ssid, signal: 0, security, known: true, active: false, inRange: false, ip: null, portal: false })
  }
  return list
}

async function wifiList(words) {
  const usage = "usage: nagi wifi list [--rescan | --no-rescan] [--json]"
  const scan = words.filter(w => w === "--rescan" || w === "--no-rescan")
  const [rest, json] = takeJson(words.filter(w => !scan.includes(w)))
  if (rest.length || scan.length > 1) fail(usage)
  const list = await wifiNetworks(scan.length === 0 ? "" : scan[0] === "--rescan" ? "yes" : "no")
  if (json) return print(list)
  for (const n of list)
    print((n.active ? "* " : "  ") + n.ssid + "  " + (n.inRange ? n.signal + "%" : "out of range") + (n.security ? "  " + n.security : "") + (n.known ? "  known" : ""))
}

function wifiDevice() {
  const d = devices().find(d => d.type === "wifi")
  if (!d) fail("no Wi-Fi device")
  return d
}

function readStdin() {
  try {
    return fs.readFileSync(0, "utf8").replace(/\r?\n$/, "")
  } catch (e) {
    return ""
  }
}

async function wifiConnect(words) {
  const withPassword = words.indexOf("--password-stdin") >= 0
  const rest = words.filter(w => w !== "--password-stdin")
  if (rest.length !== 1 || rest[0] === "") fail("usage: nagi wifi connect <ssid> [--password-stdin]")
  const ssid = rest[0]
  const password = withPassword ? readStdin() : ""
  if (withPassword && password === "") fail("no password on stdin")
  if (/[\n\r]/.test(password)) fail("the password is one line")
  const secret = password ? "802-11-wireless-security.psk:" + password + "\n" : undefined
  const saved = (await wifiConnections()).find(c => c.ssid === ssid)
  if (saved) {
    nmcli(["connection", "up", "uuid", saved.uuid].concat(secret ? ["passwd-file", "/dev/stdin"] : []), "connect to " + ssid, secret)
    return print("nagi: connected to " + ssid)
  }
  const net = (await wifiNetworks()).find(n => n.ssid === ssid && n.inRange)
  if (!net) fail("no network '" + ssid + "' in range")
  if (net.security === "") {
    nmcli(["device", "wifi", "connect", ssid], "connect to " + ssid)
    return print("nagi: connected to " + ssid)
  }
  if (/802\.1X/.test(net.security)) fail(ssid + ": enterprise (802.1X) networks aren't supported here")
  if (!password) fail(ssid + " needs a password: nagi wifi connect '" + ssid + "' --password-stdin")
  const mgmt = /WPA3/.test(net.security) && !/WPA[12]/.test(net.security) ? "sae" : "wpa-psk"
  const dev = wifiDevice()
  const out = nmcli(["connection", "add", "type", "wifi", "ifname", dev.device, "con-name", ssid,
    "ssid", ssid, "wifi-sec.key-mgmt", mgmt], "add " + ssid)
  const uuid = (out.match(/[0-9a-f]{8}-[0-9a-f-]{27}/) || [""])[0]
  const up = run("nmcli", ["connection", "up", uuid ? "uuid" : "id", uuid || ssid, "passwd-file", "/dev/stdin"], secret)
  if (up.code !== 0) {
    // a new profile that never connected (a wrong password) doesn't stay
    run("nmcli", ["connection", "delete", uuid ? "uuid" : "id", uuid || ssid])
    fail("connect to " + ssid + ": " + reason(up))
  }
  print("nagi: connected to " + ssid)
}

function wifiDisconnect() {
  const d = devices().find(d => d.type === "wifi" && connected(d))
  if (!d) return print("nagi: Wi-Fi is not connected")
  nmcli(["device", "disconnect", d.device], "disconnect")
  print("nagi: Wi-Fi disconnected")
}

async function wifiForget(words) {
  if (words.length !== 1) fail("usage: nagi wifi forget <ssid>")
  const list = (await wifiConnections()).filter(c => c.ssid === words[0])
  if (list.length === 0) fail("no saved network '" + words[0] + "'")
  for (const c of list) nmcli(["connection", "delete", "uuid", c.uuid], "forget " + words[0])
  print("nagi: forgot " + words[0])
}

// the captive portal's login page: NetworkManager's connectivity check URI (the portal
// redirects it to its page), else http://neverssl.com. --print: only print it
function wifiLogin(words) {
  const printOnly = words.indexOf("--print") >= 0
  if (words.filter(w => w !== "--print").length) fail("usage: nagi wifi login [--print]")
  const r = run("busctl", ["get-property", "org.freedesktop.NetworkManager", "/org/freedesktop/NetworkManager",
    "org.freedesktop.NetworkManager", "ConnectivityCheckUri"])
  const m = r.code === 0 ? /^s "(.*)"\s*$/.exec(r.out.trim()) : null
  const url = m && m[1] !== "" ? m[1] : "http://neverssl.com"
  if (printOnly) return print(url)
  const o = run(path.join(root, "bin", "nagi"), ["open", url])
  if (o.code !== 0) fail("open " + url + ": " + reason(o))
  print("nagi: login page " + url)
}

function wifi(words) {
  const [verb, ...rest] = words
  if (verb === "login") return wifiLogin(rest)
  if (verb === "radio") return wifiRadio(rest)
  if (verb === "list") return wifiList(rest)
  if (verb === "connect") return wifiConnect(rest)
  if (verb === "disconnect") return wifiDisconnect()
  if (verb === "forget") return wifiForget(rest)
  fail("usage: nagi wifi radio [on|off] | list [--rescan | --no-rescan] [--json] | connect <ssid> [--password-stdin] | disconnect | forget <ssid> | login [--print]")
}

// ── rfkill ──────────────────────────────────────────────────────────────

function airplane(words) {
  if (words.length === 0) {
    let list = []
    try {
      const j = JSON.parse(must("rfkill", ["-J"], "rfkill"))
      list = Object.values(j).find(Array.isArray) || []
    } catch (e) {
      fail("rfkill: unreadable output")
    }
    return print(list.length > 0 && list.every(d => d.soft === "blocked") ? "on" : "off")
  }
  const on = onOff(words[0], "nagi airplane")
  airplaneIntent(on)
  must("rfkill", [on ? "block" : "unblock", "all"], "airplane mode " + words[0])
  print("nagi: airplane mode " + words[0])
}

// the shell's OSD tells airplane mode from the last radio turned off by hand (both block every
// radio) by this: what `nagi airplane` was asked, and when (shell/js/osdgroup.js airplaneAction)
function airplaneIntent(on) {
  const run = process.env.XDG_RUNTIME_DIR
  if (!run) return
  try {
    fs.mkdirSync(run + "/nagi", { recursive: true })
    fs.writeFileSync(run + "/nagi/airplane-intent", (on ? "on " : "off ") + Date.now() + "\n")
  } catch (e) { /* the OSD falls back to the events */ }
}

// ── network info ────────────────────────────────────────────────────────

const INFO_FIELDS = ["ip", "gateway", "dns", "iface", "ssid", "wired"]

function networkInfo() {
  const list = devices()
  const wired = list.filter(d => d.type === "ethernet")
  const wifiOn = list.find(d => d.type === "wifi" && connected(d))
  const main = wired.find(connected) || wifiOn || null
  const info = { iface: null, ip: null, gateway: null, dns: [], ssid: null,
    wired: wired.length === 0 ? "none" : wired.some(connected) ? "connected" : "disconnected" }
  if (main) {
    const lines = nmcli(["-g", "IP4.ADDRESS,IP4.GATEWAY,IP4.DNS", "device", "show", main.device], "network info").split("\n")
    const first = s => (s || "").split(" | ")[0].trim()
    info.iface = main.device
    info.ip = first(lines[0]).replace(/\/\d+$/, "") || null
    info.gateway = first(lines[1]) || null
    info.dns = (lines[2] || "").split(" | ").map(s => s.trim()).filter(Boolean)
  }
  if (wifiOn) {
    const r = run("nmcli", ["-g", "802-11-wireless.ssid", "connection", "show", "id", wifiOn.connection])
    info.ssid = r.code === 0 && r.out.trim() ? r.out.trim() : wifiOn.connection
  }
  return info
}

// a field as an info row shows it
function infoText(info, field) {
  if (field === "wired") return { connected: "Connected", disconnected: "Not connected", none: "No wired port" }[info.wired]
  if (field === "ssid") return info.ssid || "Not connected"
  if (field === "dns") return info.dns.length ? info.dns.join(", ") : "None"
  return info[field] || "None"
}

function network(words) {
  const [rest, json] = takeJson(words)
  if (rest[0] !== "info" || rest.length > 2 || (rest[1] && INFO_FIELDS.indexOf(rest[1]) < 0))
    fail("usage: nagi network info [" + INFO_FIELDS.join("|") + "] [--json]")
  const info = networkInfo()
  const field = rest[1]
  if (json) return print(field ? { [field]: info[field] } : info)
  if (field) return print(infoText(info, field))
  for (const f of INFO_FIELDS) print(f + ": " + infoText(info, f))
}

// ── bluetooth ───────────────────────────────────────────────────────────

const ADDRESS = /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/

// "Key: value" lines (tab-indented in bluetoothctl) → { key: value }
function keyValues(text) {
  const out = {}
  for (const line of text.split("\n")) {
    const m = /^\s*([^:]+?):\s*(.*)$/.exec(line)
    if (m && !(m[1] in out)) out[m[1]] = m[2].trim()
  }
  return out
}

function btShow() {
  const r = run("bluetoothctl", ["show"])
  if (r.code !== 0 || /No default controller/i.test(r.out + r.err) || !/^Controller /m.test(r.out)) return null
  const kv = keyValues(r.out)
  return { name: kv.Alias || kv.Name || "", address: (/^Controller\s+(\S+)/m.exec(r.out) || [])[1] || "",
    powered: kv.Powered === "yes", discoverable: kv.Discoverable === "yes" }
}

function btAdapter() {
  const a = btShow()
  if (!a) fail("no Bluetooth adapter")
  return a
}

// bluetoothctl prints failures and still exits 0 in some versions
function btRun(args, what, timeout) {
  const r = run("bluetoothctl", args, undefined, timeout || 25000)
  const text = r.out + r.err
  if (r.code !== 0 || /Failed|not available|org\.bluez\.Error|No default controller/i.test(text)) {
    const line = text.split("\n").map(s => s.trim()).filter(s => /Failed|Error|not available|No default/i.test(s)).pop()
    fail(what + ": " + (line || reason(r)).replace(/^\[[^\]]*\]#?\s*/, ""))
  }
  return r.out
}

function btDevices() {
  btAdapter()
  const list = []
  for (const line of btRun(["devices"], "devices").split("\n")) {
    const m = /^Device\s+(\S+)\s*(.*)$/.exec(line.trim())
    if (!m || !ADDRESS.test(m[1])) continue
    const kv = keyValues(btRun(["info", m[1]], "device " + m[1]))
    const battery = /\((\d+)\)/.exec(kv["Battery Percentage"] || "")
    // named: the device gave a name (without one, BlueZ's alias is the address with dashes)
    list.push({ name: kv.Alias || kv.Name || m[2] || m[1], address: m[1], icon: kv.Icon || "", named: !!kv.Name,
      paired: kv.Paired === "yes", connected: kv.Connected === "yes", battery: battery ? Number(battery[1]) : null })
  }
  return list.sort((a, b) => (b.connected - a.connected) || (b.paired - a.paired) || a.name.localeCompare(b.name))
}

function btSwitch(what, field, words) {
  if (words.length === 0) return print(btAdapter()[field] ? "on" : "off")
  const on = onOff(words[0], "nagi bluetooth " + what)
  btAdapter()
  btRun([what, on ? "on" : "off"], "Bluetooth " + what + " " + words[0])
  print("nagi: Bluetooth " + (what === "power" ? "" : what + " ") + words[0])
}

// bluetoothctl's own text, plain: no colours, no carriage returns
const plainText = s => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").replace(/\x01|\x02|\r/g, "")

// `nagi bluetooth scan [seconds]`: discovery for that long (bluetoothctl --timeout), the found
// devices show in `devices` (paired false). SIGTERM / SIGINT stop it at once (the settings
// page stops it when it is left): bluetoothctl exits, and BlueZ ends the discovery it began.
function btScan(words) {
  const secs = words.length ? Number(words[0]) : 10
  if (words.length > 1 || !Number.isInteger(secs) || secs < 1 || secs > 120) fail("usage: nagi bluetooth scan [seconds 1-120]")
  if (!btAdapter().powered) fail("scan: Bluetooth is off")
  const child = spawn("bluetoothctl", ["--timeout", String(secs), "scan", "on"], { stdio: ["ignore", "ignore", "pipe"] })
  let err = ""
  child.stderr.on("data", d => { err += d })
  const stop = () => child.kill("SIGTERM")
  process.on("SIGTERM", stop)
  process.on("SIGINT", stop)
  child.on("error", e => fail("scan: " + e.message))
  child.on("exit", (code, signal) => {
    if (code && !signal) fail("scan: " + (plainText(err).trim().split("\n").pop() || "failed (" + code + ")"))
    print("nagi: scan ended")
  })
}

// `nagi bluetooth pair <address>`: bluetoothctl in its interactive mode (commands on stdin), so
// its agent can show the code: "nagi: code 482913" is printed as soon as the device gives one
// (a passkey to compare or type on the device; the comparison is accepted here, the device
// confirms it), then the device is trusted ("nagi: paired <address>") and connected
// ("nagi: connected <address>"; not with connect false: --no-connect). A device that wants a
// code typed here is refused. SIGTERM / SIGINT cancel the pairing (cancel-pairing), as does
// 60 s without an answer. Paired but not connected: exit 1, "nagi: connect <address>: <why>"
// (the device stays paired).
function btPair(address, connect) {
  btAdapter()
  const child = spawn("bluetoothctl", [], { stdio: ["pipe", "pipe", "pipe"] })
  const send = line => { if (child.stdin.writable) child.stdin.write(line + "\n") }
  let buf = "", ended = false, confirmed = false, authorized = false, code = "", stage = "pair"
  const showCode = c => { if (c !== code) { code = c; print("nagi: code " + c) } }
  const end = (ok, msg) => {
    if (ended) return
    ended = true
    clearTimeout(timer)
    // once paired, a failure is the connection's: the pairing stays
    if (!ok && stage !== "connect") send("cancel-pairing " + address)
    send("quit")
    child.stdin.end()
    setTimeout(() => child.kill("SIGTERM"), 1500).unref()
    if (ok) print(msg)
    else {
      console.error("nagi: " + (stage === "connect" ? "connect " : "pair ") + address + ": " + msg)
      process.exitCode = 1
    }
  }
  const look = (text, whole) => {
    let m
    // a prompt (true: it is answered, the partial line can go)
    if ((m = /Confirm passkey (\d+)/i.exec(text))) {
      showCode(m[1])
      if (!confirmed) send("yes")
      confirmed = true
      return true
    } else if ((m = /(?:Passkey|PIN code):\s*(\d+)/i.exec(text)) && !/Enter|Request/i.test(text)) {
      showCode(m[1])
      return true
    } else if (/Enter (passkey|PIN code)|Request (passkey|PIN)/i.test(text)) {
      end(false, "the device wants a code typed here (not supported)")
      return true
    } else if (/Authorize service/i.test(text)) {
      if (!authorized) send("yes")
      authorized = true
      return true
    } else if (whole && /Pairing successful/i.test(text) && stage === "pair") {
      stage = "trust"
      send("trust " + address)
    } else if (whole && stage === "trust" && /trust succeeded/i.test(text)) {
      if (!connect) return end(true, "nagi: paired " + address)
      print("nagi: paired " + address)
      stage = "connect"
      send("connect " + address)
    } else if (whole && stage === "connect" && /Connection successful/i.test(text)) {
      end(true, "nagi: connected " + address)
    } else if (whole && /Failed to pair|Failed to trust|Failed to connect|org\.bluez\.Error|not available/i.test(text)) {
      end(false, text.replace(/^\[[^\]]*\]#?\s*/, "").trim())
    }
  }
  child.stdout.on("data", d => {
    buf += plainText(String(d))
    const lines = buf.split("\n")
    buf = lines.pop()
    for (const l of lines) look(l, true)
    // a prompt waits without a newline
    if (buf && look(buf, false)) buf = ""
  })
  child.on("error", e => fail("pair: " + e.message))
  child.on("exit", () => { if (!ended) end(false, "bluetoothctl ended") })
  const timer = setTimeout(() => end(false, "no answer from the device"), 60000)
  const cancel = () => end(false, "cancelled")
  process.on("SIGTERM", cancel)
  process.on("SIGINT", cancel)
  send("default-agent")
  send("pair " + address)
}

function bluetooth(words) {
  const [verb, ...rest] = words
  if (verb === "power") return btSwitch("power", "powered", rest)
  if (verb === "discoverable") return btSwitch("discoverable", "discoverable", rest)
  if (verb === "adapter") {
    const [, json] = takeJson(rest)
    const a = btShow()
    return print(json ? a : a ? a.name || a.address : "None")
  }
  // the Discoverable row's detail
  if (verb === "visible-as") {
    const a = btShow()
    return print(a ? "Visible as \u201c" + (a.name || a.address) + "\u201d" : "No adapter")
  }
  if (verb === "devices") {
    const [, json] = takeJson(rest)
    const list = btDevices()
    if (json) return print(list)
    for (const d of list)
      print(d.address + "  " + d.name + (d.connected ? "  connected" : d.paired ? "  paired" : "") + (d.battery !== null ? "  " + d.battery + "%" : ""))
    return
  }
  if (verb === "scan") return btScan(rest)
  if (verb === "pair") {
    const words2 = rest.filter(w => w !== "--no-connect")
    if (words2.length !== 1 || !ADDRESS.test(words2[0])) fail("usage: nagi bluetooth pair <address> [--no-connect]")
    return btPair(words2[0], words2.length === rest.length)
  }
  const acts = { connect: "connect", disconnect: "disconnect", forget: "remove" }
  if (acts[verb]) {
    if (rest.length !== 1 || !ADDRESS.test(rest[0])) fail("usage: nagi bluetooth " + verb + " <address>")
    btAdapter()
    btRun([acts[verb], rest[0]], verb + " " + rest[0])
    return print("nagi: " + { connect: "connected", disconnect: "disconnected", forget: "forgot" }[verb] + " " + rest[0])
  }
  fail("usage: nagi bluetooth power|discoverable [on|off] | adapter [--json] | visible-as | devices [--json] | scan [seconds] | pair <address> [--no-connect] | connect|disconnect|forget <address>")
}

// ── audio devices ───────────────────────────────────────────────────────

function audioList(kind) {
  const what = kind === "outputs" ? "sinks" : "sources"
  let list
  try {
    list = JSON.parse(must("pactl", ["-f", "json", "list", what], "audio " + kind))
  } catch (e) {
    fail("pactl: unreadable output (needs pactl 16 or later)")
  }
  const def = must("pactl", [kind === "outputs" ? "get-default-sink" : "get-default-source"], "default " + kind).trim()
  return list
    .filter(d => kind === "outputs" || !(d.monitor_of_sink && d.monitor_of_sink !== "n/a") && !/\.monitor$/.test(d.name))
    .map(d => {
      const ch = d.volume && Object.values(d.volume)[0]
      const pct = ch && typeof ch.value_percent === "string" ? parseInt(ch.value_percent) : null
      return { value: d.name, label: d.description || d.name, id: d.name, default: d.name === def, volume: pct, muted: !!d.mute }
    })
}

function audioDevices(words) {
  const [rest, json] = takeJson(words)
  const verb = rest[0]
  if ((verb === "outputs" || verb === "inputs") && rest.length === 1) {
    const list = audioList(verb)
    if (json) return print(list)
    for (const d of list) print((d.default ? "* " : "  ") + d.id + "  " + d.label)
    return
  }
  if ((verb === "output" || verb === "input") && rest.length <= 2) {
    const kind = verb + "s"
    if (rest.length === 1) {
      const d = audioList(kind).find(d => d.default)
      return print(d ? d.id : must("pactl", [verb === "output" ? "get-default-sink" : "get-default-source"], "default " + verb).trim())
    }
    const d = audioList(kind).find(d => d.id === rest[1])
    if (!d) fail("no audio " + verb + " '" + rest[1] + "' (nagi audio " + kind + ")")
    must("pactl", [verb === "output" ? "set-default-sink" : "set-default-source", d.id], "audio " + verb)
    return print("nagi: audio " + verb + " " + d.label)
  }
  fail("usage: nagi audio outputs|inputs [--json] | output|input [<id>]")
}

// ── power profiles ──────────────────────────────────────────────────────

const PROFILE_LABELS = { "power-saver": "Saver", balanced: "Balanced", performance: "Performance" }

function profiles() {
  const list = []
  for (const line of must("powerprofilesctl", ["list"], "power profiles").split("\n")) {
    const m = /^(\*?)\s*([a-z][a-z-]*):\s*$/.exec(line)
    if (m) list.push({ value: m[2], label: PROFILE_LABELS[m[2]] || m[2], active: m[1] === "*" })
  }
  // as the battery panel: Saver, Balanced, Performance (one it doesn't know comes last)
  const order = Object.keys(PROFILE_LABELS)
  const at = p => { const i = order.indexOf(p.value); return i < 0 ? order.length : i }
  return list.sort((a, b) => at(a) - at(b))
}

function powerProfile(words) {
  const [rest, json] = takeJson(words)
  if (rest.length === 0) return print(must("powerprofilesctl", ["get"], "power profile").trim())
  if (rest[0] === "list" && rest.length === 1) {
    const list = profiles()
    if (json) return print(list)
    for (const p of list) print((p.active ? "* " : "  ") + p.value)
    return
  }
  if (rest.length === 1) {
    if (!profiles().some(p => p.value === rest[0])) fail("no power profile '" + rest[0] + "' (nagi power profile list)")
    must("powerprofilesctl", ["set", rest[0]], "power profile " + rest[0])
    return print("nagi: power profile " + rest[0])
  }
  fail("usage: nagi power profile [list [--json] | <profile>]")
}

// ── battery ─────────────────────────────────────────────────────────────

const BATTERY_FIELDS = ["percent", "state", "time", "health"]
const STATES = { charging: "Charging", discharging: "Discharging", "fully-charged": "Full", "pending-charge": "Not charging",
  "pending-discharge": "Not discharging", empty: "Empty" }

// "3.4 hours", "25.0 minutes" → seconds
function upowerTime(s) {
  const m = /^([\d.]+)\s*(second|minute|hour|day)/.exec(s || "")
  if (!m) return null
  return Math.round(Number(m[1]) * { second: 1, minute: 60, hour: 3600, day: 86400 }[m[2]])
}

function batteryInfo() {
  const dev = must("upower", ["-e"], "upower").split("\n").map(s => s.trim()).find(s => /\/battery_/.test(s))
  if (!dev) return { present: false, percent: null, state: null, timeToEmpty: null, timeToFull: null, health: null }
  const kv = keyValues(must("upower", ["-i", dev], "battery"))
  const num = s => s === undefined ? null : Math.round(parseFloat(s))
  return { present: kv.present !== "no", percent: num(kv.percentage), state: kv.state || null,
    timeToEmpty: upowerTime(kv["time to empty"]), timeToFull: upowerTime(kv["time to full"]),
    health: kv.capacity !== undefined ? num(kv.capacity) : null }
}

function duration(s) {
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60)
  return h > 0 ? h + " h " + m + " min" : m + " min"
}

function batteryText(b, field) {
  if (!b.present) return "No battery"
  if (field === "percent") return b.percent === null ? "Unknown" : b.percent + "%"
  if (field === "state") return STATES[b.state] || (b.state ? b.state[0].toUpperCase() + b.state.slice(1) : "Unknown")
  if (field === "health") return b.health === null ? "Unknown" : b.health + "%"
  if (b.timeToEmpty) return duration(b.timeToEmpty) + " left"
  if (b.timeToFull) return duration(b.timeToFull) + " to full"
  return "—"
}

function battery(words) {
  const [rest, json] = takeJson(words)
  if (rest[0] !== "info" || rest.length > 2 || (rest[1] && BATTERY_FIELDS.indexOf(rest[1]) < 0))
    fail("usage: nagi battery info [" + BATTERY_FIELDS.join("|") + "] [--json]")
  const b = batteryInfo()
  const field = rest[1]
  if (json) return print(field === "time" ? { timeToEmpty: b.timeToEmpty, timeToFull: b.timeToFull } : field ? { [field]: b[field] } : b)
  if (field) return print(batteryText(b, field))
  for (const f of BATTERY_FIELDS) print(f + ": " + batteryText(b, f))
}

// ── time zone, locale ───────────────────────────────────────────────────

function zones() {
  return must("timedatectl", ["list-timezones"], "time zones").split("\n").map(s => s.trim()).filter(Boolean)
}

function timezone(words) {
  const [rest, json] = takeJson(words)
  if (rest.length === 0) return print(must("timedatectl", ["show", "-p", "Timezone", "--value"], "time zone").trim())
  if (rest[0] === "list" && rest.length === 1) {
    const list = zones()
    return print(json ? list.map(z => ({ value: z, label: z.replace(/_/g, " ") })) : list.join("\n"))
  }
  if (rest.length === 1) {
    if (zones().indexOf(rest[0]) < 0) fail("no time zone '" + rest[0] + "' (nagi timezone list)")
    must("timedatectl", ["set-timezone", rest[0]], "time zone " + rest[0])
    return print("nagi: time zone " + rest[0])
  }
  fail("usage: nagi timezone [list [--json] | <zone>]")
}

const LOCALE_VARS = ["LANG", "LANGUAGE", "LC_CTYPE", "LC_NUMERIC", "LC_TIME", "LC_COLLATE", "LC_MONETARY", "LC_MESSAGES",
  "LC_PAPER", "LC_NAME", "LC_ADDRESS", "LC_TELEPHONE", "LC_MEASUREMENT", "LC_IDENTIFICATION", "LC_ALL"]

// `nagi locale clock|week-start`: what "Automatic" is in Settings › Date & time (settings.json
// clock.*), by the rules the shell uses
function automaticClock(what, json) {
  const ctx = vm.createContext({})
  vm.runInContext(fs.readFileSync(path.join(root, "shell/js/clock.js"), "utf8"), ctx, { filename: "clock.js" })
  const name = ctx.localeName(process.env.LC_TIME, process.env.LANG)
  if (!json) return print(ctx.automaticText(what, name))
  const { hour12, firstDay } = ctx.ofLocale(name)
  print({ locale: name || null, value: what === "clock" ? (hour12 ? "12h" : "24h") : ctx.DAYS[firstDay].toLowerCase() })
}

function locale(words) {
  const [rest, json] = takeJson(words)
  if (rest.length === 1 && (rest[0] === "clock" || rest[0] === "week-start")) return automaticClock(rest[0], json)
  const env = {}
  for (const k of LOCALE_VARS) if (process.env[k]) env[k] = process.env[k]
  if (rest.length === 1) {
    if (LOCALE_VARS.indexOf(rest[0]) < 0) fail("usage: nagi locale [" + LOCALE_VARS.join("|") + "|clock|week-start] [--json]")
    return print(json ? { [rest[0]]: env[rest[0]] || null } : env[rest[0]] || "Not set")
  }
  if (rest.length > 1) fail("usage: nagi locale [LANG|LC_…|clock|week-start] [--json]")
  if (json) return print(env)
  for (const k of Object.keys(env)) print(k + "=" + env[k])
}

// ── default apps ────────────────────────────────────────────────────────

// each role's MIME types, the first is the one asked for and always set; the others are
// set only when the app lists them, or is one of Nagi's list for that role (default/nagi/apps.json:
// Zed lists only text/plain and opens them all, VS Code not even that). browser: xdg-settings; terminal: settings.json
const ROLES = {
  browser: ["x-scheme-handler/http", "x-scheme-handler/https", "text/html"],
  files: ["inode/directory"],
  editor: ["text/plain", "text/markdown", "text/x-log", "application/json", "application/x-shellscript", "text/x-python",
    "text/x-csrc", "text/x-chdr", "text/x-c++src", "application/xml", "text/css", "text/javascript", "application/toml", "application/yaml"],
  image: ["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp", "image/svg+xml", "image/tiff", "image/avif", "image/heic"],
  video: ["video/mp4", "video/x-matroska", "video/webm", "video/quicktime", "video/x-msvideo", "video/mpeg", "video/ogg"],
  audio: ["audio/mpeg", "audio/flac", "audio/ogg", "audio/x-wav", "audio/wav", "audio/mp4", "audio/aac", "audio/opus", "audio/x-vorbis+ogg"],
  pdf: ["application/pdf"],
  mail: ["x-scheme-handler/mailto"],
  terminal: [],
}
const ROLE_LABELS = { browser: "Web browser", files: "Files", editor: "Text editor", image: "Images", video: "Video",
  audio: "Music", pdf: "PDF", mail: "Mail", terminal: "Terminal" }

function role(name) {
  if (!Object.prototype.hasOwnProperty.call(ROLES, name)) fail("no role '" + name + "' (" + Object.keys(ROLES).join(", ") + ")")
  return name
}

function handlers(r) {
  const entries = desktopEntries()
  const known = appList(root).apps.filter(a => a.roles.indexOf(r) >= 0).map(a => a.desktop)
  const fits = r === "terminal" ? e => e.categories.indexOf("TerminalEmulator") >= 0
    : r === "browser" ? e => e.mime.indexOf("x-scheme-handler/http") >= 0 || e.mime.indexOf("x-scheme-handler/https") >= 0
    : e => e.mime.indexOf(ROLES[r][0]) >= 0
  return entries.filter(e => known.indexOf(e.id) >= 0 || fits(e))
    .map(e => ({ value: e.id, label: e.name, mime: e.mime, exec: e.exec, icon: e.icon, known: known.indexOf(e.id) >= 0 }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.value.localeCompare(b.value))
}

// `nagi settings …` of this repo (the terminal is a settings.json key)
function nagiSettings(args) {
  return run(path.join(root, "bin", "nagi"), ["settings"].concat(args))
}

function defaultOf(r) {
  if (r === "browser") return run("xdg-settings", ["get", "default-web-browser"]).out.trim()
  if (r === "terminal") return nagiSettings(["get", "settings.apps.terminal"]).out.trim()
  return run("xdg-mime", ["query", "default", ROLES[r][0]]).out.trim()
}

// The Open and Save dialogs of the apps that ask the portal follow the default file manager: its own
// when it has one (apps.json `picker`), else GTK's. Only the FileChooser line of the portals' choice
// changes. A choice Nagi doesn't know, or a link (a dotfiles repo's), is the user's: said, left alone.
const PICKER = "org.freedesktop.impl.portal.FileChooser"

function followPicker(app) {
  const list = appList(root).apps.filter(a => a.picker)
  const mine = (list.find(a => a.desktop === app.value) || {}).picker
  const want = mine && pickerReady(mine, app) ? mine.portal : "gtk"
  const dir = path.join(process.env.XDG_CONFIG_HOME || path.join(process.env.HOME || "", ".config"), "xdg-desktop-portal")
  const there = f => fs.lstatSync(f, { throwIfNoEntry: false })
  const own = ["hyprland-portals.conf", "portals.conf"].map(n => path.join(dir, n)).find(there)
  const file = own || path.join(dir, "hyprland-portals.conf")
  let text
  try { text = fs.readFileSync(own || path.join(root, "default/xdg-desktop-portal/hyprland-portals.conf"), "utf8") } catch (e) {
    return console.error("nagi: the Open and Save dialogs stay as they are: can't read " + file)
  }
  const lines = text.split("\n")
  const start = lines.findIndex(l => l.trim() === "[preferred]")
  const next = lines.findIndex((l, i) => i > start && /^\s*\[/.test(l))
  const at = lines.findIndex((l, i) => i > start && (next < 0 || i < next) && l.split("=")[0].trim() === PICKER)
  const now = at < 0 ? "" : lines[at].slice(lines[at].indexOf("=") + 1).split(";").map(x => x.trim()).filter(Boolean)[0] || ""
  if (now === want || (!now && want === "gtk")) return
  const line = PICKER + "=" + (want === "gtk" ? "gtk" : want + ";gtk")
  if ((now && now !== "gtk" && !list.some(a => a.picker.portal === now)) || start < 0 || (own && there(own).isSymbolicLink()))
    return console.error("nagi: the Open and Save dialogs stay as they are: " + file + " is yours. To change them: " + line)
  if (at < 0) lines.splice(start + 1, 0, line)
  else lines[at] = line
  writeWhole(file, lines.join("\n"))
  // the portal reads it when it starts. In nested, systemd is the real session's
  if (process.env.NAGI_NESTED !== "1" && has("systemctl")) {
    const r = run("systemctl", ["--user", "try-restart", "xdg-desktop-portal.service"])
    if (r.code !== 0) console.error("nagi: log out and in to have the new Open and Save dialogs (" + reason(r) + ")")
  }
  print("nagi: Open and Save dialogs: " + (want === "gtk" ? "GTK's" : app.label + "'s"))
}

function writeWhole(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = file + ".nagi-" + process.pid
  fs.writeFileSync(tmp, text)
  fs.renameSync(tmp, file)
}

// is the file manager's portal registered? One with `args` that isn't (Strata's package doesn't
// do it) is, here, in the user's data folder: its .portal and the D-Bus service that starts it
function pickerReady(picker, app) {
  const rel = "xdg-desktop-portal/portals/" + picker.portal + ".portal"
  if (dataDirs().some(d => fs.existsSync(path.join(d, rel)))) return true
  if (!picker.args) return false
  const word = (/^\s*(?:"([^"]+)"|(\S+))/.exec(app.exec) || []).slice(1).find(Boolean) || ""
  const bin = word.startsWith("/") ? word
    : String(process.env.PATH || "").split(":").filter(Boolean).map(d => path.join(d, word)).find(f => word && fs.existsSync(f))
  // a D-Bus service file has no quoting
  if (!bin || !fs.existsSync(bin) || /[\s"'\\]/.test(bin)) return false
  const name = "org.freedesktop.impl.portal.desktop." + picker.portal
  const data = dataDirs()[0]
  writeWhole(path.join(data, "dbus-1/services", name + ".service"), "[D-BUS Service]\nName=" + name + "\nExec=" + bin + " " + picker.args + "\n")
  writeWhole(path.join(data, rel), "[portal]\nDBusName=" + name + "\nInterfaces=" + PICKER + ";\n")
  if (process.env.NAGI_NESTED !== "1" && has("systemctl")) run("systemctl", ["--user", "reload", "dbus.service"])
  return true
}

function defaultApp(words) {
  const [rest, json] = takeJson(words)
  const [verb, ...args] = rest
  if (verb === "roles" && args.length === 0) {
    const list = Object.keys(ROLES).map(r => ({ value: r, label: ROLE_LABELS[r], mime: ROLES[r] }))
    return print(json ? list : list.map(r => r.value).join("\n"))
  }
  if (verb === "list" && args.length === 1) {
    const list = handlers(role(args[0])).map(h => ({ value: h.value, label: h.label, icon: h.icon }))
    return print(json ? list : list.map(h => h.value + "  " + h.label).join("\n"))
  }
  if (verb === "set" && args.length === 2) {
    const r = role(args[0])
    const app = handlers(r).find(h => h.value === args[1])
    if (!app) fail(args[1] + " can't be the " + ROLE_LABELS[r].toLowerCase() + " app (nagi default-app list " + r + ")")
    if (r === "browser") must("xdg-settings", ["set", "default-web-browser", app.value], "default browser")
    else if (r === "terminal") {
      const out = nagiSettings(["set", "settings.apps.terminal", app.value])
      if (out.code !== 0) fail(reason(out).replace(/^nagi: /, ""))
    } else {
      const mimes = ROLES[r].filter((m, i) => i === 0 || app.known || app.mime.indexOf(m) >= 0)
      must("xdg-mime", ["default", app.value].concat(mimes), "default " + r)
      if (r === "files") followPicker(app)
    }
    return print("nagi: " + r + " " + app.value)
  }
  // the configured terminal's program, for bin/nagi to run things in (empty: none set)
  if (verb === "_terminal-command" && args.length === 0) {
    const id = defaultOf("terminal")
    const app = id && handlers("terminal").find(h => h.value === id)
    const bin = app ? (app.exec.match(/^\s*("([^"]+)"|\S+)/) || [])[2] || (app.exec.match(/^\s*(\S+)/) || [])[1] : ""
    return print(bin || "")
  }
  // every role's app at once, as JSON; the terminal's is the one in use when none is chosen (nagi apps)
  if (verb === "_all" && args.length === 0) {
    const all = {}
    for (const r of Object.keys(ROLES)) all[r] = defaultOf(r)
    if (!handlers("terminal").some(h => h.value === all.terminal)) all.terminal = automaticTerminal()
    return print(all)
  }
  // the terminal in use while none is chosen: its desktop id (else its program's name), empty: none
  if (verb === "automatic" && args.length === 1 && args[0] === "terminal") return print(automaticTerminal())
  if (verb && args.length === 0 && Object.prototype.hasOwnProperty.call(ROLES, verb)) return print(defaultOf(verb))
  fail("usage: nagi default-app roles | list <role> [--json] | <role> | set <role> <desktop-id> | automatic terminal")
}

function automaticTerminal() {
  const bin = path.basename(run(path.join(root, "bin", "nagi"), ["_first-terminal"]).out.trim())
  const own = bin === "xdg-terminal-exec" ? run(bin, ["--print-id"]).out.trim().split(/[\n:]/)[0] : ""
  const app = !own && handlers("terminal").find(h => path.basename(h.exec.split(/\s+/)[0] || "") === bin)
  return own || (app ? app.value : bin)
}

// ── main ────────────────────────────────────────────────────────────────

const [area, ...words] = process.argv.slice(2)
const areas = { wifi, airplane, network, bluetooth, "audio-devices": audioDevices, "power-profile": powerProfile,
  battery, timezone, locale, "default-app": defaultApp }
const tools = { wifi: "nmcli", network: "nmcli", airplane: "rfkill", bluetooth: "bluetoothctl", "audio-devices": "pactl",
  "power-profile": "powerprofilesctl", battery: "upower", timezone: "timedatectl" }
if (!areas[area]) fail("usage: nagi-system.mjs " + Object.keys(areas).join("|") + " …")
if (tools[area]) need(tools[area])
areas[area](words)
