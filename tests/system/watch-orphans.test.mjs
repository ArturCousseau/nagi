// The applets' `watch` streams end with whoever reads them (38a), and `nagi doctor` names
// the ones a former shell left behind. Docker is the fake of tests/fake-bin.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assertFakes, fakeBin } from "../fake-guard.mjs"

const root = fileURLToPath(new URL("../../", import.meta.url))
const wait = ms => new Promise(r => setTimeout(r, ms))
const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return false } }
const descendants = pid => spawnSync("pgrep", ["-P", String(pid)], { encoding: "utf8" }).stdout.split("\n").filter(Boolean).map(Number)
  .flatMap(p => [p, ...descendants(p)])

test("a watch stream and its source end when the reader is killed outright", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-watch-"))
  const env = { ...process.env, PATH: fakeBin + ":" + process.env.PATH, NAGI_FAKE_SYSTEM: join(dir, "fake"), NAGI_PATH: root,
    NAGI_CONFIG_DIR: dir, XDG_CONFIG_HOME: dir }
  assertFakes(env)
  // the reader: a shell that starts the stream and just stays, as quickshell does
  const reader = spawn("bash", ["-c", `"${root}bin/nagi" docker watch & wait`], { env, stdio: "ignore" })
  await wait(1500)
  const under = descendants(reader.pid)
  assert.ok(under.length >= 1, "no stream started")
  reader.kill("SIGKILL")
  await wait(1500)
  assert.deepEqual(under.filter(alive), [], "left behind")
  rmSync(dir, { recursive: true, force: true })
})

test("doctor names the streams left by a former shell, and the command that ends them", () => {
  const proc = mkdtempSync(join(tmpdir(), "nagi-proc-"))
  const add = (pid, ppid, comm, args) => {
    mkdirSync(join(proc, String(pid)))
    writeFileSync(join(proc, String(pid), "status"), "Name:\t" + comm + "\nPPid:\t" + ppid + "\n")
    writeFileSync(join(proc, String(pid), "comm"), comm + "\n")
    writeFileSync(join(proc, String(pid), "cmdline"), args.join("\0") + "\0")
  }
  add(50, 1, "systemd", ["/usr/lib/systemd/systemd", "--user"])
  add(60, 50, "qs", ["qs"])
  add(100, 50, "node", ["node", "/r/bin/nagi-extra-applets.mjs", "docker", "watch"])
  add(101, 1, "node", ["node", "/r/bin/nagi-trash.mjs", "watch"])
  add(102, 60, "node", ["node", "/r/bin/nagi-extra-applets.mjs", "media", "watch"])
  add(103, 50, "node", ["node", "/r/bin/nagi-extra-applets.mjs", "media", "list"])
  const run = () => {
    const r = spawnSync(join(root, "bin/nagi-doctor"), ["--json"], { env: { ...process.env, NAGI_PROC_DIR: proc,
      PATH: fakeBin + ":" + process.env.PATH, NAGI_FAKE_SYSTEM: join(proc, "fake"), XDG_CONFIG_HOME: proc }, encoding: "utf8" })
    return JSON.parse(r.stdout)
  }
  const find = v => JSON.stringify(v)
  const out = find(run())
  assert.match(out, /2 watch processes left behind/)
  assert.match(out, /kill 100 101"/)
  rmSync(join(proc, "100"), { recursive: true })
  rmSync(join(proc, "101"), { recursive: true })
  assert.match(find(run()), /no watch processes left behind/)
  rmSync(proc, { recursive: true, force: true })
})
