// The commands the settings' Dock, Advanced and About pages use (46e). NAGI_DRY_RUN=1, a fake
// hyprctl and temporary folders: no terminal, no snapshot, no update.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const nagi = fileURLToPath(new URL("../../bin/nagi", import.meta.url))

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-commands-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const d of ["bin", "config", "state"]) mkdirSync(join(dir, d))
  const tool = (name, text) => {
    writeFileSync(join(dir, "bin", name), text)
    chmodSync(join(dir, "bin", name), 0o755)
  }
  tool("foot", "#!/bin/sh\nexit 1\n")
  for (const name of ["sudo", "snapper", "yay", "pacman"]) tool(name, "#!/bin/sh\nexit 1\n")
  const run = (...args) => spawnSync(nagi, args, { encoding: "utf8", env: {
    PATH: join(dir, "bin") + ":" + process.env.PATH, HOME: dir, XDG_RUNTIME_DIR: dir, NAGI_DRY_RUN: "1",
    NAGI_CONFIG_DIR: join(dir, "config"), NAGI_STATE_DIR: join(dir, "state") } })
  return { dir, run, tool }
}

test("dock monitors: the first screen, then port and model, never the serial number", t => {
  const { run, tool } = setup(t)
  tool("hyprctl", `#!/bin/sh
echo '[{"name":"DP-1","model":"Model A","serial":"SECRET","description":"Maker Model A SECRET"},{"name":"eDP-1","model":"","description":"x"}]'
`)
  const r = run("dock", "monitors", "--json")
  assert.deepEqual(JSON.parse(r.stdout), [{ value: "", label: "First screen" }, { value: "DP-1", label: "DP-1 · Model A" }, { value: "eDP-1", label: "eDP-1" }])
  assert.doesNotMatch(run("dock", "monitors").stdout, /SECRET/)
  tool("hyprctl", "#!/bin/sh\nexit 1\n")
  assert.deepEqual(JSON.parse(run("dock", "monitors", "--json").stdout), [{ value: "", label: "First screen" }])
})

test("update last: the date and the snapshot, or why not", t => {
  const { dir, run } = setup(t)
  assert.match(run("update", "last").stderr, /no nagi-update recorded yet/)
  const write = o => writeFileSync(join(dir, "state", "last-update.json"), typeof o === "string" ? o : JSON.stringify(o))
  write({ date: "2020-03-05T15:27:19-03:00", snapshot: 70, smoke: { result: "ok" } })
  assert.match(run("update", "last").stdout, /^Last update .*Mar.* · snapshot #70\n$/)
  write({ date: "2020-03-05T15:27:19-03:00", snapshot: null, smoke: { result: "fail" } })
  assert.match(run("update", "last").stdout, /^Last update [^#]* · its smoke test failed\n$/)
  write("{ nope")
  assert.equal(run("update", "last").status, 1)
})

test("in a terminal: snapshot, update, the log", t => {
  const { run } = setup(t)
  assert.match(run("snapshot", "--terminal", "before a change").stdout, /would run: .*_hold .*nagi snapshot before a change/)
  assert.match(run("update", "--terminal").stdout, /would run: .*_hold .*nagi-update/)
  assert.match(run("shell", "log", "--terminal").stdout, /would run: .*nagi shell log/)
  assert.equal(run("snapshot", "--terminal").status, 1)
})

test("about: commit and license", t => {
  const { run } = setup(t)
  assert.match(run("about", "commit").stdout, /^[0-9a-f]{7,}\n$/)
  assert.equal(run("about", "license").stdout, "MIT\n")
  assert.match(run("about", "repository").stdout, /would run: .*xdg-open https:\/\/github\.com\//)
})

test("shell restart: --settings takes a page id", t => {
  const { run } = setup(t)
  assert.match(run("shell", "restart", "--settings").stderr, /usage/)
  assert.match(run("shell", "restart", "--settings", "../x").stderr, /usage/)
})
