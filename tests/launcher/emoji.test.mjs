// Emoji (45d): the embedded Unicode data, the search (name, keyword, ranking), the skin-tone
// preference, the recent ones first, the actions (a fake wl-copy and hyprctl: no real clipboard,
// no real Hyprland) and the extension's manifest. State in a private folder, guard on.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load } from "../dock/load.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const Manifest = load("launcher/js/manifest.js")
const Items = load("launcher/js/items.js")
const Actions = load("launcher/js/actions.js")
const temp = mkdtempSync(join(tmpdir(), "nagi-emoji-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))
const dir = join(repo, "shell/launcher/extensions/emoji")
const data = JSON.parse(readFileSync(join(dir, "data.json"), "utf8"))
const bin = join(temp, "bin")
mkdirSync(bin)
writeFileSync(join(bin, "wl-copy"), `#!/bin/sh\ncat > "${temp}/copy.data"\n`, { mode: 0o755 })

let n = 0
function world(prefs) {
  const w = join(temp, "w" + n++)
  for (const d of ["state", "home", "config"]) mkdirSync(join(w, d), { recursive: true })
  writeFileSync(join(w, "hypr.log"), "")
  if (prefs) writeFileSync(join(w, "config/launcher.json"), JSON.stringify({ extensions: { clipboard: { preferences: prefs } } }))
  return w
}
const env = w => ({ ...process.env, PATH: [bin, join(repo, "tests/launcher/fakes"), process.env.PATH].join(":"), HOME: join(w, "home"),
  NAGI_STATE_DIR: join(w, "state"), XDG_STATE_HOME: join(w, "state"), NAGI_CONFIG_DIR: join(w, "config"), FAKE_HYPR_LOG: join(w, "hypr.log"), FAKE_CLASS: "x" })
function ext(w, req) {
  const r = spawnSync(join(dir, "backend.mjs"), [JSON.stringify(req)], { env: env(w), encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}
const list = (w, query = "", more = {}) => ext(w, { command: "emoji", context: "command", query, filter: "all", limit: 200, preferences: {}, ...more })
const act = (w, action, item, prefs = {}) => ext(w, { command: "emoji", context: "action", action, item, preferences: prefs })

test("the data: Emoji 18.0, every group has emoji, the licence is kept", () => {
  assert.equal(data.version, "18.0")
  assert.ok(data.emoji.length > 1800, String(data.emoji.length))
  assert.equal(data.groups.length, 9)
  for (let g = 0; g < 9; g++) assert.ok(data.emoji.some(e => e[2] === g), "group " + g)
  assert.ok(data.emoji.filter(e => e[4]).length > 200, "skin tones")
  assert.ok(existsSync(join(dir, "LICENSE-unicode.txt")))
  assert.match(readFileSync(join(repo, "THIRD_PARTY.md"), "utf8"), /Emoji 18\.0[\s\S]*CLDR 49[\s\S]*Unicode License v3/)
})

test("the manifest: one grid command whose filters are the groups, in order", () => {
  const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"))
  const r = Manifest.parse({ id: "emoji", dir, source: "native", manifest: m, missing: [] })
  assert.equal(r.error || "", "", String(r.error))
  assert.equal((r.warnings || []).length, 0)
  const cmd = m.commands[0]
  assert.equal(cmd.mode, "grid")
  assert.deepEqual(cmd.filters.slice(1).map(f => f.title), data.groups)
})

test("search by name and by keyword; a name beats a keyword; nothing matched is empty", () => {
  const w = world()
  const all = list(w)
  assert.equal(all.total, data.emoji.length)
  assert.equal(all.items.length, 200)
  assert.equal(all.items[0].title, "grinning face")
  const thumbs = list(w, "thumbs up")
  assert.equal(thumbs.items[0].title, "thumbs up")
  const cat = list(w, "cat")
  assert.equal(cat.items[0].title, "cat", cat.items.slice(0, 3).map(i => i.title).join())
  // CLDR keywords: "happy" is not in 😀's name
  const happy = list(w, "happy")
  assert.ok(happy.items.some(i => i.glyph === "😀"), "keyword happy finds the grinning face")
  assert.equal(list(w, "zzzzqq").items.length, 0)
  assert.equal(list(w, "smiling face heart").items.every(i => /heart/.test(i.title + i.keywords.join())), true)
})

test("categories filter the grid", () => {
  const w = world()
  const flags = list(w, "", { filter: "flags" })
  assert.ok(flags.total > 200 && flags.items.every(i => i.subtitle === "Flags"))
  const food = list(w, "pizza", { filter: "food" })
  assert.equal(food.items[0].title, "pizza")
  assert.equal(list(w, "pizza", { filter: "flags" }).items.length, 0)
})

test("the skin-tone preference changes the glyph, not the name or the id", () => {
  const w = world()
  const plain = list(w, "thumbs up").items[0]
  const dark = list(w, "thumbs up", { preferences: { "skin-tone": "dark" } }).items[0]
  assert.equal(plain.glyph, "👍")
  assert.equal(dark.glyph, "👍🏿")
  assert.equal(dark.id, "👍")
  assert.equal(dark.title, "thumbs up")
  // an emoji without tones stays as it is
  assert.equal(list(w, "pizza", { preferences: { "skin-tone": "dark" } }).items[0].glyph, "🍕")
})

test("↵ copies and pastes (Ctrl+V a moment later, the launcher closes); the copy has the tone", () => {
  const w = world()
  const r = act(w, "paste", "👍", { "skin-tone": "medium" })
  assert.equal(r.close, undefined)
  assert.equal(readFileSync(join(temp, "copy.data"), "utf8"), "👍🏽")
  // the paste runs from a loose process 150 ms later
  const t0 = Date.now()
  while (readFileSync(join(w, "hypr.log"), "utf8") === "" && Date.now() - t0 < 3000) spawnSync("sleep", ["0.1"])
  assert.match(readFileSync(join(w, "hypr.log"), "utf8"), /send_shortcut\(\{ mods = "CTRL", key = "V"/)
})

test("'Close after pasting' off: the launcher stays", () => {
  const w = world({ "close-on-paste": false })
  assert.equal(act(w, "paste", "🍕").close, false)
})

test("Copy and Copy Name leave the launcher open and say what they copied", () => {
  const w = world()
  assert.deepEqual(act(w, "copy", "🍕"), { notice: "Copied 🍕", close: false })
  assert.equal(readFileSync(join(temp, "copy.data"), "utf8"), "🍕")
  assert.equal(act(w, "copy-name", "🍕").close, false)
  assert.equal(readFileSync(join(temp, "copy.data"), "utf8"), "pizza")
  assert.equal(act(w, "copy", "not an emoji").notice, "Unknown emoji")
})

test("the recent ones come first (a row of the grid), newest first; a query ranks them up", () => {
  const w = world()
  for (const c of ["🍕", "🐱", "👍", "🔥", "🎉"]) act(w, "copy", c)
  const first = list(w).items.slice(0, 5).map(i => i.glyph)
  assert.deepEqual(first.slice(0, 4), ["🎉", "🔥", "👍", "🐱"])
  assert.notEqual(first[4], "🍕")
  assert.equal(list(w, "", { preferences: { recents: 2 } }).items[2].glyph !== "👍", true)
  assert.equal(list(w, "", { preferences: { recents: 0 } }).items[0].glyph, "😀")
  assert.ok(existsSync(join(w, "state/emoji/recent.json")), "kept under NAGI_STATE_DIR")
  // the filter keeps the recents of its group only
  assert.equal(list(w, "", { filter: "food", preferences: { recents: 5 } }).items[0].glyph, "🍕")
})

test("an item as the launcher reads it: a glyph tile, dragged as text, three actions", () => {
  const w = world()
  const raw = list(w, "pizza").items[0]
  const it = Items.fromRaw("emoji/emoji", raw, Actions.list, m => assert.fail(m))
  assert.equal(it.glyph, "🍕")
  assert.deepEqual(JSON.parse(JSON.stringify(it.drag)), { kind: "text", path: "", text: "🍕" })
  assert.deepEqual([...it.actions.map(a => a.title)], ["Paste Emoji", "Copy Emoji", "Copy Name"])
  assert.deepEqual([...it.actions.map(a => a.key)], ["", "ctrl c", "ctrl shift c"])
})
