// What this machine doesn't have is not in Settings: `hardware` of a page, a section or a row, read
// from a made-up /sys (NAGI_SYSROOT). No process is started, nothing of the real machine is read.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")

function machine(t, files) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-hardware-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, "sys/class", f)), { recursive: true }); writeFileSync(join(dir, "sys/class", f), text) }
  const r = spawnSync(process.execPath, [join(repo, "bin/nagi-settings.mjs"), "pages", "--json"],
    { encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir, NAGI_CONFIG_DIR: join(dir, "nagi"), NAGI_SYSROOT: dir } })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stderr, "")
  const pages = JSON.parse(r.stdout), page = id => pages.find(p => p.id === id)
  return { page, sections: id => page(id).sections.map(s => s.id), camera: () => page("capture").sections.flatMap(s => s.rows).filter(r => r.id.startsWith("camera")).length }
}

test("a desktop with a cable: no battery, Bluetooth, Wi-Fi or camera", t => {
  // a mouse has a battery of its own
  const m = machine(t, { "power_supply/hidpp_battery_0/type": "Battery\n", "power_supply/hidpp_battery_0/scope": "Device\n", "net/enp1s0/address": "x" })
  assert.equal(m.page("bluetooth"), undefined)
  assert.deepEqual(m.sections("power"), ["profile", "ac"])
  assert.deepEqual(m.sections("network"), ["general"])
  assert.equal(m.page("network").view, undefined)
  assert.equal(m.camera(), 0)
})

test("a laptop has them all", t => {
  const m = machine(t, { "power_supply/BAT0/type": "Battery\n", "bluetooth/hci0/x": "", "net/wlan0/phy80211/name": "phy0", "video4linux/video0/name": "x" })
  assert.ok(m.page("bluetooth"))
  assert.deepEqual(m.sections("power"), ["status", "profile", "ac", "battery"])
  assert.deepEqual([m.sections("network"), m.page("network").view], [["wifi", "general"], "network"])
  assert.ok(m.camera() > 2)
})
