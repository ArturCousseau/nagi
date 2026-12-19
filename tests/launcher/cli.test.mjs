// `nagi launcher ext …` / `shortcuts …` against test folders (never ~/.config), the test
// extensions' real backends run with the shell's argv (coreutils `timeout`), and
// `nagi app index` with made-up desktop entries.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync, spawn } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, cpSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load, plain } from "../dock/load.mjs"

const M = load("launcher/js/manifest.js")
const repo = fileURLToPath(new URL("../../", import.meta.url))
const fixtures = join(repo, "tests/launcher/extensions")
const temp = mkdtempSync(join(tmpdir(), "nagi-launcher-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))

let n = 0
function home() {
  const h = join(temp, "h" + n++)
  mkdirSync(join(h, "config/launcher/extensions"), { recursive: true })
  mkdirSync(join(h, "data"), { recursive: true })
  writeFileSync(join(h, "binds.json"), "[]")
  return h
}
function nagi(h, args, extra = {}) {
  const env = Object.assign({}, process.env, { NAGI_CONFIG_DIR: join(h, "config"), XDG_DATA_HOME: join(h, "data"),
    NAGI_LAUNCHER_BINDS: join(h, "binds.json"), HOME: h }, extra)
  delete env.NAGI_HYPR
  delete env.NAGI_NESTED
  return spawnSync(join(repo, "bin/nagi"), ["launcher", ...args], { env, encoding: "utf8" })
}
function install(h, ...ids) {
  for (const id of ids) cpSync(join(fixtures, id), join(h, "config/launcher/extensions", id), { recursive: true })
}

test("ext list: the native Apps, the user's, an override, an invalid one, an extra's", () => {
  const h = home()
  install(h, "t-list", "t-noname")
  // a user extension with the native one's id
  cpSync(join(fixtures, "t-detail"), join(h, "config/launcher/extensions/apps"), { recursive: true })
  writeFileSync(join(h, "config/launcher/extensions/apps/manifest.json"), JSON.stringify({ name: "My Apps", requires: ["jq"], commands: [{ id: "about", name: "Mine", mode: "detail" }] }))
  // an extra (a folder with extra.json) that ships an extension
  const extra = join(h, "data", "nagi", "extras", "demo")  // a made-up extra, in the test HOME
  mkdirSync(join(extra, "launcher/extensions"), { recursive: true })
  writeFileSync(join(extra, "extra.json"), "{}")
  cpSync(join(fixtures, "t-grid"), join(extra, "launcher/extensions/t-grid"), { recursive: true })
  const r = nagi(h, ["ext", "list", "--json"])
  assert.equal(r.status, 0, r.stderr)
  const list = JSON.parse(r.stdout)
  const by = Object.fromEntries(list.map(e => [e.id, e]))
  assert.deepEqual([by.apps.source, by.apps.overrides, by.apps.status], ["user", "native", "ok"])
  assert.deepEqual([by["t-list"].status, by["t-list"].commands], ["ok", ["t-list/items", "t-list/ping"]])
  assert.deepEqual([by["t-noname"].status, by["t-noname"].problem], ["invalid", "the manifest has no name"])
  assert.equal(by["t-grid"].source, "extra")
  const table = nagi(h, ["ext", "list"]).stdout
  assert.match(table, /warning: apps: overrides the native one/)
  assert.match(table, /warning: t-noname: the manifest has no name/)
  // the shell reads the same list
  assert.equal(M.parse(by["t-list"]).ext.preferences[0].id, "prefix")
})

test("ext new: a skeleton that works", () => {
  const h = home()
  const r = nagi(h, ["ext", "new", "Café Notes"])
  assert.equal(r.status, 0, r.stderr)
  const dir = join(h, "config/launcher/extensions/cafe-notes")
  const list = JSON.parse(nagi(h, ["ext", "list", "--json"]).stdout)
  const e = list.find(x => x.id === "cafe-notes")
  assert.equal(e.status, "ok", e.problem)
  const ext = M.parse(e).ext
  const out = spawnSync("bash", ["-c", M.argv(ext, ext.commands[0], M.request(ext.commands[0], { context: "command", preferences: M.preferences(ext, {}) }), "").map(a => `'${a.replace(/'/g, "'\\''")}'`).join(" ")], { encoding: "utf8" })
  assert.equal(out.status, 0, out.stderr)
  const v = M.interpret(ext.commands[0], 0, out.stdout, "").value
  assert.equal(v.items[0].title, "Hello, world")
  assert.equal(v.items[0].drag.text, "Hello, world")
  const act = spawnSync(join(dir, "backend.sh"), [M.request(ext.commands[0], { context: "action", action: "something", item: "hello" })], { encoding: "utf8" })
  assert.deepEqual(JSON.parse(act.stdout), { notice: "Did something with hello", close: false })
  assert.notEqual(nagi(h, ["ext", "new", "Café Notes"]).status, 0)
  assert.match(nagi(h, ["ext", "new", "apps"]).stdout, /overrides the native 'apps'/)
})

function backend(id, cmdId, req = {}, env = {}) {
  const ext = M.parse(JSON.parse(nagi(sharedHome, ["ext", "list", "--json"]).stdout).find(e => e.id === id)).ext
  const cmd = ext.commands.find(c => c.id === cmdId)
  const argv = M.argv(ext, cmd, M.request(cmd, Object.assign({ context: "command" }, req)), join(repo, "bin/nagi-launcher-run"))
  return { ext, cmd, argv, env: Object.assign({}, process.env, env) }
}
const sharedHome = home()
install(sharedHome, "t-list", "t-slow", "t-broken", "t-grid", "t-detail")

test("backends: a list, the filter, preferences, actions", () => {
  const b = backend("t-list", "items", { filter: "text", preferences: { prefix: "Thing" } })
  const r = spawnSync(b.argv[0], b.argv.slice(1), { encoding: "utf8" })
  const v = M.interpret(b.cmd, r.status, r.stdout, r.stderr).value
  assert.deepEqual(plain(v.items.map(i => i.title)), ["Thing Text"])
  const a = backend("t-list", "ping", { context: "action", action: "run" })
  const ra = spawnSync(a.argv[0], a.argv.slice(1), { encoding: "utf8" })
  assert.deepEqual(plain(M.interpret(a.cmd, ra.status, ra.stdout, ra.stderr).value), { notice: "pong" })
})

test("backends: broken ones fail alone, with what went wrong", () => {
  const kinds = {}
  for (const id of ["crash", "garbage", "late"]) {
    const b = backend("t-broken", id)
    const r = spawnSync(b.argv[0], b.argv.slice(1), { encoding: "utf8" })
    kinds[id] = M.interpret(b.cmd, r.status, r.stdout, r.stderr)
  }
  assert.deepEqual(plain(kinds.crash), { error: "exited with 3: something broke", kind: "failed" })
  assert.equal(kinds.garbage.kind, "invalid")
  assert.equal(kinds.late.kind, "timeout")
})

test("backends: a slow search is cancelled with its children", async () => {
  const log = join(temp, "slow.log")
  writeFileSync(log, "")
  const b = backend("t-slow", "search", { query: "abc" }, { NAGI_TEST_LOG: log, NAGI_TEST_SLOW: "2" })
  // as the shell cancels: SIGTERM to `timeout`, which passes it on to the backend
  const child = spawn(b.argv[0], b.argv.slice(1), { env: b.env, stdio: "ignore" })
  await new Promise(r => setTimeout(r, 500))
  child.kill("SIGTERM")
  const code = await new Promise(r => child.on("exit", (c, s) => r(c ?? s)))
  await new Promise(r => setTimeout(r, 2200))
  assert.notEqual(code, 0)
  assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), ["start abc"])
  const done = spawnSync(b.argv[0], b.argv.slice(1), { env: Object.assign({}, b.env, { NAGI_TEST_SLOW: "0.1" }), encoding: "utf8" })
  assert.equal(M.interpret(b.cmd, done.status, done.stdout, "").value.items[0].title, "Result for abc")
})

test("shortcuts: defaults, conflicts, bad keys, the generated binds", () => {
  const h = home()
  install(h, "t-list")
  writeFileSync(join(h, "binds.json"), JSON.stringify([{ modmask: 76, key: "L", description: "Lock", submap: "" },
    { modmask: 76, key: "A", description: "Nagi launcher: Applications", submap: "" }, { modmask: 76, key: "SPACE", description: "Launcher: Vicinae", submap: "" }]))
  writeFileSync(join(h, "config/launcher.json"), JSON.stringify({ shortcuts: {
    "t-list/items": "HYPR + L", "t-list": "SUPER + SHIFT + I", "t-list/ping": "HYPR + SPACE", "nope": "HYPR + N", "t-list/x": "HYPR + + " } }))
  const r = JSON.parse(nagi(h, ["shortcuts", "--json"]).stdout)
  const by = Object.fromEntries(r.list.map(s => [s.command, s]))
  assert.equal(by["apps/apps"].state, "ok", "its own old bind is not a conflict")
  assert.deepEqual(plain(by["apps/apps"].caps), ["HYPR", "A"])
  assert.match(by["t-list/items"].reason, /binds it already \(Lock\)/)
  assert.deepEqual([by["t-list"].state, by["t-list"].combo], ["ok", "SUPER + SHIFT + I"])
  assert.match(by["t-list/ping"].reason, /binds it already \(Launcher: Vicinae\)/)
  assert.equal(by.nope.state, "unknown")
  assert.equal(by["t-list/x"].state, "invalid")
  assert.notEqual(nagi(h, ["shortcuts", "check"]).status, 0)
  assert.equal(nagi(h, ["shortcuts", "apply"]).status, 0)
  const lua = readFileSync(join(h, "config/hypr/launcher.lua"), "utf8")
  assert.match(lua, /hl\.bind\("CTRL \+ ALT \+ SUPER \+ A", hl\.dsp\.exec_cmd\(nagi \.\. "launcher toggle apps\/apps"\), \{ description = "Nagi launcher: Applications" \}\)/)
  assert.match(lua, /hl\.bind\("SUPER \+ SHIFT \+ I", .*"launcher toggle t-list"/)
  assert.match(lua, /-- left out: t-list\/items \(HYPR \+ L\)/)
  assert.doesNotMatch(lua, /\+ L"/)
  const check = JSON.parse(nagi(h, ["shortcuts", "check", "--json"]).stdout)
  assert.equal(check.problems.some(p => /out of date|missing/.test(p)), false)
  assert.equal(check.ok, false)
  // a clean config: check passes once applied
  const c = home()
  assert.match(JSON.parse(nagi(c, ["shortcuts", "check", "--json"]).stdout).problems[0], /missing/)
  nagi(c, ["shortcuts", "apply"])
  assert.equal(nagi(c, ["shortcuts", "check"]).status, 0)
  const caps = JSON.parse(nagi(c, ["caps"]).stdout)
  assert.deepEqual(caps, { "apps/apps": ["HYPR", "A"], "downloads/downloads": ["HYPR", "Shift", "D"], "screenshots/screenshots": ["HYPR", "Shift", "S"], "clipboard/clipboard": ["HYPR", "Shift", "V"] })
})

test("nagi app index: paths and the entries that say Hidden", () => {
  const h = home()
  const r = spawnSync(join(repo, "bin/nagi"), ["app", "index"], { encoding: "utf8",
    env: Object.assign({}, process.env, { XDG_DATA_HOME: join(h, "nothing"), XDG_DATA_DIRS: join(repo, "tests/fake-apps") }) })
  assert.equal(r.status, 0, r.stderr)
  const v = JSON.parse(r.stdout)
  assert.deepEqual(v.hidden, ["test-hidden"])
  assert.ok(existsSync(v.paths["test-editor"]))
})

test("favorite up|down --visible skips a saved favorite whose app is gone; the ghost stays in the file (45d2)", () => {
  const h = home()
  const st = { NAGI_STATE_DIR: join(h, "state") }
  for (const k of ["apps/apps/a", "apps/apps/gone", "apps/apps/b"]) nagi(h, ["favorite", "add", k], st)
  const visible = JSON.stringify(["apps/apps/a", "apps/apps/b"])
  const r = nagi(h, ["favorite", "down", "apps/apps/a", "--visible", visible, "--json"], st)
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout).favorites, ["apps/apps/b", "apps/apps/gone", "apps/apps/a"])
  assert.equal(nagi(h, ["favorite", "up", "apps/apps/a", "--visible", "nope"], st).status, 2)
})
