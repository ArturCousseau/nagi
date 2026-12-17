// `nagi polkit takeover|release` and the unit's way back, with a pretend systemctl: the
// real agent is never stopped.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, writeFileSync, readFileSync, rmSync, chmodSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const nagi = join(repo, "bin/nagi")

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-polkit-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const log = join(dir, "log")
  // MAINPID unset: the caller (this process, the shell's stand-in)
  writeFileSync(join(dir, "systemctl"), `#!/bin/sh
case "$*" in
  *MainPID*) echo "\${MAINPID:-${process.pid}}" ;;
  *ExecStopPost*) echo "$HOOK" ;;
  *) echo "$*" >>'${log}' ;;
esac
`)
  chmodSync(join(dir, "systemctl"), 0o755)
  const env = { PATH: dir + ":/usr/bin", HOME: dir, XDG_RUNTIME_DIR: dir, HOOK: "{ argv[]=systemctl --user start hyprpolkitagent.service }" }
  const run = (args, extra) => spawnSync(nagi, ["polkit", ...args], { encoding: "utf8", env: { ...env, ...extra } })
  const calls = () => existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []
  return { run, calls }
}

test("takeover: the unit's shell, with the way back, stops the old agent", t => {
  const s = setup(t)
  const r = s.run(["takeover"])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(s.calls(), ["--user stop hyprpolkitagent.service"])
})

test("takeover refused (exit 3, nothing stopped): another process, an old unit, nested", t => {
  const s = setup(t)
  for (const extra of [{ MAINPID: "1" }, { HOOK: "" }, { NAGI_NESTED: "1" }])
    assert.equal(s.run(["takeover"], extra).status, 3, JSON.stringify(extra))
  assert.deepEqual(s.calls(), [])
})

test("release: the old agent again, its start limit reset first", t => {
  const s = setup(t)
  assert.equal(s.run(["release"]).status, 0)
  assert.deepEqual(s.calls(), ["--user reset-failed hyprpolkitagent.service", "--user start --no-block hyprpolkitagent.service"])
})

test("the unit brings the old agent back whenever the shell stops", () => {
  const unit = readFileSync(join(repo, "default/systemd/nagi-shell.service"), "utf8")
  const after = unit.split("\n").filter(l => l.startsWith("ExecStopPost="))
  assert.deepEqual(after, ["ExecStopPost=-/usr/bin/systemctl --user reset-failed hyprpolkitagent.service",
    "ExecStopPost=-/usr/bin/systemctl --user start --no-block hyprpolkitagent.service"])
})
