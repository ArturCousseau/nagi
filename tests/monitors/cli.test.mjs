// bin/nagi-monitor.mjs against a fake daemon socket: what is refused never reaches it
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { fileURLToPath } from "node:url"

const runner = fileURLToPath(new URL("../../bin/nagi-monitor.mjs", import.meta.url))

// a daemon that sees `monitors` and records the methods asked
async function fake(monitors, body, daemon = {}) {
  const dir = mkdtempSync(tmpdir() + "/nagi-mon-")
  const socket = dir + "/d.sock"
  const asked = []
  const server = createServer(c => c.on("data", d => {
    for (const line of String(d).split("\n").filter(Boolean)) {
      const r = JSON.parse(line)
      asked.push(r.method)
      c.write(JSON.stringify({ type: "response", id: r.id, result: { daemon, monitors, profile: { outputs: [] } } }) + "\n")
    }
  }))
  await new Promise(r => server.listen(socket, r))
  const run = (args, env = {}) => new Promise(resolve => {
    const p = spawn(process.execPath, [runner, ...args], { env: { PATH: process.env.PATH, XDG_RUNTIME_DIR: dir, NAGI_MONITOR_SOCKET: socket, ...env } })
    let err = ""
    p.stderr.on("data", d => err += d)
    p.on("close", code => resolve({ code, err }))
  })
  try { await body(run, asked) } finally {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

test("outside nested, a change without --real never reaches the daemon", () => fake([{ name: "eDP-1" }], async (run, asked) => {
  for (const args of [["apply", "eDP-1", "--scale", "2"], ["keep"], ["profile", "apply", "x"], ["profile", "save", "x"], ["profile", "delete", "x"]]) {
    const r = await run(args)
    assert.equal(r.code, 1)
    assert.match(r.err, /--real/)
  }
  assert.deepEqual(asked, [])
}))

test("nested refuses a daemon that sees a real monitor, even with --real", () => fake([{ name: "eDP-1" }], async (run, asked) => {
  const r = await run(["apply", "eDP-1", "--scale", "2", "--real"], { NAGI_NESTED: "1" })
  assert.equal(r.code, 1)
  assert.match(r.err, /real monitors/)
  assert.deepEqual(asked, ["status"])
}))

test("keep backs the profile up and removes its backups older than 14 days (the newest stays)", () => {
  const tmp = mkdtempSync(tmpdir() + "/nagi-bak-")
  const profiles = tmp + "/profiles", backups = tmp + "/nagi-backup"
  mkdirSync(profiles)
  mkdirSync(backups)
  writeFileSync(profiles + "/home.json", "{}")
  const day = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
  const names = ["home." + day(30) + ".json", "home." + day(3) + ".json", "desk." + day(40) + ".json", "home.notes.json", "other.txt"]
  for (const n of names) writeFileSync(backups + "/" + n, "{}")
  const preview = { transaction_id: "t1", profile_name: "home", deadline: new Date(Date.now() + 9000).toISOString(), save_on_commit: true }
  return fake([{ name: "HEADLESS-1" }], async (run, asked) => {
    const r = await run(["keep"], { NAGI_NESTED: "1", NAGI_MONITOR_PROFILES: profiles })
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(asked, ["status", "commit"])
    assert.deepEqual(readdirSync(backups).sort(),
      ["desk." + day(40) + ".json", "home." + day(0) + ".json", "home." + day(3) + ".json", "home.notes.json", "other.txt"].sort())
  }, { preview }).finally(() => rmSync(tmp, { recursive: true, force: true }))
})
