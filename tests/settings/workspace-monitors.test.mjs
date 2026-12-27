// `nagi workspace monitor` (task 47c) and the lines it gives settings.lua, against a fake
// hyprctl in temporary folders. The serial never shows.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../", import.meta.url))
const HIDDEN = "SERIAL0042"
const monitor = (name, extra = {}) => ({ id: 0, name, make: "Acme", model: "Panel " + name, serial: HIDDEN + name,
  description: "Acme Panel " + name + " " + HIDDEN + name, disabled: false, ...extra })

function setup(monitors = [monitor("DP-1"), monitor("DP-2")]) {
  const T = mkdtempSync(join(tmpdir(), "nagi-wsmon-"))
  const bin = join(T, "bin"), config = join(T, "config")
  for (const d of [bin, config]) mkdirSync(d)
  writeFileSync(join(bin, "hyprctl"), `#!/bin/sh
case "$*" in *workspacerules*) echo '[{"workspaceString":"6","defaultName":"Q"}]' ;; *monitors*) cat "${T}/monitors.json" ;; *workspaces*) echo '[{"id":5,"monitor":"DP-2"}]' ;; *) echo ok; echo "$*" >>"${T}/hyprctl.log" ;; esac
`)
  chmodSync(join(bin, "hyprctl"), 0o755)
  const connect = list => writeFileSync(join(T, "monitors.json"), JSON.stringify(list))
  connect(monitors)
  const env = { PATH: bin + ":" + process.env.PATH, HOME: T, NAGI_CONFIG_DIR: config, XDG_CONFIG_HOME: config, NAGI_HYPR: "", NAGI_NESTED: "" }
  const found = spawnSync("sh", ["-c", "command -v hyprctl"], { env, encoding: "utf8" })
  assert.equal(found.stdout.trim(), join(bin, "hyprctl"), "the shim must be first in PATH")
  const workspace = (...args) => spawnSync(join(root, "bin/nagi"), ["workspace", ...args], { env, encoding: "utf8", timeout: 30000 })
  const nagi = (...args) => workspace("monitor", ...args)
  const settings = () => JSON.parse(readFileSync(join(config, "settings.json"), "utf8"))
  const lua = () => readFileSync(join(config, "hypr/settings.lua"), "utf8")
  const list = () => JSON.parse(nagi("--json").stdout)
  return { T, config, workspace, nagi, settings, lua, list, connect, env }
}

const save = (config, object) => writeFileSync(join(config, "settings.json"), JSON.stringify(object))

test("workspace monitor: an old settings.json keeps its main workspaces, 1 to 10 listed", () => {
  const { T, config, list } = setup()
  save(config, { displays: { primary: "desc:Acme Panel DP-1 X", primaryWorkspaces: [1, 2, 12] } })
  const out = list()
  assert.deepEqual(out.workspaces.map(w => w.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12])
  assert.deepEqual(out.workspaces.filter(w => w.choice === "main").map(w => w.id), [1, 2, 12])
  assert.equal(out.workspaces.find(w => w.id === 3).choice, "second")
  rmSync(T, { recursive: true, force: true })
})

test("workspace monitor: a port is kept by description; the serial never shows", () => {
  const { T, nagi, settings, lua, list, connect } = setup()
  let r = nagi("5", "DP-2")
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(settings().displays.workspaceMonitors["5"],
    { monitor: "desc:Acme Panel DP-2 " + HIDDEN + "DP-2", port: "DP-2", model: "Panel DP-2" })
  assert.match(lua(), /monitors = \{ \[5\] = "desc:Acme Panel DP-2 /)
  assert.match(lua(), /workspace_rule\(\{ workspace = "5", monitor = "desc:Acme Panel DP-2 [^"]*", persistent = true \}\)/)
  for (const text of [r.stdout, nagi("--json").stdout, nagi().stdout]) assert.ok(!text.includes(HIDDEN), text)
  assert.equal(list().workspaces.find(w => w.id === 5).monitor.connected, true)
  // unplugged: the choice stays, by port and model
  connect([monitor("DP-1")])
  const five = list().workspaces.find(w => w.id === 5)
  assert.deepEqual(five.monitor, { port: "DP-2", model: "Panel DP-2", connected: false })
  assert.equal(list().workspaces.find(w => w.id === 5).port, "DP-1")
  assert.match(nagi("5").stdout, /workspace 5 .*: DP-1 · Panel DP-1$/m)
  connect([monitor("DP-1"), monitor("DP-2", { id: 1 })])
  assert.equal(list().workspaces.find(w => w.id === 5).port, "DP-2")
  connect([monitor("DP-1")])
  // and can be changed while it is away
  assert.equal(nagi("5", "main").status, 0)
  assert.equal(list().workspaces.find(w => w.id === 5).choice, "main")
  rmSync(T, { recursive: true, force: true })
})

test("workspace monitor: what is implied is not written; the rest of 1–10 are the second's", () => {
  const { T, config, nagi, settings, lua, list } = setup()
  save(config, { displays: { primary: "DP-1" } })
  assert.equal(nagi("2", "second").status, 0)
  assert.equal(settings().displays.workspaceMonitors["2"], "second")
  assert.equal(list().workspaces.find(w => w.id === 2).choice, "second")
  assert.match(lua(), /workspaces = \{ 1, 3, 4, 5 \}, second = \{ 2, 6, 7, 8, 9, 10 \}/)
  assert.doesNotMatch(lua(), /workspace = "6"/)
  assert.equal(nagi("2", "main").status, 0)
  assert.equal(settings().displays.workspaceMonitors, undefined)
  assert.equal(nagi("7", "second").status, 0)
  assert.equal(settings().displays.workspaceMonitors, undefined)
  assert.notEqual(nagi("7", "auto").status, 0)
  // a value kept by the version that had "auto" counts as no choice
  save(config, { displays: { primary: "DP-1", workspaceMonitors: { 7: "auto" } } })
  assert.equal(list().workspaces.find(w => w.id === 7).choice, "second")
  rmSync(T, { recursive: true, force: true })
})

test("workspace monitor: refused words", () => {
  const { T, nagi } = setup()
  assert.notEqual(nagi("5", "HDMI-9").status, 0)
  assert.notEqual(nagi("zero", "main").status, 0)
  assert.notEqual(nagi("5", "main", "extra").status, 0)
  rmSync(T, { recursive: true, force: true })
})

test("workspace monitor: port is where each goes now, only monitors that are on are listed", () => {
  const { T, config, list, connect } = setup([monitor("DP-1"), monitor("DP-2", { id: 1 }), monitor("DP-3", { id: 2, disabled: true })])
  const ports = () => Object.fromEntries(list().workspaces.map(w => [w.id, w.port]))
  assert.equal(ports()[1], "")   // no main display chosen
  save(config, { displays: { primary: "desc:Acme Panel DP-2 " + HIDDEN + "DP-2" } })
  assert.deepEqual(list().monitors.map(m => m.port), ["DP-1", "DP-2"])
  assert.deepEqual([1, 5, 6, 10].map(id => ports()[id]), ["DP-2", "DP-2", "DP-1", "DP-1"])
  connect([monitor("DP-1")])
  assert.deepEqual([...new Set(Object.values(ports()))], ["DP-1"])
  connect([monitor("DP-2", { id: 1 })])
  assert.deepEqual([...new Set(Object.values(ports()))], ["DP-2"])
  rmSync(T, { recursive: true, force: true })
})

test("workspace add / remove: the lowest free one; removed ones leave the list and the rules", () => {
  const { T, config, workspace, nagi, settings, lua, list } = setup()
  const ids = () => list().workspaces.map(w => w.id)
  save(config, { displays: { primary: "DP-1" } })
  assert.equal(workspace("add").status, 0)
  assert.deepEqual(ids(), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  assert.equal(list().workspaces.at(-1).choice, "second")
  assert.equal(workspace("remove", "11").status, 0)
  assert.equal(settings().workspaces, undefined)        // the default list isn't written
  assert.equal(nagi("8", "DP-2").status, 0)
  for (const id of ["2", "8"]) assert.equal(workspace("remove", id).status, 0)
  assert.deepEqual(ids(), [1, 3, 4, 5, 6, 7, 9, 10])
  assert.match(lua(), /workspaces = \{ 1, 3, 4, 5 \}, second = \{ 6, 7, 9, 10 \}, removed = \{ 2, 8 \}/)
  assert.doesNotMatch(lua(), /workspace = "[28]"/)
  assert.notEqual(workspace("remove", "8").status, 0)
  assert.notEqual(workspace("add", "3").status, 0)
  assert.notEqual(workspace("add", "0").status, 0)
  assert.equal(workspace("add").status, 0)              // 2 comes back first
  assert.equal(workspace("add", "8").status, 0)         // with the monitor it had
  assert.equal(list().workspaces.find(w => w.id === 8).port, "DP-2")
  assert.equal(nagi("20", "DP-2").status, 0)            // a monitor for a new one adds it
  assert.equal(ids().at(-1), 20)
  save(config, { workspaces: { ids: [4] } })
  assert.notEqual(workspace("remove", "4").status, 0)
  rmSync(T, { recursive: true, force: true })
})

test("workspace names: the user's own Hyprland name, and labels in the custom style", () => {
  const { T, config, workspace, settings, list } = setup()
  const six = () => list().workspaces.find(w => w.id === 6)
  save(config, {})
  assert.equal(six().name, "Q")
  assert.equal(workspace("label", "6", " Mail ").status, 0)
  assert.equal(workspace("label", "12", "Far").status, 0)
  assert.deepEqual(settings().workspaces.labels, { 6: "Mail", 12: "Far" })
  assert.deepEqual([six().name, six().label, list().custom], ["Q", "Mail", false])
  save(config, { workspaces: { style: "custom", labels: { 6: "Mail" } } })
  assert.deepEqual([six().name, list().custom], ["Mail", true])
  assert.equal(workspace("label", "6").status, 0)
  assert.equal(six().label, "")
  assert.notEqual(workspace("label", "6", "x".repeat(33)).status, 0)
  assert.notEqual(workspace("label", "six", "x").status, 0)
  rmSync(T, { recursive: true, force: true })
})
