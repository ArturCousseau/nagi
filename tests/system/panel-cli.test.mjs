// The commands the 35b topbar and panels added: `nagi keyboard layout|layouts` (the layout
// toggle) against a fake hyprctl, and `nagi wifi list`'s portal / `nagi wifi login --print`
// against tests/fake-bin. Nothing reaches the real Hyprland or Wi-Fi.
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, chmodSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const nagi = join(repo, "bin/nagi")

// a fake hyprctl: `devices -j` from $dir/kb.json (layouts + index), `switchxkblayout`
// logged to $dir/hyprctl.log and applied to kb.json; busctl fails (no NetworkManager URI)
function setup(t, layouts, index) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-panel-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const bin = join(dir, "bin")
  for (const d of [join(dir, "config"), join(dir, "run"), bin]) mkdirSync(d)
  writeFileSync(join(dir, "kb.json"), JSON.stringify({ layouts, index }))
  writeFileSync(join(bin, "hyprctl"), `#!/usr/bin/env node
const fs = require("fs"), dir = ${JSON.stringify(dir)}
const a = process.argv.slice(2), kb = JSON.parse(fs.readFileSync(dir + "/kb.json", "utf8"))
fs.appendFileSync(dir + "/hyprctl.log", a.join(" ") + "\\n")
if (a[0] === "-j" && a[1] === "devices") {
  const k = (main, name) => ({ name, main, layout: kb.layouts.join(","), active_layout_index: kb.index })
  console.log(JSON.stringify({ keyboards: [k(false, "power-button"), k(true, "main-kb")] }))
} else if (a[0] === "switchxkblayout") {
  const n = kb.layouts.length
  kb.index = a[2] === "next" ? (kb.index + 1) % n : a[2] === "prev" ? (kb.index + n - 1) % n : Number(a[2])
  fs.writeFileSync(dir + "/kb.json", JSON.stringify(kb))
  console.log("ok")
} else console.log("ok")
`)
  writeFileSync(join(bin, "busctl"), "#!/bin/sh\nexit 1\n")
  chmodSync(join(bin, "hyprctl"), 0o755)
  chmodSync(join(bin, "busctl"), 0o755)
  const env = { PATH: bin + ":" + fakeBin + ":" + process.env.PATH, HOME: dir,
    NAGI_CONFIG_DIR: join(dir, "config"), XDG_RUNTIME_DIR: join(dir, "run"),
    NAGI_FAKE_SYSTEM: join(dir, "fake"), HYPRLAND_INSTANCE_SIGNATURE: "test" }
  assertFakes(env)
  const run = args => spawnSync(nagi, args, { encoding: "utf8", env })
  const log = () => readFileSync(join(dir, "hyprctl.log"), "utf8").trim().split("\n")
  return { dir, run, log }
}

test("keyboard: layouts and the active one, from the main keyboard", t => {
  const { run } = setup(t, ["us", "br"], 1)
  assert.equal(run(["keyboard", "layout"]).stdout.trim(), "br")
  assert.equal(run(["keyboard", "layouts"]).stdout, "  us\n* br\n")
  assert.deepEqual(JSON.parse(run(["keyboard", "layouts", "--json"]).stdout), { layouts: ["us", "br"], index: 1, active: "br" })
})

test("keyboard: next switches every keyboard (the bar's BR toggle)", t => {
  const { run, log } = setup(t, ["us", "br"], 0)
  const r = run(["keyboard", "layout", "next"])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), "nagi: keyboard layout br")
  assert.ok(log().includes("switchxkblayout all next"))
  assert.equal(run(["keyboard", "layout", "next"]).stdout.trim(), "nagi: keyboard layout us")
  assert.equal(run(["keyboard", "layout", "1"]).stdout.trim(), "nagi: keyboard layout br")
})

test("keyboard: one layout: nothing to switch; bad arguments refused", t => {
  const { run, log } = setup(t, ["us"], 0)
  const r = run(["keyboard", "layout", "next"])
  assert.equal(r.status, 1)
  assert.match(r.stderr, /only one layout/)
  assert.ok(!log().some(l => l.startsWith("switchxkblayout")))
  assert.equal(run(["keyboard", "layout", "sideways"]).status, 1)
  assert.equal(run(["keyboard"]).status, 1)
})

test("wifi: the active network says when it is behind a captive portal; login --print", t => {
  const { run, dir } = setup(t, ["us"], 0)
  assert.equal(run(["wifi", "radio", "on"]).status, 0) // writes the state file from the seed
  let list = JSON.parse(run(["wifi", "list", "--json"]).stdout)
  assert.equal(list.find(n => n.active).portal, false)
  const file = join(dir, "fake", "state.json")
  const st = JSON.parse(readFileSync(file, "utf8"))
  st.connectivity = "portal"
  writeFileSync(file, JSON.stringify(st))
  list = JSON.parse(run(["wifi", "list", "--json"]).stdout)
  assert.equal(list.find(n => n.active).portal, true)
  assert.ok(list.filter(n => !n.active).every(n => n.portal === false))
  // no NetworkManager URI (busctl fails here): the fallback page
  assert.equal(run(["wifi", "login", "--print"]).stdout.trim(), "http://neverssl.com")
  assert.equal(run(["wifi", "login", "extra"]).status, 1)
})
