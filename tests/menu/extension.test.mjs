// shell/menu/js/extension.js, run against real backends in a temp folder (the same argv
// the shell runs: coreutils `timeout`), and the shipped Downloads extension against a test
// downloads folder (never the real one).
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync, execFileSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, utimesSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { plain, load, Items } from "./fixture.mjs"

const E = load("menu/js/extension.js")
const A = load("menu/js/actions.js")
const repo = fileURLToPath(new URL("../../", import.meta.url))
const temp = mkdtempSync(join(tmpdir(), "nagi-menu-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))

function fake(id, script, manifest = {}) {
  const dir = join(temp, id)
  mkdirSync(dir)
  writeFileSync(join(dir, "backend.sh"), "#!/usr/bin/env bash\n" + script + "\n")
  chmodSync(join(dir, "backend.sh"), 0o755)
  return E.parse({ id, dir, manifest: { title: id, ...manifest }, missing: [], error: "" }).ext
}

function run(ext, query, env = {}) {
  const [cmd, ...args] = E.command(ext, query, "list")
  const r = spawnSync(cmd, args, { encoding: "utf8", env: { ...process.env, ...env } })
  return E.interpret(ext, r.status, r.stdout, r.stderr)
}

test("manifest: defaults, limits and what is refused", () => {
  const ext = E.parse({ id: "x", dir: "/d", manifest: { title: "X" }, missing: [], error: "" }).ext
  assert.deepEqual(plain(ext), { id: "x", title: "X", icon: "apps", dir: "/d", backend: "/d/backend.sh",
    rootSearch: false, minQuery: 2, timeoutMs: 2000 })
  assert.equal(E.parse({ id: "x", dir: "/d", manifest: { title: "X", timeoutMs: 1, view: "V.qml" } }).ext.timeoutMs, 100)
  assert.match(E.parse({ id: "x", missing: ["jq"] }).error, /requires jq/)
  assert.ok(E.parse({ id: "x", error: "broken" }).error)
  assert.ok(E.parse({ id: "x", manifest: null }).error)
  assert.ok(E.parse({ id: "x", manifest: { id: "y", title: "X" } }).error)
  assert.ok(E.parse({ id: "X y", manifest: { title: "X" } }).error)
  assert.ok(E.parse({ id: "x", manifest: {} }).error)
})

test("the root runs it only with rootSearch and a long enough query", () => {
  const ext = { rootSearch: true, minQuery: 2 }
  assert.equal(E.inRoot(ext, "a"), false)
  assert.equal(E.inRoot(ext, "ab"), true)
  assert.equal(E.inRoot({ rootSearch: true, minQuery: 0 }, " "), false)
  assert.equal(E.inRoot({ rootSearch: false, minQuery: 0 }, "abc"), false)
})

test("a good backend gets the query as JSON and answers items", () => {
  const ext = fake("good", 'jq -c "{items: [{id: .query, title: .context}]}" <<<"$1"')
  assert.deepEqual(plain(run(ext, "a \"b\" $c").items), [{ id: "a \"b\" $c", title: "list" }])
})

test("a slow backend is stopped, its children too", () => {
  const mark = join(temp, "late")
  const ext = fake("slow", `(sleep 1; touch '${mark}') & sleep 5; echo '{"items":[]}'`, { timeoutMs: 200 })
  const started = Date.now()
  assert.match(run(ext, "x").error, /timed out after 200 ms/)
  assert.ok(Date.now() - started < 3000)
  execFileSync("sleep", ["1.2"])
  assert.equal(spawnSync("test", ["-e", mark]).status, 1)
})

test("invalid JSON, the wrong shape and a failing backend are errors, not items", () => {
  assert.match(run(fake("garbage", "echo '{oops'"), "x").error, /invalid JSON/)
  assert.match(run(fake("shape", "echo '[1]'"), "x").error, /items/)
  assert.match(run(fake("failing", "echo 'no network' >&2; exit 3"), "x").error, /exited with 3: no network/)
  const gone = E.parse({ id: "gone", dir: join(temp, "nowhere"), manifest: { title: "G" } }).ext
  assert.ok(run(gone, "x").error)
})

test("Downloads: files newest first, filtered, with size and date, as file items", () => {
  const dir = join(temp, "downloads")
  mkdirSync(join(dir, "folder"), { recursive: true })
  const file = (name, bytes, when) => {
    writeFileSync(join(dir, name), "x".repeat(bytes))
    utimesSync(join(dir, name), when, when)
  }
  file("old report.pdf", 1500, new Date("2020-03-05T12:00:00"))
  file("New Report.txt", 12, new Date())
  file("photo \"1\"\tb.png", 2500000, new Date(Date.now() - 60000))
  file(".hidden", 1, new Date())
  const ext = E.parse({ id: "downloads", dir: join(repo, "default/nagi/menu/extensions/downloads"),
                        manifest: { title: "Downloads" } }).ext
  const env = { NAGI_DOWNLOADS_DIR: dir }
  const all = run(ext, "", env)
  assert.equal(all.error, undefined)
  assert.deepEqual(plain(all.items.map(i => i.title)), ["New Report.txt", "photo \"1\"\tb.png", "old report.pdf"])
  assert.match(all.items[0].subtitle, /^12 B · \d{1,2} [a-z]{3} \d\d:\d\d$/)
  assert.match(all.items[1].subtitle, /^2\.5 MB · /)
  assert.equal(all.items[2].subtitle, "1.5 kB · 5 mar 2020")
  assert.deepEqual(plain(run(ext, "REPORT old", env).items.map(i => i.title)), ["old report.pdf"])
  const items = Items.fromRaws("downloads", all.items, A.list)
  assert.equal(items.length, 3)
  assert.equal(items[0].actions[0].target, join(dir, "New Report.txt"))
  assert.match(run(ext, "", { NAGI_DOWNLOADS_DIR: join(temp, "absent") }).error, /no folder/)
})
