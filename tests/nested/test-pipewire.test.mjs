// nested start --fake-system (44f): the nested shell's audio is a test PipeWire, never the
// user's. The environment the nested Hyprland and its shell get (`nested _fake-env`) must point
// PIPEWIRE_REMOTE and PIPEWIRE_RUNTIME_DIR inside the nested folder, away from the real
// $XDG_RUNTIME_DIR/pipewire-0. Then, when pipewire is installed, the helper's PipeWire is
// started in a temporary folder and must hold one sink, the test one.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../..", import.meta.url))
const dev = join(repo, "dev/bin/nagi-dev")
const helper = join(repo, "dev/nested/test-pipewire.sh")

function fakeEnv(runtime, fake) {
  const r = spawnSync(dev, ["nested", "_fake-env"], {
    encoding: "utf8",
    env: { ...process.env, XDG_RUNTIME_DIR: runtime, XDG_STATE_HOME: join(runtime, "state") },
  })
  assert.equal(r.status, 0, r.stderr)
  return Object.fromEntries(r.stdout.split("\n").filter(Boolean).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]))
}

test("the nested fake system never points at the user's PipeWire", () => {
  const runtime = mkdtempSync(join(tmpdir(), "nagi-pw-"))
  try {
    // no fake system: nothing (the nested shell then has no fake env at all)
    assert.deepEqual(fakeEnv(runtime), {})
    // the nested folder of the script: $XDG_RUNTIME_DIR/nagi-dev/nested; the fake system on there
    const where = join(runtime, "nagi-dev/nested")
    mkdirSync(where, { recursive: true })
    writeFileSync(join(where, "fake-system.on"), "")
    const env = fakeEnv(runtime)
    const real = join(runtime, "pipewire-0")
    assert.ok(env.PIPEWIRE_REMOTE, "PIPEWIRE_REMOTE is set")
    assert.ok(env.PIPEWIRE_RUNTIME_DIR, "PIPEWIRE_RUNTIME_DIR is set")
    assert.notEqual(env.PIPEWIRE_REMOTE, real)
    assert.notEqual(env.PIPEWIRE_REMOTE, "pipewire-0")
    assert.ok(env.PIPEWIRE_REMOTE.startsWith(where + "/"), env.PIPEWIRE_REMOTE)
    assert.ok(env.PIPEWIRE_RUNTIME_DIR.startsWith(where + "/"), env.PIPEWIRE_RUNTIME_DIR)
  } finally {
    rmSync(runtime, { recursive: true, force: true })
  }
})

const hasPipewire = spawnSync("bash", ["-c", "command -v pipewire && command -v pw-dump && command -v pw-metadata"]).status === 0

test("the test PipeWire has one sink, the test one", { skip: !hasPipewire && "no pipewire" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-pw-"))
  try {
    const r = spawnSync("bash", ["-c", `. "${helper}"; test_pipewire_start "$1/pw" >/dev/null || exit 1; s=$(test_pipewire_sinks "$1/pw"); test_pipewire_stop "$1/pw"; echo "$s"`, "_", dir],
      { encoding: "utf8", timeout: 20000 })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout.trim(), "nagi-test-sink")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
