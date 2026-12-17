// How an extra registers in the `nagi` CLI (extras/README.md): bin/nagi looks in the repo's
// extras/ and in ~/.local/share/nagi/extras, never for one by name. Made-up extras in a
// temporary XDG_DATA_HOME; nothing of the real session is touched.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const nagi = join(repo, "bin/nagi")

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-extras-cli-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const data = join(dir, "data")
  const env = { PATH: process.env.PATH, HOME: dir, XDG_DATA_HOME: data, NAGI_CONFIG_DIR: join(dir, "config") }
  const extra = (id, manifest, cmds = {}) => {
    const d = join(data, "nagi/extras", id)
    mkdirSync(join(d, "bin"), { recursive: true })
    if (manifest) writeFileSync(join(d, "extra.json"), JSON.stringify(manifest))
    for (const [c, body] of Object.entries(cmds)) writeFileSync(join(d, "bin", "nagi-" + c), "#!/bin/sh\n" + body + "\n", { mode: 0o755 })
  }
  const run = (...args) => spawnSync(nagi, args, { encoding: "utf8", env })
  return { extra, run, data }
}

test("no extra: an empty list, and an unknown command is still an error", t => {
  const { run } = setup(t)
  assert.deepEqual(JSON.parse(run("extras", "list", "--json").stdout), [])
  assert.equal(run("extras", "list").stdout, "")
  assert.equal(run("no-such-thing").status, 1)
})

test("an extra is listed with its commands, and `nagi <command>` runs it", t => {
  const { extra, run, data } = setup(t)
  extra("hello", { name: "Hello", description: "says hi" }, { hello: 'echo "hi $*"; echo "$NAGI_PATH"' })
  const list = JSON.parse(run("extras", "list", "--json").stdout)
  assert.deepEqual(list, [{ id: "hello", name: "Hello", description: "says hi",
    dir: join(data, "nagi/extras/hello"), commands: ["hello"] }])
  assert.equal(run("extras", "list").stdout, "hello\tHello\thello\n")
  const r = run("hello", "there")
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, `hi there\n${repo.replace(/\/$/, "")}\n`)
})

test("a folder without extra.json is not an extra; a built-in command wins over an extra's", t => {
  const { extra, run } = setup(t)
  extra("loose", null, { loose: "echo loose" })
  extra("shadow", { name: "Shadow" }, { about: "echo shadowed" })
  assert.deepEqual(JSON.parse(run("extras", "list", "--json").stdout).map(e => e.id), ["shadow"])
  assert.equal(run("loose").status, 1)
  const r = run("about", "kernel")
  assert.notEqual(r.stdout, "shadowed\n")
})

test("a command name that is not a plain word is never looked up", t => {
  const { extra, run } = setup(t)
  extra("odd", { name: "Odd" }, { ok: "echo ok" })
  assert.equal(run("../odd/bin/nagi-ok").status, 1)
  assert.equal(run("ok").stdout, "ok\n")
})
