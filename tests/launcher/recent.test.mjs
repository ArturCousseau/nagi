// The launcher's second batch (45f), the engine's part: frecency with a set clock, the recent
// items the CLI keeps (test state only), aliases (exact one first, never two of the same), the
// action panel's sections and shortcuts, and what a manifest says about all of it.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load, plain } from "../dock/load.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const F = load("launcher/js/frecency.js")
const S = load("launcher/js/search.js")
const V = load("launcher/js/view.js")
const A = load("launcher/js/actions.js")
const M = load("launcher/js/manifest.js")
const temp = mkdtempSync(join(tmpdir(), "nagi-recent-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))

const DAY = 86400000
const T = Date.parse("2026-12-21T12:00:00Z")

test("frecency: a point per open, halved every half-life, the last opened first", () => {
  let items = F.open({}, "a", "apps/apps", null, T - 7 * DAY, 7)
  assert.equal(F.value(items.a, T, 7), 0.5)
  items = F.open(items, "a", "apps/apps", null, T, 7)
  assert.equal(items.a.score, 1.5)
  items = F.open(items, "b", "x/y", { id: "1" }, T + 1000, 7)
  assert.deepEqual(plain(F.list(items, T + 1000, 7)).map(e => e.key), ["b", "a"])
  assert.deepEqual(plain(Object.keys(F.remove(items, "a"))), ["b"])
  assert.deepEqual(plain(F.parse("not json", () => {})), {})
  assert.deepEqual(plain(F.parse(F.serialize(items))), plain(items))
})

test("frecency: past the cap the lowest go", () => {
  let items = {}
  for (let i = 0; i < 300; i++) items["k" + i] = { cmd: "a/b", score: 2, at: T }
  items.low = { cmd: "a/b", score: 0.1, at: T }
  items = F.open(items, "new", "a/b", null, T, 7)
  assert.equal(Object.keys(items).length, 300)
  assert.equal(items.low, undefined)
})

const item = (key, title, kind = "app") => ({ key, id: kind === "command" ? key.slice(8) : key, kind, title, subtitle: "", keywords: [] })

test("root order: exact alias, then the match, then frecency, then the name", () => {
  const items = [item("apps/apps/zed", "Zed"), item("apps/apps/zen", "Zen Browser"), item("command:settings/size", "Size: Interface", "command"),
                 item("apps/apps/other", "Other")]
  const keys = hits => plain(hits).map(h => h.item.key)
  assert.deepEqual(keys(S.rank(items, "ze", {}, {})).slice(0, 2), ["apps/apps/zed", "apps/apps/zen"])
  assert.deepEqual(keys(S.rank(items, "ze", {}, { "apps/apps/zen": 3 })).slice(0, 2), ["apps/apps/zen", "apps/apps/zed"])
  // a better match beats any frecency
  assert.equal(keys(S.rank(items, "zed", {}, { "apps/apps/zen": 9 }))[0], "apps/apps/zed")
  // the alias: first, even without matching the title; only when exact
  assert.equal(keys(S.rank(items, "z", { "apps/apps/other": "z" }, {}))[0], "apps/apps/other")
  assert.equal(keys(S.rank(items, "Z ", { "settings/size": "z" }, {}))[0], "command:settings/size")
  assert.equal(keys(S.rank(items, "ze", { "apps/apps/other": "z" }, {})).includes("apps/apps/other"), false)
  assert.equal(keys(S.filter(items, "o", true, { "apps/apps/zed": "o" }))[0], "apps/apps/zed")
})

test("a backend's section of the root: ties keep its order unless frecency says; cut at rootLimit", () => {
  const items = ["c", "a", "b"].map(n => item("files/files/" + n, "note " + n, "item"))
  const keys = hits => plain(hits).map(h => h.item.key.slice(-1))
  assert.deepEqual(keys(S.rankStable(items, "note", {}, {}, 0)), ["c", "a", "b"])
  assert.deepEqual(keys(S.rankStable(items, "note", {}, { "files/files/b": 1 }, 2)), ["b", "c"])
})

test("an exact alias puts Results before a top section", () => {
  const hit = (k, alias) => ({ item: item(k, k), ranges: [], subtitleRanges: [], alias })
  const top = [{ label: "Math", top: true, hits: [hit("m")] }]
  const sections = rows => plain(rows).filter(r => r.type === "section").map(r => r.label)
  assert.deepEqual(sections(V.root(true, [hit("a", false)], top, [], [], [], [])), ["Math", "Results"])
  assert.deepEqual(sections(V.root(true, [hit("a", true)], top, [], [], [], [])), ["Results", "Math"])
  assert.deepEqual(sections(V.root(false, [], [], [hit("c")], [hit("p")], [hit("f")], [hit("r")])), ["Favorites", "Recent", "Commands", "Applications"])
})

test("the alias two ways: taken by another, not by itself", () => {
  const map = { "apps/apps/zed": "z" }
  assert.equal(S.aliasTaken(map, "apps/apps/zen", "Z"), "apps/apps/zed")
  assert.equal(S.aliasTaken(map, "apps/apps/zed", "z"), "")
  assert.equal(S.aliasTaken(map, "apps/apps/zen", ""), "")
})

test("actions: the second gets ctrl ↵, a manifest's actionKeys win, panel sections and search", () => {
  const list = A.list([{ title: "Open", type: "open", target: "/x" }, { title: "Reveal", type: "open", target: "/y" },
                       { title: "Edit", type: "copy", text: "t", key: "ctrl e", icon: "pencil" }])
  assert.deepEqual(plain(list).map(a => a.key), ["", "ctrl return", "ctrl e"])
  assert.equal(list[2].icon, "pencil")
  // a dialog is destructive unless the action says it isn't
  const spec = confirm => A.confirmSpec(A.list([{ title: "a", type: "open", target: "/x", confirm }])[0], "Item").destructive
  assert.deepEqual([true, {}, { destructive: true }, { destructive: false }].map(spec), [true, true, true, false])
  // not when it asks first, or another has it
  assert.equal(A.list([{ title: "a", type: "open", target: "/x" }, { title: "b", type: "open", target: "/y", confirm: true }])[1].key, "")
  assert.equal(A.list([{ title: "a", type: "open", target: "/x" }, { title: "b", type: "open", target: "/y" },
                       { title: "c", type: "open", target: "/z", key: "ctrl return" }])[1].key, "")
  const named = A.withKeys(A.list([{ id: "o", title: "Open", type: "open", target: "/x" }, { id: "r", title: "R", type: "open", target: "/y", key: "ctrl r" },
                                   { id: "e", title: "E", type: "open", target: "/z", key: "ctrl e" }]), { r: "ctrl shift r", o: "bad", e: "ctrl k" })
  assert.deepEqual(plain(named).map(a => a.key), ["", "ctrl shift r", "ctrl e"])

  const builtins = V.withoutTaken([{ id: "favorite-add", title: "Add to Favorites", key: "ctrl shift f", icon: "star" },
                                   { id: "forget", title: "Remove from Recent", key: "ctrl e", icon: "history" }], named)
  assert.deepEqual(plain(builtins).map(b => b.key), ["ctrl shift f", ""])
  const rows = V.panel({ actions: named }, "", builtins)
  assert.deepEqual(plain(rows).map(r => [r.index, r.group]), [[0, 0], [1, 1], [2, 1], [3, 2], [4, 2]])
  assert.deepEqual(plain(V.panel({ actions: named }, "recent", builtins)).map(r => r.index), [4])
  assert.equal(A.find(named.concat(builtins), true, true, false, "f"), 3)
})

test("manifest: rootMinQuery, rootLimit, recent (not for an extension with secrets), actionKeys", () => {
  const parse = (cmd, extra) => M.parse({ id: "x", source: "user", dir: "/x", manifest: Object.assign({ name: "X",
    commands: [Object.assign({ id: "c", name: "C" }, cmd)] }, extra) }).ext.commands[0]
  assert.deepEqual([parse({}).rootMinQuery, parse({}).rootLimit, parse({}).recent], [1, 0, true])
  assert.equal(parse({ minQuery: 2 }).rootMinQuery, 2)
  const files = JSON.parse(readFileSync(join(repo, "shell/launcher/extensions/files/manifest.json"), "utf8")).commands[0]
  assert.deepEqual([parse(files).rootMinQuery, parse(files).rootLimit], [3, 5])
  const secrets = { secrets: [{ id: "t", title: "T" }] }
  assert.equal(parse({}, secrets).recent, false)
  assert.equal(parse({ recent: true }, secrets).recent, true)
  for (const id of ["clipboard", "math"])
    assert.equal(JSON.parse(readFileSync(join(repo, "shell/launcher/extensions", id, "manifest.json"), "utf8")).commands[0].recent, false)
})

// ---- the CLI
let n = 0
function world() {
  const w = join(temp, "w" + n++)
  for (const d of ["state", "config"]) mkdirSync(join(w, d), { recursive: true })
  return w
}
function cli(w, args, now = T) {
  return spawnSync(join(repo, "bin/nagi"), ["launcher", ...args], { encoding: "utf8", env: Object.assign({}, process.env, {
    NAGI_STATE_DIR: join(w, "state"), NAGI_CONFIG_DIR: join(w, "config"), XDG_DATA_HOME: join(w, "data"), NAGI_NOW: String(now / 1000) }) })
}
const list = (w, args, now) => {
  const r = cli(w, args.concat("--json"), now)
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

test("nagi launcher recent: open, list, a gone file, remove, clear, the settings", () => {
  const w = world()
  list(w, ["recent", "open", "apps/apps/zed", "--cmd", "apps/apps"], T - 7 * DAY)
  writeFileSync(join(w, "note"), "x")
  const raw = { id: join(w, "note"), title: "note", drag: { file: join(w, "note") }, actions: [{ title: "Open", type: "open", target: "/x" }] }
  let v = list(w, ["recent", "open", "files/files/" + raw.id, "--cmd", "files/files", "--item", JSON.stringify(raw)])
  assert.deepEqual([v.count, v.exclude, v.items.map(e => e.cmd)], [5, [], ["files/files", "apps/apps"]])
  assert.equal(v.items[1].score, 0.5)
  assert.equal(statSync(join(w, "state/launcher-recent.json")).mode & 0o777, 0o600)
  rmSync(raw.id)
  assert.deepEqual(list(w, ["recent", "list"]).items.map(e => e.key), ["apps/apps/zed"])
  writeFileSync(join(w, "config/launcher.json"), JSON.stringify({ recent: { count: 2, halfLifeDays: 14, exclude: ["files/files"] } }))
  v = list(w, ["recent", "list"])
  assert.deepEqual([v.count, v.exclude], [2, ["files/files"]])
  assert.equal(Math.round(v.items[0].score * 1000), 707)
  assert.deepEqual(list(w, ["recent", "remove", "apps/apps/zed"]).items, [])
  list(w, ["recent", "open", "apps/apps/zed", "--cmd", "apps/apps"])
  assert.deepEqual(list(w, ["recent", "clear"]).items, [])
  assert.equal(cli(w, ["recent", "open", "x", "--cmd", "a/b", "--item", "[1"]).status, 2)
})

test("nagi launcher config alias: commands and apps, never the same one twice", () => {
  const w = world()
  assert.equal(cli(w, ["config", "alias", "apps/apps/dev.zed.Zed", "z"]).status, 0)
  assert.equal(cli(w, ["config", "alias", "downloads", "dl"]).status, 0)
  const again = cli(w, ["config", "alias", "screenshots", "Z"])
  assert.equal(again.status, 1)
  assert.match(again.stderr, /'z' is the alias of apps\/apps\/dev\.zed\.Zed already/)
  assert.notEqual(cli(w, ["config", "alias", "nope/nope/x", "y"]).status, 0)
  assert.deepEqual(JSON.parse(readFileSync(join(w, "config/launcher.json"), "utf8")).aliases,
    { "apps/apps/dev.zed.Zed": "z", "downloads/downloads": "dl" })
  assert.equal(cli(w, ["config", "alias", "apps/apps/dev.zed.Zed", "none"]).status, 0)
  assert.equal(cli(w, ["config", "alias", "screenshots", "z"]).status, 0)
})
