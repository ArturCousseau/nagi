// PipeWire ends with the shell open: nothing from the shell's QML in its log (issue #7) and no
// volume OSD, with the output on and muted (nested, the shell logs "osd: shown …"). Only the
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

const pipewire = (cmd, ...args) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 10000, env: { ...process.env, PIPEWIRE_REMOTE: join(dir, "pipewire-0") } })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout
}

// a real change on the test sink, from outside the shell
function setSink(props) {
  const sink = JSON.parse(pipewire("pw-dump")).find(o => o.info?.props?.["node.name"] === "nagi-test-sink")
  assert.ok(sink, "the test sink")
  pipewire("pw-cli", "set-param", String(sink.id), "Props", props)
}

// both start above 0: half volume (cubic, 0.125), and muted at the full volume of a new PipeWire
for (const [name, props] of [["on", "{ channelVolumes: [ 0.125, 0.125 ] }"], ["muted", "{ mute: true }"]]) {
  test(`the test PipeWire ends, output ${name}: no QML warning and no OSD`, { skip }, async () => {
    assert.ok(existsSync(join(dir, "pid")), "a nested session started with --fake-system")
    assert.equal(nested("shell-restart").status, 0)
    await sleep(5000)
    const shell = /^Nagi shell:\s*(\d+)$/m.exec(nested("status").stdout)?.[1]
    assert.ok(shell, "the nested shell")
    const pid = readFileSync(join(dir, "pid"), "utf8").trim()
    assert.equal(readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").join(" ").trim(), `pipewire -c ${dir}/test.conf`)
    assert.equal(env(pid, "PIPEWIRE_RUNTIME_DIR"), dir)
    assert.equal(env(shell, "PIPEWIRE_REMOTE"), join(dir, "pipewire-0"))

    try {
      // the change itself opens the OSD (so its absence below means something); then it closes
      const before = log().length
      setSink(props)
      await sleep(4000)
      assert.match(log().slice(before), /osd: shown volume/, "the OSD on a real change")

      const from = log().length
      process.kill(Number(pid), "SIGTERM")
      await sleep(3000)
      const lines = log().slice(from)
      assert.match(lines, /pipewire/i, "the shell saw PipeWire end")
      assert.doesNotMatch(lines, /\.qml\[\d+/)
      assert.doesNotMatch(lines, /osd: shown/)
    } finally {
      // a new test PipeWire, and a shell connected to it (Quickshell doesn't reconnect)
      spawnSync("bash", ["-c", '. "$1"; test_pipewire_stop "$2"', "_", helper, dir], { timeout: 10000 })
      await sleep(1000)
      const r = spawnSync("bash", ["-c", '. "$1"; test_pipewire_start "$2" >/dev/null', "_", helper, dir], { timeout: 20000 })
      assert.equal(r.status, 0)
      nested("shell-restart")
    }
  })
}
