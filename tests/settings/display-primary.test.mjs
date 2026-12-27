// `nagi display primary` (task 41b): the main display in the user's settings.json and
// settings.lua, with a pretend hyprctl and a temporary config folder. Made-up monitors only.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const nagi = fileURLToPath(new URL("../../bin/nagi", import.meta.url))
const MONITORS = [
  { name: "eDP-1", description: "Made Up Panel", make: "Made Up", model: "Panel", serial: "", disabled: false },
  { name: "HDMI-A-1", description: "Made Up Wide X0000", make: "Made Up", model: "Wide", serial: "X0000", disabled: false },
]

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-primary-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const bin = join(dir, "bin")
  mkdirSync(bin)
  // hyprctl: the monitors; a reload is recorded (it must not happen outside a Nagi session)
  writeFileSync(join(bin, "hyprctl"), `#!/bin/sh
case "$*" in
  "-j monitors all") cat '${join(dir, "monitors.json")}' ;;
  reload) echo reload >>'${join(dir, "calls")}' ;;
  *) exit 1 ;;
esac
`)
  chmodSync(join(bin, "hyprctl"), 0o755)
  writeFileSync(join(dir, "monitors.json"), JSON.stringify(MONITORS))
  const run = (args, env = {}) => spawnSync(nagi, ["display", "primary", ...args], { encoding: "utf8",
    env: { PATH: [bin, process.env.PATH].join(":"), HOME: dir, NAGI_CONFIG_DIR: join(dir, "config"), ...env } })
  // the pretend hyprctl is the one that runs (a reload must never reach the session)
  const which = spawnSync("sh", ["-c", "command -v hyprctl"], { encoding: "utf8", env: { PATH: [bin, process.env.PATH].join(":") } })
  assert.equal(which.stdout.trim(), join(bin, "hyprctl"))
  const settings = () => JSON.parse(readFileSync(join(dir, "config/settings.json"), "utf8"))
  const lua = () => readFileSync(join(dir, "config/hypr/settings.lua"), "utf8")
  return { dir, run, settings, lua }
}

test("set by port or key, kept by description, shown by port; --clear takes it out", t => {
  const s = setup(t)
  let r = s.run(["--json"])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout), { primary: null, workspaces: [1, 2, 3, 4, 5] })

  r = s.run(["HDMI-A-1"])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /main display Made Up Wide \(HDMI-A-1\), workspaces 1, 2, 3, 4, 5/)
  assert.deepEqual(s.settings(), { displays: { primary: "desc:Made Up Wide X0000" } })
  assert.match(s.lua(), /hl\.workspace_rule\(\{ workspace = "5", monitor = "desc:Made Up Wide X0000", persistent = true \}\)/)
  // no Nagi session here: no reload
  assert.ok(!existsSync(join(s.dir, "calls")))

  // the same monitor on another port
  writeFileSync(join(s.dir, "monitors.json"), JSON.stringify([MONITORS[0], { ...MONITORS[1], name: "DP-2" }]))
  r = s.run(["--json"])
  assert.deepEqual(JSON.parse(r.stdout).primary, { port: "DP-2", make: "Made Up", model: "Wide", active: true })
  // unplugged: still the choice
  writeFileSync(join(s.dir, "monitors.json"), JSON.stringify([MONITORS[0]]))
  assert.match(s.run([]).stdout, /main display not connected/)

  // by key; the user's own list of main workspaces stays
  writeFileSync(join(s.dir, "config/settings.json"), JSON.stringify({ displays: { primary: "x", primaryWorkspaces: [1, 6] } }))
  writeFileSync(join(s.dir, "monitors.json"), JSON.stringify(MONITORS))
  r = s.run(["made up|panel"], { NAGI_HYPR: "1" })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(s.settings(), { displays: { primary: "desc:Made Up Panel", primaryWorkspaces: [1, 6] } })
  assert.equal(readFileSync(join(s.dir, "calls"), "utf8"), "reload\n")
  assert.match(s.lua(), /workspaces = \{ 1, 6 \}/)

  r = s.run(["--clear"])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(s.settings(), { displays: { primaryWorkspaces: [1, 6] } })
  assert.ok(!s.lua().includes("nagi_display"))

  assert.match(s.run(["DP-9"]).stderr, /no monitor 'DP-9'/)
  assert.notEqual(s.run(["a", "b"]).status, 0)
})
