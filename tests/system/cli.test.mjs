// bin/nagi's system commands (bin/nagi-system.mjs and the audio / volume ones in bash)
// against tests/fake-bin: what each one asks the tools (calls.log) and what it changes
// in the fake state. Nothing here reaches the real Wi-Fi, Bluetooth, audio, power, time
// zone or mimeapps.
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, chmodSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const nagi = join(repo, "bin/nagi")
const TOOLS = ["nmcli", "rfkill", "bluetoothctl", "wpctl", "pactl", "powerprofilesctl", "upower", "timedatectl", "xdg-mime", "xdg-settings"]

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-system-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const fake = join(dir, "fake"), bin = join(dir, "bin")
  for (const d of [join(dir, "config"), join(dir, "run"), join(dir, "xdg"), bin]) mkdirSync(d)
  // hyprctl: getoption only (the Input page), never the real one
  writeFileSync(join(bin, "hyprctl"), "#!/bin/sh\necho '{\"option\": \"x\", \"int\": 0, \"set\": false}'\n")
  chmodSync(join(bin, "hyprctl"), 0o755)
  const env = { PATH: bin + ":" + fakeBin + ":" + process.env.PATH, HOME: dir,
    NAGI_CONFIG_DIR: join(dir, "config"), XDG_CONFIG_HOME: join(dir, "xdg"), XDG_RUNTIME_DIR: join(dir, "run"),
    NAGI_FAKE_SYSTEM: fake, NAGI_APP_DIRS: join(repo, "tests/fake-apps"), LANG: "en_US.UTF-8", LC_TIME: "en_GB.UTF-8" }
  assertFakes(env)
  const run = (args, input) => spawnSync(nagi, args, { encoding: "utf8", env, input: input || "" })
  const ok = (args, input) => {
    const r = run(args, input)
    assert.equal(r.status, 0, args.join(" ") + ": " + r.stderr)
    return r.stdout.trim()
  }
  const no = (args, re, input) => {
    const r = run(args, input)
    assert.equal(r.status, 1, args.join(" ") + " should fail")
    if (re) assert.match(r.stderr, re)
    return r.stderr
  }
  let seen = 0
  // the calls since the last look
  const calls = () => {
    const all = existsSync(join(fake, "calls.log")) ? readFileSync(join(fake, "calls.log"), "utf8").trim().split("\n").map(l => JSON.parse(l)) : []
    const out = all.slice(seen)
    seen = all.length
    return out
  }
  const state = () => JSON.parse(readFileSync(join(fake, "state.json"), "utf8"))
  const edit = f => {
    ok(["wifi", "radio"]) // makes the state file from the seed
    const s = state()
    f(s)
    writeFileSync(join(fake, "state.json"), JSON.stringify(s))
    calls()
  }
  return { dir, run, ok, no, calls, state, edit }
}

const writes = list => list.filter(c => !/^(-t|-g|-J|-e|-i|-f|show|get|get-volume|get-default-sink|get-default-source|list|list-timezones|query|devices|info)$/.test(c.args[0]) &&
  !(c.tool === "nmcli" && c.args[0] === "radio" && c.args.length === 2) &&
  !(c.tool === "nmcli" && c.args[0] === "networking" && c.args[1] === "connectivity") && c.tool !== "getent")

test("wifi: radio, list, connect (open, known, new with a password), disconnect, forget", t => {
  const { ok, no, calls, state } = setup(t)
  assert.equal(ok(["wifi", "radio"]), "on")
  const list = JSON.parse(ok(["wifi", "list", "--json"]))
  assert.deepEqual(list[0], { ssid: "Nagi Home", signal: 82, security: "WPA2", known: true, active: true, inRange: true, ip: "10.0.0.23", portal: false })
  assert.deepEqual(list.map(n => n.ssid), ["Nagi Home", "Nagi Cafe", "Nagi Office", "Nagi Lab", "Nagi Hotspot"])
  // saved, out of range: last, its security from the profile
  assert.deepEqual(list[4], { ssid: "Nagi Hotspot", signal: 0, security: "WPA2", known: true, active: false, inRange: false, ip: null, portal: false })
  no(["wifi", "connect", "Nagi Hotspot"], /no network 'Nagi Hotspot' in range|activation failed/)
  // --rescan: nmcli scans first
  calls()
  ok(["wifi", "list", "--rescan"])
  assert.ok(calls().some(c => c.tool === "nmcli" && c.args.slice(-2).join(" ") === "--rescan yes"))
  calls()
  // --no-rescan: never waits for a scan
  ok(["wifi", "list", "--no-rescan"])
  assert.ok(calls().some(c => c.tool === "nmcli" && c.args.slice(-2).join(" ") === "--rescan no"))
  no(["wifi", "list", "--rescan", "--no-rescan"], /usage/)
  assert.equal(ok(["wifi", "radio", "off"]), "nagi: Wi-Fi off")
  assert.deepEqual(calls().filter(c => c.args[0] === "radio"), [{ tool: "nmcli", args: ["radio", "wifi", "off"] }])
  assert.equal(state().wifi.radio, false)
  ok(["wifi", "radio", "on"])
  calls()
  ok(["wifi", "connect", "Nagi Cafe"])
  assert.deepEqual(writes(calls()), [{ tool: "nmcli", args: ["device", "wifi", "connect", "Nagi Cafe"] }])
  assert.equal(state().wifi.active, "Nagi Cafe")
  // NetworkManager keeps a profile for it: known from now on
  assert.ok(JSON.parse(ok(["wifi", "list", "--json"])).find(n => n.ssid === "Nagi Cafe").known)
  calls()
  ok(["wifi", "connect", "Nagi Home"])
  assert.deepEqual(writes(calls()), [{ tool: "nmcli", args: ["connection", "up", "uuid", "11111111-1111-4111-8111-111111111111"] }])
  no(["wifi", "connect", "Nagi Office"], /needs a password: .*--password-stdin/)
  no(["wifi", "connect", "Nowhere"], /no network 'Nowhere' in range/)
  // a wrong password: refused, and the new profile doesn't stay
  calls()
  no(["wifi", "connect", "Nagi Office", "--password-stdin"], /Secrets were required/, "nope\n")
  const w = writes(calls())
  assert.deepEqual(w.map(c => c.args.slice(0, 2)), [["connection", "add"], ["connection", "up"], ["connection", "delete"]])
  assert.ok(w[0].args.includes("wpa-psk"))
  assert.deepEqual(w[1].args.slice(-2), ["passwd-file", "/dev/stdin"])
  assert.equal(state().wifi.saved.length, 3)
  ok(["wifi", "connect", "Nagi Office", "--password-stdin"], "nagitest\n")
  assert.equal(state().wifi.active, "Nagi Office")
  calls()
  ok(["wifi", "connect", "Nagi Lab", "--password-stdin"], "nagitest\n")
  assert.ok(writes(calls()).find(c => c.args[1] === "add").args.includes("sae"), "WPA3 only: sae")
  // disconnect: the network stays saved
  calls()
  ok(["wifi", "disconnect"])
  assert.deepEqual(writes(calls()), [{ tool: "nmcli", args: ["device", "disconnect", "wlan0"] }])
  assert.equal(state().wifi.active, "")
  const lab = JSON.parse(ok(["wifi", "list", "--json"])).find(n => n.ssid === "Nagi Lab")
  assert.deepEqual([lab.active, lab.known], [false, true])
  assert.equal(ok(["wifi", "disconnect"]), "nagi: Wi-Fi is not connected")
  ok(["wifi", "forget", "Nagi Office"])
  assert.ok(!state().wifi.saved.some(c => c.ssid === "Nagi Office"))
  no(["wifi", "forget", "Nagi Office"], /no saved network/)
})

test("wifi list: one question for every saved network, however many (47a)", t => {
  const { ok, calls, edit } = setup(t)
  edit(s => {
    for (let i = 0; i < 15; i++) s.wifi.saved.push({ uuid: "66666666-6666-4666-8666-0000000000" + String(i).padStart(2, "0"), name: "P" + i, ssid: "a:b \\ " + i, keyMgmt: i ? "sae" : "" })
  })
  const list = JSON.parse(ok(["wifi", "list", "--json"]))
  assert.equal(calls().filter(c => c.tool === "nmcli").length, 5)
  assert.equal(list.filter(n => !n.inRange).length, 16)
  assert.deepEqual(list.filter(n => n.ssid === "a:b \\ 0" || n.ssid === "a:b \\ 3").map(n => n.security), ["", "WPA3"])
})

test("the Wi-Fi password never reaches an argument or a file", t => {
  const s = setup(t)
  s.ok(["wifi", "connect", "Nagi Lab", "--password-stdin"], "nagitest\n")
  s.no(["wifi", "connect", "Nagi Office", "--password-stdin"], null, "secret-typo\n")
  const fake = join(s.dir, "fake")
  assert.ok(!readFileSync(join(fake, "calls.log"), "utf8").includes("nagitest"))
  assert.ok(!readFileSync(join(fake, "calls.log"), "utf8").includes("secret-typo"))
  assert.ok(!readFileSync(join(fake, "state.json"), "utf8").includes("secret-typo"))
})

test("airplane and network info", t => {
  const { dir, ok, calls, state, edit } = setup(t)
  assert.equal(ok(["airplane"]), "off")
  ok(["airplane", "on"])
  assert.deepEqual(writes(calls()), [{ tool: "rfkill", args: ["block", "all"] }])
  // 44e: the intent the OSD reads (airplane mode, not the last radio turned off by hand)
  const intent = readFileSync(join(dir, "run/nagi/airplane-intent"), "utf8")
  assert.match(intent, /^on [0-9]{13}\n$/)
  assert.ok(Math.abs(Date.now() - Number(intent.split(" ")[1])) < 60000)
  assert.equal(ok(["airplane"]), "on")
  assert.equal(state().wifi.active, "")
  assert.equal(ok(["network", "info", "ssid"]), "Not connected")
  ok(["airplane", "off"])
  ok(["wifi", "connect", "Nagi Home"])
  assert.equal(ok(["network", "info", "ip"]), "10.0.0.23")
  assert.equal(ok(["network", "info", "ssid"]), "Nagi Home")
  assert.equal(ok(["network", "info", "wired"]), "Not connected")
  assert.deepEqual(JSON.parse(ok(["network", "info", "--json"])), { iface: "wlan0", ip: "10.0.0.23", gateway: "10.0.0.1",
    dns: ["10.0.0.1", "9.9.9.9"], ssid: "Nagi Home", wired: "disconnected" })
  edit(s => { s.wired.connected = true })
  assert.equal(ok(["network", "info", "iface"]), "enp1s0", "wired first")
  assert.equal(ok(["network", "info", "wired"]), "Connected")
})

test("bluetooth: power, discoverable, adapter, devices, connect, pair (trust, connect), forget", t => {
  const { ok, no, run, calls, state, edit } = setup(t)
  assert.equal(ok(["bluetooth", "power"]), "on")
  assert.equal(ok(["bluetooth", "adapter"]), "nagi-test")
  ok(["bluetooth", "discoverable", "on"])
  assert.equal(state().bluetooth.discoverable, true)
  const devs = JSON.parse(ok(["bluetooth", "devices", "--json"]))
  assert.deepEqual(devs[0], { name: "Test Headphones", address: "AA:BB:CC:00:00:01", icon: "audio-headphones", named: true, paired: true, connected: true, battery: 80 })
  assert.equal(ok(["bluetooth", "visible-as"]), "Visible as \u201cnagi-test\u201d")
  edit(s => { s.bluetooth.pairMs = 0; s.bluetooth.devices[1].connectMs = 0 })
  // pair: bluetoothctl's interactive mode; the code is printed, the comparison accepted, then
  // trust and connect
  assert.equal(ok(["bluetooth", "pair", "AA:BB:CC:00:00:03"]),
    "nagi: code 482913\nnagi: paired AA:BB:CC:00:00:03\nnagi: connected AA:BB:CC:00:00:03")
  const inter = () => calls().filter(c => c.args && c.args.length && c.args[0] !== "show").map(c => c.args)
  assert.deepEqual(inter(), [["default-agent"], ["pair", "AA:BB:CC:00:00:03"], ["yes"], ["trust", "AA:BB:CC:00:00:03"],
    ["connect", "AA:BB:CC:00:00:03"], ["quit"]])
  assert.deepEqual([state().bluetooth.devices[2].paired, state().bluetooth.devices[2].connected], [true, true])
  // --no-connect: paired and trusted only
  edit(s => { s.bluetooth.devices.push({ address: "AA:BB:CC:00:00:06", name: "Test Keyboard", icon: "input-keyboard", paired: false, trusted: false, connected: false, battery: null }) })
  assert.equal(ok(["bluetooth", "pair", "AA:BB:CC:00:00:06", "--no-connect"]), "nagi: paired AA:BB:CC:00:00:06")
  assert.ok(!inter().some(a => a[0] === "connect"))
  assert.deepEqual([state().bluetooth.devices[3].paired, state().bluetooth.devices[3].connected], [true, false])
  // pairs, but doesn't connect: exit 1 with the reason, it stays paired (no cancel-pairing)
  edit(s => { s.bluetooth.devices.push({ address: "AA:BB:CC:00:00:07", name: "Test Phone", icon: "phone", paired: false, trusted: false, connected: false, battery: null, connectFails: "org.bluez.Error.Failed br-connection-profile-unavailable" }) })
  const r = run(["bluetooth", "pair", "AA:BB:CC:00:00:07"])
  assert.equal(r.status, 1)
  assert.equal(r.stdout.trim(), "nagi: paired AA:BB:CC:00:00:07")
  assert.match(r.stderr, /^nagi: connect AA:BB:CC:00:00:07: Failed to connect: org\.bluez\.Error\.Failed br-connection-profile-unavailable/)
  assert.ok(!inter().some(a => a[0] === "cancel-pairing"))
  assert.deepEqual([state().bluetooth.devices[4].paired, state().bluetooth.devices[4].connected], [true, false])
  edit(s => { s.bluetooth.devices = s.bluetooth.devices.slice(0, 3) })
  ok(["bluetooth", "connect", "AA:BB:CC:00:00:02"])
  ok(["bluetooth", "disconnect", "AA:BB:CC:00:00:01"])
  ok(["bluetooth", "forget", "AA:BB:CC:00:00:01"])
  assert.deepEqual(writes(calls()).map(c => c.args[0]), ["connect", "disconnect", "remove"])
  assert.deepEqual(state().bluetooth.devices.map(d => [d.address.slice(-2), d.connected]), [["02", true], ["03", true]])
  no(["bluetooth", "connect", "nope"], /usage/)
  ok(["bluetooth", "power", "off"])
  no(["bluetooth", "connect", "AA:BB:CC:00:00:02"], /NotReady/)
  edit(s => { s.rfkill.bluetooth = true })
  no(["bluetooth", "power", "on"], /Blocked/)
  edit(s => { delete s.bluetooth.adapter })
  assert.equal(ok(["bluetooth", "adapter"]), "None")
  no(["bluetooth", "power"], /no Bluetooth adapter/)
})

test("audio: devices, default device, volume get/set, mute", t => {
  const { ok, no, calls, state } = setup(t)
  const outs = JSON.parse(ok(["audio", "outputs", "--json"]))
  assert.deepEqual(outs.map(o => [o.value, o.label, o.default]), [["test.sink.speakers", "Test Speakers", true], ["test.sink.hdmi", "Test HDMI Output", false]])
  assert.deepEqual(JSON.parse(ok(["audio", "inputs", "--json"])).map(o => o.value), ["test.source.mic"], "no monitor sources")
  assert.equal(ok(["audio", "output"]), "test.sink.speakers")
  calls()
  ok(["audio", "output", "test.sink.hdmi"])
  assert.deepEqual(writes(calls()), [{ tool: "pactl", args: ["set-default-sink", "test.sink.hdmi"] }])
  no(["audio", "input", "test.sink.hdmi"], /no audio input/)
  assert.equal(ok(["volume", "get"]), "80")
  ok(["volume", "set", "35"])
  assert.deepEqual(writes(calls()), [{ tool: "wpctl", args: ["set-volume", "@DEFAULT_AUDIO_SINK@", "35%"] }])
  assert.equal(ok(["volume", "get"]), "35")
  ok(["volume", "set", "20", "--input"])
  assert.equal(state().audio.sources[0].volume, 0.2)
  no(["volume", "set", "120"], /0–100/)
  assert.equal(ok(["audio", "mute", "input"]), "off")
  ok(["audio", "mute", "input", "on"])
  assert.equal(ok(["audio", "mute", "input"]), "on")
  assert.equal(ok(["audio", "mute", "output"]), "off")
  assert.deepEqual(writes(calls()).filter(c => c.args[0] === "set-mute"), [{ tool: "wpctl", args: ["set-mute", "@DEFAULT_AUDIO_SOURCE@", "1"] }])
  ok(["audio", "mute"]) // the old toggle still works
  assert.equal(ok(["audio", "mute", "output"]), "on")
})

test("power profile and battery", t => {
  const { ok, no, calls, edit } = setup(t)
  assert.equal(ok(["power", "profile"]), "balanced")
  assert.deepEqual(JSON.parse(ok(["power", "profile", "list", "--json"])).map(p => p.value), ["power-saver", "balanced", "performance"])
  calls()
  ok(["power", "profile", "power-saver"])
  assert.deepEqual(writes(calls()), [{ tool: "powerprofilesctl", args: ["set", "power-saver"] }])
  no(["power", "profile", "turbo"], /no power profile/)
  edit(s => { s.denied = ["powerprofilesctl"] })
  const why = no(["power", "profile", "balanced"], /power profile balanced: .*Access denied/)
  assert.equal(why.split("\n").filter(Boolean).length, 1, "one clean line")
  assert.deepEqual(JSON.parse(ok(["battery", "info", "--json"])), { present: true, percent: 76, state: "discharging", timeToEmpty: 12240, timeToFull: null, health: 91 })
  assert.equal(ok(["battery", "info", "percent"]), "76%")
  assert.equal(ok(["battery", "info", "state"]), "Discharging")
  assert.equal(ok(["battery", "info", "time"]), "3 h 24 min left")
  assert.equal(ok(["battery", "info", "health"]), "91%")
  edit(s => { s.battery.present = false })
  assert.equal(ok(["battery", "info", "percent"]), "No battery")
  assert.equal(writes(calls()).length, 0)
})

test("time zone and locale", t => {
  const { ok, no, calls, state, edit } = setup(t)
  assert.equal(ok(["timezone"]), "Europe/Lisbon")
  assert.deepEqual(JSON.parse(ok(["timezone", "list", "--json"]))[1], { value: "America/Sao_Paulo", label: "America/Sao Paulo" })
  calls()
  ok(["timezone", "Asia/Tokyo"])
  assert.deepEqual(writes(calls()), [{ tool: "timedatectl", args: ["set-timezone", "Asia/Tokyo"] }])
  assert.equal(state().time.timezone, "Asia/Tokyo")
  no(["timezone", "Mars/Base"], /no time zone/)
  edit(s => { s.denied = ["timedatectl"] })
  no(["timezone", "UTC"], /^nagi: time zone UTC: Failed to set time zone: Access denied\n$/)
  assert.equal(ok(["locale", "LANG"]), "en_US.UTF-8")
  assert.equal(ok(["locale", "LC_PAPER"]), "Not set")
  assert.deepEqual(JSON.parse(ok(["locale", "--json"])), { LANG: "en_US.UTF-8", LC_TIME: "en_GB.UTF-8" })
})

test("default apps: roles, lists, get and set by xdg-mime / xdg-settings / settings.json", t => {
  const { ok, no, calls, state, dir } = setup(t)
  assert.deepEqual(ok(["default-app", "roles"]).split("\n"), ["browser", "files", "editor", "image", "video", "audio", "pdf", "mail", "terminal"])
  assert.deepEqual(JSON.parse(ok(["default-app", "list", "editor", "--json"])), [
    { value: "test-editor.desktop", label: "Test Editor", icon: "" }, { value: "test-notes.desktop", label: "Test Notes", icon: "text-editor" }], "hidden entries left out")
  assert.deepEqual(JSON.parse(ok(["default-app", "list", "terminal", "--json"])).map(a => a.value), ["test-terminal-2.desktop", "test-terminal.desktop"])
  assert.equal(ok(["default-app", "editor"]), "test-editor.desktop")
  assert.equal(ok(["default-app", "browser"]), "test-browser.desktop")
  calls()
  ok(["default-app", "set", "editor", "test-notes.desktop"])
  ok(["default-app", "set", "image", "test-viewer.desktop"])
  ok(["default-app", "set", "browser", "test-browser-2.desktop"])
  assert.deepEqual(writes(calls()), [
    { tool: "xdg-mime", args: ["default", "test-notes.desktop", "text/plain"] },
    { tool: "xdg-mime", args: ["default", "test-viewer.desktop", "image/png", "image/jpeg"] },
    { tool: "xdg-settings", args: ["set", "default-web-browser", "test-browser-2.desktop"] }])
  assert.equal(state().mime.defaults["text/plain"], "test-notes.desktop")
  no(["default-app", "set", "pdf", "test-editor.desktop"], /can't be the pdf app/)
  no(["default-app", "set", "colour", "x.desktop"], /no role 'colour'/)
  // terminal: a settings.json key, no system call
  assert.equal(ok(["default-app", "terminal"]), "")
  assert.equal(ok(["default-app", "automatic", "terminal"]), "test-terminal.desktop")
  ok(["default-app", "set", "terminal", "test-terminal-2.desktop"])
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "config", "settings.json"), "utf8")), { apps: { terminal: "test-terminal-2.desktop" } })
  assert.equal(ok(["default-app", "terminal"]), "test-terminal-2.desktop")
  assert.equal(ok(["default-app", "_terminal-command"]), "ghostty")
  assert.equal(writes(calls()).length, 0)
  assert.ok(!existsSync(join(dir, "xdg", "mimeapps.list")))
})

test("commands that are gone, or never were, say so", t => {
  const { run } = setup(t)
  for (const args of [["toggle", "nightlight"], ["style", "theme"], ["style", "font"], ["wallpaper"], ["wallpaper", "set", "/x.png"], ["nope"]]) {
    const r = run(args)
    assert.equal(r.status, 1, args.join(" "))
    assert.equal(r.stderr, "nagi: no command '" + args[0] + "' (nagi help lists them)\n")
    assert.equal(r.stdout, "")
  }
})

test("nagi settings values of the seven pages, against the fake system", t => {
  const { ok, calls } = setup(t)
  const v = id => JSON.parse(ok(["settings", "values", id]))
  assert.deepEqual(v("network"), { wifi: { value: "on" }, airplane: { value: "off" }, wired: { value: "Not connected" } })
  // the Discoverable row's detail from its detailCommand
  assert.deepEqual(v("bluetooth"), { power: { value: "on" }, discoverable: { value: "off", detail: "Visible as \u201cnagi-test\u201d" } })
  const sound = v("sound")
  assert.deepEqual(sound.outputDevice.options.map(o => o.value), ["test.sink.speakers", "test.sink.hdmi"])
  assert.deepEqual([sound.outputDevice.value, sound.outputVolume.value, sound.outputMute.value, sound.inputVolume.value], ["test.sink.speakers", "50", "off", "70"])
  const input = v("input")
  assert.deepEqual(Object.keys(input).sort(), ["acceleration", "disableWhileTyping", "layout", "middleClickPaste", "naturalScroll", "options", "repeatDelay", "repeatRate", "sensitivity", "switchKey", "tapToClick", "variant"])
  const power = v("power")
  assert.deepEqual([power.level.value, power.state.value, power.health.value, power.profile.value], ["76%", "Discharging", "91%", "balanced"])
  assert.deepEqual([power.acDim.value, power.acLock.value, power.batterySuspend.value], ["240", "300", "600"])
  assert.equal(power.acDim.options, undefined, "the default is one of the options")
  const lang = v("language")
  assert.deepEqual([lang.language.value, lang.timezone.value, lang.clock.value, lang.weekStart.value], ["en_US.UTF-8", "Europe/Lisbon", "auto", "auto"])
  const apps = v("default-apps")
  assert.deepEqual(Object.keys(apps).sort(), ["audio", "browser", "editor", "files", "image", "login-shell", "mail", "pdf", "terminal", "video"])
  assert.equal(apps.editor.value, "test-editor.desktop")
  // nothing chosen: what runs all the same (automaticCommand)
  assert.deepEqual([apps.terminal.value, apps.terminal.automatic, apps.editor.automatic], [null, "test-terminal.desktop", undefined])
  assert.deepEqual(apps.editor.options.map(o => o.icon), ["", "text-editor"], "the apps' icons reach the window")
  assert.equal(apps.browser.detail, "Opens with Super + Shift + Return")
  // reading the pages changes nothing
  assert.equal(writes(calls()).length, 0)
  for (const tool of new Set(calls().map(c => c.tool))) assert.ok(TOOLS.includes(tool))
})

test("nagi settings set through the rows reaches the fake system", t => {
  const { ok, no, state } = setup(t)
  ok(["settings", "set", "bluetooth.discoverable", "on"])
  assert.equal(state().bluetooth.discoverable, true)
  ok(["settings", "set", "sound.outputDevice", "test.sink.hdmi"])
  ok(["settings", "set", "sound.outputVolume", "65"])
  ok(["settings", "set", "sound.inputMute", "on"])
  assert.deepEqual([state().audio.defaultSink, state().audio.sinks[1].volume, state().audio.sources[0].mute], ["test.sink.hdmi", 0.65, true])
  ok(["settings", "set", "sound.outputVolume", "63"])   // 53b: 1 % steps, as a smooth bar is dragged
  no(["settings", "set", "sound.outputVolume", "63.5"], /not a step of 1 /)
  ok(["settings", "set", "power.profile", "performance"])
  assert.equal(state().power.active, "performance")
  ok(["settings", "set", "language.timezone", "UTC"])
  assert.equal(state().time.timezone, "UTC")
  ok(["settings", "set", "default-apps.pdf", "test-viewer.desktop"])
  assert.equal(state().mime.defaults["application/pdf"], "test-viewer.desktop")
  ok(["settings", "set", "settings.apps.terminal", "test-terminal.desktop"])
  no(["settings", "set", "settings.apps.terminal", "nope.desktop"], /is not one of/)
  // last: airplane mode turns Bluetooth off too
  ok(["settings", "set", "network.airplane", "on"])
  assert.deepEqual([state().rfkill.wlan, state().bluetooth.powered], [true, false])
})
