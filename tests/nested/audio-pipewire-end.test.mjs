// PipeWire ends with the shell open: nothing from the shell's QML in its log (issue #7). Only the
// nested test PipeWire is ended, after its pid, its folder and the shell's PIPEWIRE_REMOTE are
// checked. Opt-in: `dev/bin/nagi-dev nested start --fake-system`, then
// `NAGI_TEST_NESTED=1 node --test tests/nested/audio-pipewire-end.test.mjs`.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const dev = fileURLToPath(new URL("../../dev/bin/nagi-dev", import.meta.url))
const helper = fileURLToPath(new URL("../../dev/nested/test-pipewire.sh", import.meta.url))
const nestedDir = join(process.env.XDG_RUNTIME_DIR || "", "nagi-dev/nested")
const dir = join(nestedDir, "pipewire")
const skip = process.env.NAGI_TEST_NESTED !== "1" ? "opt-in: NAGI_TEST_NESTED=1, with a nested session" : false
const sleep = ms => new Promise(r => setTimeout(r, ms))
const nested = (...args) => spawnSync(dev, ["nested", ...args], { encoding: "utf8", timeout: 30000 })
const env = (pid, name) => readFileSync(`/proc/${pid}/environ`, "utf8").split("\0")
  .find(v => v.startsWith(name + "="))?.slice(name.length + 1)
const log = () => readFileSync(join(nestedDir, "shell.log"), "utf8")

test("the test PipeWire ends: no QML warning in the shell's log", { skip }, async () => {
  assert.ok(existsSync(join(dir, "pid")), "a nested session started with --fake-system")
  assert.equal(nested("shell-restart").status, 0)
  await sleep(5000)
  const shell = /^Nagi shell:\s*(\d+)$/m.exec(nested("status").stdout)?.[1]
  assert.ok(shell, "the nested shell")
  const pid = readFileSync(join(dir, "pid"), "utf8").trim()
  assert.equal(readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").join(" ").trim(), `pipewire -c ${dir}/test.conf`)
  assert.equal(env(pid, "PIPEWIRE_RUNTIME_DIR"), dir)
  assert.equal(env(shell, "PIPEWIRE_REMOTE"), join(dir, "pipewire-0"))

  const from = log().length
  try {
    process.kill(Number(pid), "SIGTERM")
    await sleep(3000)
    const lines = log().slice(from)
    assert.match(lines, /pipewire/i, "the shell saw PipeWire end")
    assert.doesNotMatch(lines, /\.qml\[\d+/)
  } finally {
    // the test PipeWire back, and a shell connected to it (Quickshell doesn't reconnect)
    const r = spawnSync("bash", ["-c", '. "$1"; test_pipewire_start "$2" >/dev/null', "_", helper, dir], { timeout: 20000 })
    assert.equal(r.status, 0)
    nested("shell-restart")
  }
})
