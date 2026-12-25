// 45d, item 0: the launcher's state never lands in the real home. A Math test once wrote to
// ~/.local/state/nagi/math because one folder variable was missing. Now every state and cache
// folder goes through shell/launcher/lib/paths.mjs, and with the guard on (tests/env-guard.mjs)
// a folder inside the REAL home throws.
import "../env-guard.mjs"
import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readdirSync, existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir, userInfo } from "node:os"
import { fileURLToPath } from "node:url"

const repo = join(dirname(fileURLToPath(import.meta.url)), "../..")
const realHome = userInfo().homedir
const temp = mkdtempSync(join(tmpdir(), "nagi-iso-"))
const qalc = spawnSync("qalc", ["-t", "1+1"], { encoding: "utf8" }).status === 0

// a wl-copy that takes the text and does nothing (the real one would set the real clipboard)
mkdirSync(join(temp, "bin"))
writeFileSync(join(temp, "bin/wl-copy"), "#!/bin/sh\ncat >/dev/null\n")
chmodSync(join(temp, "bin/wl-copy"), 0o755)

// a Math answer's id: the answer itself (expression, result, full value)
const ANSWER = 'calc:["2+2","4","4"]'

function run(env, ext, req) {
  return spawnSync(join(repo, "shell/launcher/extensions", ext, "backend.mjs"), [JSON.stringify(req)],
    { env: { PATH: join(temp, "bin") + ":" + process.env.PATH, NAGI_TEST_GUARD: process.env.NAGI_TEST_GUARD, ...env }, encoding: "utf8" })
}

test("the guard is on for the whole suite", () => {
  assert.equal(process.env.NAGI_TEST_GUARD, "1")
})

test("Math keeps its history under NAGI_STATE_DIR, nowhere else", { skip: qalc ? false : "qalc is not installed" }, () => {
  const state = join(temp, "state")
  mkdirSync(state)
  const env = { HOME: join(temp, "home"), NAGI_STATE_DIR: state, NAGI_QALC_DATA: join(temp, "qdata") }
  const r = run(env, "math", { command: "math", context: "action", action: "copy", item: ANSWER, preferences: {} })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(existsSync(join(state, "math")), "the history is in <state>/math: " + readdirSync(state))
})

test("a state folder inside the real home throws under the guard", () => {
  const env = { HOME: realHome, NAGI_QALC_DATA: join(temp, "qdata"), XDG_STATE_HOME: join(realHome, ".local/state") }
  const r = run(env, "math", { command: "math", context: "action", action: "copy", item: ANSWER, preferences: {} })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /test guard: .* inside the real home/)
})

test("an extension that resolves its folders by hand is caught: no backend names the real home", () => {
  // every state, cache or trash default goes through paths.mjs; a literal ".local/state" or
  // ".cache" in a backend or lib file would bypass the guard
  const files = ["extensions/math/backend.mjs", "extensions/clipboard/backend.mjs", "extensions/downloads/backend.mjs",
    "extensions/screenshots/backend.mjs", "lib/clipboard.mjs", "lib/files.mjs"]
  for (const f of files) {
    const text = readFileSync(join(repo, "shell/launcher", f), "utf8")
    assert.doesNotMatch(text, /\.local\/state|"\.cache"/, f + " resolves a state or cache folder by hand")
  }
})
