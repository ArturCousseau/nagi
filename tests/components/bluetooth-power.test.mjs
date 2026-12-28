// Bluetooth's power, the one reading of the bar's icon, the panel and the OSD (52a,
// shell/services/BluetoothPower.qml): the real service in a Quickshell offscreen, over the fake system. The
// adapter that came after the shell and was turned on at once stayed "off" in the bar.
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, copyFileSync, symlinkSync, readFileSync, writeFileSync, renameSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load } from "../dock/load.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const quickshell = spawnSync("sh", ["-c", "command -v quickshell"], { encoding: "utf8" }).stdout.trim()

async function until(check, what, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 50))) if (check()) return
  assert.fail(what())
}

test("the adapter comes, goes on and off, and BlueZ starts, all after the shell", { skip: !quickshell && "no quickshell" }, async t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-bt-"))
  for (const d of ["shell/services", "shell/js", "run", "home", "fake"]) mkdirSync(join(dir, d), { recursive: true, mode: 0o700 })
  copyFileSync(join(repo, "shell/services/BluetoothPower.qml"), join(dir, "shell/services/BluetoothPower.qml"))
  copyFileSync(join(repo, "shell/js/bluetooth.js"), join(dir, "shell/js/bluetooth.js"))
  symlinkSync(join(repo, "bin"), join(dir, "bin"))
  writeFileSync(join(dir, "shell/shell.qml"), `import QtQuick
import Quickshell
import qs.services
ShellRoot {
  readonly property string now: BluetoothPower.present + " " + BluetoothPower.on
  onNowChanged: console.info("STATE " + now)
}
`)
  const env = { PATH: [fakeBin, process.env.PATH].join(":"), HOME: join(dir, "home"), XDG_RUNTIME_DIR: join(dir, "run"), NAGI_FAKE_SYSTEM: join(dir, "fake"),
    LANG: "C.UTF-8", QT_QPA_PLATFORM: "offscreen", QS_DISABLE_CRASH_HANDLER: "1", QS_NO_RELOAD_POPUP: "1" }
  assertFakes(env)
  spawnSync("bluetoothctl", ["power", "off"], { env })
  const file = join(dir, "fake/state.json")
  const change = f => {
    const st = JSON.parse(readFileSync(file, "utf8"))
    f(st.bluetooth)
    writeFileSync(file + ".new", JSON.stringify(st))
    renameSync(file + ".new", file)
  }
  const adapter = JSON.parse(readFileSync(file, "utf8")).bluetooth.adapter
  change(b => { b.adapter = null; b.stopped = true })

  let log = ""
  const qs = spawn(quickshell, ["-p", join(dir, "shell/shell.qml")], { env, stdio: ["ignore", "pipe", "pipe"] })
  const ended = new Promise(r => qs.on("exit", r))
  t.after(async () => { qs.kill("SIGTERM"); await ended; rmSync(dir, { recursive: true, force: true }) })
  for (const s of [qs.stdout, qs.stderr]) s.on("data", d => { log += d.toString().replace(/\x1b\[[0-9;]*m/g, "") })
  const states = () => [...log.matchAll(/STATE (\w+ \w+)/g)].map(m => m[1])
  const reaches = (state, n) => until(() => states().at(-1) === state && states().length >= n, () => "wanted " + state + ":\n" + log)
  const calls = () => readFileSync(join(dir, "fake/calls.log"), "utf8").trim().split("\n").map(l => JSON.parse(l))

  await reaches("false false", 1)
  await until(() => calls().some(c => c.tool === "gdbus"), () => "nothing listens:\n" + log)
  // the notebook's boot: BlueZ, its adapter and the power, one right after the other
  change(b => { b.stopped = false })
  change(b => { b.adapter = adapter })
  change(b => { b.powered = true })
  await reaches("true true", 2)
  change(b => { b.powered = false })
  await reaches("true false", 3)
  change(b => { b.powered = true })
  await reaches("true true", 4)
  change(b => { b.adapter = null })
  await reaches("false false", 5)
  change(b => { b.adapter = adapter; b.powered = false })
  await reaches("true false", 6)
  // at rest nothing is read: 2.5 s in a row (the last signal's own read is late on a busy machine)
  const shows = () => calls().filter(c => c.tool === "bluetoothctl").length
  let seen = shows(), since = Date.now()
  await until(() => {
    const n = shows()
    if (n !== seen) { seen = n; since = Date.now() }
    return Date.now() - since >= 2500
  }, () => "it polls: " + seen + " reads")
  assert.doesNotMatch(log, /ReferenceError|TypeError|binding loop|is not a type/i)
})

test("which signals may change the power, and what a reading says", () => {
  const { powerSignal, powerRead } = load("../shell/js/bluetooth.js")
  for (const l of ["The name org.bluez is owned by :1.5", "The name org.bluez does not have an owner",
    "/org/bluez/hci0: org.freedesktop.DBus.Properties.PropertiesChanged ('org.bluez.Adapter1', {'Powered': <true>}, @as [])",
    "/: org.freedesktop.DBus.ObjectManager.InterfacesAdded (objectpath '/org/bluez/hci0', {'org.bluez.Adapter1': {'Address': <'x'>}})",
    "/: org.freedesktop.DBus.ObjectManager.InterfacesRemoved (objectpath '/org/bluez/hci0', ['org.bluez.Adapter1'])"]) assert.ok(powerSignal(l), l)
  for (const l of ["Monitoring signals from all objects owned by org.bluez", "",
    "/org/bluez/hci0: org.freedesktop.DBus.Properties.PropertiesChanged ('org.bluez.Adapter1', {'Discovering': <true>}, @as [])",
    "/: org.freedesktop.DBus.ObjectManager.InterfacesAdded (objectpath '/org/bluez/hci0/dev_1', {'org.bluez.Device1': {'Adapter': <objectpath '/org/bluez/hci0'>}})",
    "/org/bluez/hci0/dev_1: org.freedesktop.DBus.Properties.PropertiesChanged ('org.bluez.Device1', {'RSSI': <int16 -60>}, @as [])"]) assert.ok(!powerSignal(l), l)
  assert.deepEqual([powerRead(0, "on\n", ""), powerRead(0, "off", ""), powerRead(1, "", "nagi: no Bluetooth adapter"), powerRead(1, "", "bluetoothctl took too long")], ["on", "off", "", null])
})
