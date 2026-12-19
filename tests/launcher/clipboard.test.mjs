// Clipboard and Math (45c): `nagi clipboard store` (what is never kept), the Clipboard backend
// over a fake cliphist (tests/launcher/fakes: no real history, no real clipboard, no real
// Hyprland), its actions, Math over the real qalc (skipped when it isn't installed), and the
// engine's new pieces: hero rows, the GNOME file list in a drag, button preferences, an
// answer's `error`, `rootTop`, the key recorder's submap.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load, plain } from "../dock/load.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const Items = load("launcher/js/items.js")
const Manifest = load("launcher/js/manifest.js")
const View = load("launcher/js/view.js")
const temp = mkdtempSync(join(tmpdir(), "nagi-clip-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))

const NOW = Math.floor(Date.parse("2026-12-19T12:00:00Z") / 1000)
const fakes = join(repo, "tests/launcher/fakes")
const bin = join(temp, "bin")
mkdirSync(bin)
writeFileSync(join(bin, "wl-copy"), `#!/bin/sh\necho "$*" > "${temp}/copy.args"\ncat > "${temp}/copy.data"\n`, { mode: 0o755 })

let n = 0
function world() {
  const w = join(temp, "w" + n++)
  for (const d of ["clip", "cache", "config", "state", "home", "data", "qdata"]) mkdirSync(join(w, d), { recursive: true })
  writeFileSync(join(w, "hypr.log"), "")
  return w
}
function env(w, more = {}) {
  return Object.assign({}, process.env, {
    PATH: [fakes, bin, process.env.PATH].join(":"), HOME: join(w, "home"),
    // every folder the launcher writes to is the test's own (tests/env-guard.mjs turns the guard on)
    NAGI_STATE_DIR: join(w, "state"), XDG_STATE_HOME: join(w, "state"), XDG_CACHE_HOME: join(w, "cache"), XDG_DATA_HOME: join(w, "data"),
    NAGI_QALC_DATA: join(w, "qdata"),
    NAGI_CLIPBOARD_DIR: join(w, "clip"), NAGI_CLIPBOARD_CACHE: join(w, "cache"), NAGI_CONFIG_DIR: join(w, "config"),
    NAGI_NOW: String(NOW), TZ: "UTC", FAKE_HYPR_LOG: join(w, "hypr.log"),
    FAKE_CLASS: "com.mitchellh.ghostty", CLIPBOARD_STATE: "data", FAKE_TYPES: "", FAKE_HINT: "" }, more)
}
const png = (w, h) => {
  const b = Buffer.alloc(40)
  Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(b)
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}
function store(w, data, more) {
  return spawnSync(join(repo, "bin/nagi-clipboard.mjs"), ["store"], { env: env(w, more), input: data, encoding: "utf8" })
}
function ext(w, name, req, more) {
  const r = spawnSync(join(repo, "shell/launcher/extensions", name, "backend.mjs"), [JSON.stringify(req)],
    { env: env(w, more), encoding: "utf8", maxBuffer: 1 << 26 })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}
const list = (w, req = {}, more) => ext(w, "clipboard", Object.assign({ command: "clipboard", context: "command", query: "", filter: "all", limit: 200, preferences: {} }, req), more)
const act = (w, action, item, more, prefs = {}) => ext(w, "clipboard", { command: "clipboard", context: "action", action, item, preferences: prefs }, more)
const hypr = w => readFileSync(join(w, "hypr.log"), "utf8").trim().split("\n").filter(Boolean)
const wait = async (f, ms = 3000) => { for (let t = 0; t < ms; t += 50) { if (f()) return true; await new Promise(r => setTimeout(r, 50)) } return false }

// ---- store: what is never kept
test("store keeps text, links, files and pictures with the time and the app; never a password", () => {
  const w = world()
  assert.equal(store(w, "ssh DCOS-nagi true && echo ok\n").status, 0)
  assert.equal(store(w, png(10, 5)).status, 0)
  // marked sensitive by wl-paste, or by the hint the clipboard offers (older wl-clipboard)
  assert.equal(store(w, "hunter2", { CLIPBOARD_STATE: "sensitive" }).status, 0)
  assert.equal(store(w, "hunter3", { CLIPBOARD_STATE: "", FAKE_TYPES: "text/plain x-kde-passwordManagerHint", FAKE_HINT: "secret" }).status, 0)
  // a copy that only says the hint with another value is kept
  assert.equal(store(w, "not secret", { CLIPBOARD_STATE: "", FAKE_TYPES: "text/plain x-kde-passwordManagerHint", FAKE_HINT: "other" }).status, 0)
  // password managers
  for (const cls of ["org.keepassxc.KeePassXC", "Bitwarden", "com.1password.1Password"]) assert.equal(store(w, "from " + cls, { FAKE_CLASS: cls }).status, 0)
  assert.equal(store(w, "  \n").status, 0)
  assert.equal(store(w, "").status, 0)
  const titles = list(w).items.map(i => i.title)
  assert.deepEqual(titles, ["not secret", "Image (10×5)", "ssh DCOS-nagi true && echo ok"])
  const all = readFileSync(join(w, "clip/db"), "utf8") + readFileSync(join(w, "clip/meta.tsv"), "utf8")
  for (const s of ["hunter", "keepassxc", "Bitwarden", "1password"]) assert.ok(!all.toLowerCase().includes(Buffer.from(s).toString("base64").toLowerCase()) && !all.toLowerCase().includes(s.toLowerCase()), s)
  assert.match(readFileSync(join(w, "clip/meta.tsv"), "utf8"), /\tcom\.mitchellh\.ghostty\n/)
})

test("store: images off, Keep entries, and the folder is private", () => {
  const w = world()
  writeFileSync(join(w, "config/launcher.json"), JSON.stringify({ extensions: { clipboard: { preferences: { images: false, keep: 3 } } } }))
  store(w, png(4, 4))
  for (const t of ["a", "b", "c", "d", "e"]) store(w, t)
  assert.deepEqual(list(w).items.map(i => i.title), ["e", "d", "c"])
  assert.equal(statMode(join(w, "clip/meta.tsv")), 0o600)
})
const statMode = p => spawnSync("stat", ["-c", "%a", p], { encoding: "utf8" }).stdout.trim() === "600" ? 0o600 : 0

// ---- the backend
test("Clipboard: kinds, sections, detail rows, drag, actions", () => {
  const w = world()
  const day = 86400000
  store(w, "old text", { NAGI_NOW: String(NOW - 3 * 86400) })
  store(w, "yesterday text", { NAGI_NOW: String(NOW - 86400) })
  store(w, "line one\nline two\n", { FAKE_CLASS: "foot" })
  store(w, "https://github.com/ArturCousseau/nagi\n")
  store(w, "file:///etc/hostname\r\nfile:///etc/passwd\r\n")
  store(w, png(1504, 938))
  const r = list(w)
  assert.deepEqual(r.items.map(i => i.icon), ["image", "file", "link", "type", "type", "type"])
  assert.deepEqual(r.items.map(i => i.section), ["Today", "Today", "Today", "Today", "Yesterday", "This week"])
  assert.equal(r.total, 6)
  assert.equal(r.watch, join(w, "clip"))
  const [image, files, link, text] = r.items
  assert.equal(image.title, "Image (1504×938)")
  assert.ok(image.detail.image.endsWith(".png") && existsSync(image.detail.image))
  assert.deepEqual(image.drag, { image: image.detail.image })
  assert.ok(image.detail.metadata.some(m => m.label === "Dimensions" && m.value === "1504×938"))
  assert.equal(files.title, "hostname and 1 more")
  assert.deepEqual(files.drag, { file: "/etc/hostname" })
  assert.equal(link.title, "github.com/ArturCousseau/nagi")
  assert.ok(link.detail.metadata.some(m => m.label === "Type" && m.value === "Link"))
  assert.equal(text.title, "line one line two")
  assert.deepEqual(text.drag, { text: "line one\nline two" })
  const rows = Object.fromEntries(text.detail.metadata.map(m => [m.label, m.value]))
  assert.deepEqual(rows, { Source: "Foot", Type: "Text", Characters: "17", Lines: "2", Copied: "Today, 12:00" })
  assert.equal(text.detail.text, "line one\nline two")
  assert.deepEqual(text.actions.map(a => a.id), ["paste", "copy", "paste-terminal", "delete", "wipe"])
  assert.equal(text.actions[4].confirm.button, "Delete All")
  assert.equal(text.actions[0].key ?? "", "")
})

test("Clipboard: filters and a search over the whole content", () => {
  const w = world()
  store(w, "alpha beta")
  store(w, "https://example.com/gamma")
  store(w, png(2, 2))
  store(w, "file:///etc/hostname")
  const titles = r => r.items.map(i => i.title)
  assert.equal(list(w, { filter: "text" }).items.length, 1)
  assert.deepEqual(titles(list(w, { filter: "links" })), ["example.com/gamma"])
  assert.deepEqual(titles(list(w, { filter: "images" })), ["Image (2×2)"])
  assert.deepEqual(titles(list(w, { filter: "files" })), ["hostname"])
  assert.deepEqual(titles(list(w, { query: "GAMMA" })), ["example.com/gamma"])
  assert.deepEqual(titles(list(w, { query: "beta alpha" })), ["alpha beta"])
  assert.deepEqual(titles(list(w, { query: "etc" })), ["hostname"])
  assert.deepEqual(titles(list(w, { query: "nothing here" })), [])
  assert.equal(list(w, { limit: 2 }).items.length, 2)
})

test("Clipboard actions: copy by kind, paste (Ctrl+V / Ctrl+Shift+V), delete + undo, wipe", async () => {
  const w = world()
  store(w, "the text")
  store(w, "file:///etc/hostname")
  store(w, png(3, 3))
  const [image, file, text] = list(w).items
  assert.equal(act(w, "copy", text.id).notice, "Copied")
  assert.equal(readFileSync(join(temp, "copy.data"), "utf8"), "the text")
  assert.match(readFileSync(join(temp, "copy.args"), "utf8"), /text\/plain/)
  act(w, "copy", file.id)
  assert.match(readFileSync(join(temp, "copy.args"), "utf8"), /text\/uri-list/)
  assert.equal(readFileSync(join(temp, "copy.data"), "utf8"), "file:///etc/hostname\r\n")
  act(w, "copy", image.id)
  assert.match(readFileSync(join(temp, "copy.args"), "utf8"), /image\/png/)
  assert.equal(readFileSync(join(temp, "copy.data")).length, 40)

  // paste closes the launcher (no `close` key) and sends the shortcut from its own process a moment later
  const pasted = act(w, "paste", text.id)
  assert.equal(pasted.close, undefined)
  assert.ok(await wait(() => hypr(w).length === 1))
  assert.equal(hypr(w)[0], 'hl.dsp.send_shortcut({ mods = "CTRL", key = "V", window = "activewindow" })')
  act(w, "paste-terminal", text.id)
  assert.ok(await wait(() => hypr(w).length === 2))
  assert.match(hypr(w)[1], /mods = "CTRL SHIFT"/)
  // Close after pasting off: it stays
  assert.equal(act(w, "paste", text.id, {}, { "close-on-paste": false }).close, false)
  await wait(() => hypr(w).length === 3)

  const gone = act(w, "delete", text.id)
  assert.deepEqual(gone.undo, { id: "undo-delete", item: text.id })
  assert.deepEqual(list(w).items.map(i => i.id).includes(text.id), false)
  act(w, "undo-delete", text.id)
  assert.equal(list(w).items[0].title, "the text")
  assert.ok(readdirSync(join(w, "cache")).every(f => !f.startsWith("undo-")))
  assert.equal(act(w, "wipe", "").notice, "Clipboard history cleared")
  assert.deepEqual(list(w).items, [])
  assert.deepEqual(readdirSync(join(w, "clip")).filter(f => f === "meta.tsv"), [])
})

test("Clipboard: cliphist missing says how to install it", () => {
  const w = world()
  // a PATH with node and nothing else: it passes whether or not cliphist is installed here
  mkdirSync(join(w, "only-node"))
  symlinkSync(process.execPath, join(w, "only-node/node"))
  const r = spawnSync(join(repo, "shell/launcher/extensions/clipboard/backend.mjs"), [JSON.stringify({ context: "command", query: "" })],
    { env: Object.assign(env(w), { PATH: join(w, "only-node") }), encoding: "utf8" })
  assert.match(JSON.parse(r.stdout).error, /sudo pacman -S --needed cliphist/)
})

// ---- Math
const qalc = spawnSync("qalc", ["-t", "1+1"], { encoding: "utf8" }).status === 0
const math = (w, req, more) => ext(w, "math", Object.assign({ command: "math", context: "command", query: "", preferences: {} }, req), more)
const q = { skip: qalc ? false : "qalc is not installed" }

test("Math: sums, units, a conversion", q, () => {
  const w = world()
  const a = math(w, { query: "2+2", context: "root" }).items[0]
  assert.equal(a.title, "4")
  assert.deepEqual(a.hero.to, { value: "4", unit: "", unitFirst: false, label: "" })
  assert.equal(a.section, "Calculator")
  const k = math(w, { query: "100 km/h to m/s" }).items[0]
  assert.equal(k.hero.to.unit, "m/s")
  assert.ok(k.hero.to.value.startsWith("27.77"))
  assert.equal(k.hero.from.value, "100")
  const c = math(w, { query: "20 usd to brl", context: "root" }).items[0]
  assert.equal(c.hero.to.unit, "BRL")
  assert.ok(c.actions.some(x => x.id === "update-rates"))
})

test("Math: the root answers only to what looks like a calculation; invalid ones answer nothing", q, () => {
  const w = world()
  for (const t of ["hello world", "nagi workspace label 6 Q", "foo bar 3", "42", "firefox", "2+", "1/0", "5 apples + 2"]) {
    assert.deepEqual(math(w, { query: t, context: "root" }).items, [], t)
  }
  // in the command the same garbage says why
  assert.match(math(w, { query: "hello world" }).error, /can't read/)
  assert.equal(math(w, { query: "sqrt(16)", context: "root" }).items[0].title, "4")
  assert.equal(math(w, { query: "1e3*2", context: "root" }).items[0].title, "2000")
})

test("Math: the rates' date, and ↵ copies the answer and remembers it (short history)", q, () => {
  const w = world()
  const sys = join(w, "sys")
  mkdirSync(sys)
  writeFileSync(join(sys, "eurofxref-daily.xml"), "<Cube time='2026-12-17'>")
  const more = { NAGI_QALC_SYSTEM: sys, NAGI_QALC_DATA: join(w, "nodata") }
  const c = math(w, { query: "10 eur to usd", context: "root" }, more).items[0]
  assert.match(c.hero.note, /^Exchange rates from 17 Dec 2026 \(2 days old\)/)
  assert.equal(math(w, { query: "3*3", context: "root" }, more).items[0].hero.note, "")
  assert.equal(math(w, {}, more).items.length, 0)
  assert.equal(math(w, { context: "action", action: "copy", item: "calc:3*3" }).notice, "Copied")
  assert.equal(readFileSync(join(temp, "copy.data"), "utf8"), "9")
  math(w, { context: "action", action: "copy-both", item: "calc:2^10" })
  assert.equal(readFileSync(join(temp, "copy.data"), "utf8"), "2^10 = 1024")
  const h = math(w, {}).items
  assert.deepEqual(h.map(i => [i.title, i.subtitle]), [["1024", "2^10"], ["9", "3*3"]])
  assert.equal(math(w, { context: "action", action: "clear", item: "hist:3*3" }).notice, "History cleared")
  assert.deepEqual(math(w, {}).items, [])
  // never more than ten
  for (let i = 1; i <= 12; i++) math(w, { context: "action", action: "copy", item: "calc:" + i + "+1" })
  assert.equal(math(w, {}).items.length, 10)
})

// ---- the engine's pieces
test("format: hero rows, the GNOME file list in a drag, answers with `error`, button preferences, rootTop", () => {
  const ok = () => [{ id: "a", title: "A", type: "backend" }]
  const norm = (raw) => plain(Items.fromRaw("m/m", raw, a => a.map(x => Object.assign({ key: "", confirm: null }, x)), () => {}))
  const hero = norm({ id: "x", title: "4", actions: ok(), hero: { from: { value: "2+2" }, to: { value: "4", unit: "u", unitFirst: true }, note: "n" } }).hero
  assert.deepEqual(hero, { from: { value: "2+2", unit: "", unitFirst: false, label: "" }, to: { value: "4", unit: "u", unitFirst: true, label: "" }, note: "n" })
  assert.equal(norm({ id: "x", title: "4", actions: ok(), hero: { from: { value: "1" } } }).hero, null)
  const m = plain(Items.mime({ kind: "file", path: "/tmp/a b.txt" }, null))
  assert.equal(m["text/uri-list"], "file:///tmp/a%20b.txt\r\n")
  assert.equal(m["x-special/gnome-copied-files"], "copy\nfile:///tmp/a%20b.txt")
  assert.equal(m["application/x-kde-cutselection"], "0")
  assert.deepEqual(Object.keys(plain(Items.mime({ kind: "text", text: "t" }, null))), ["text/plain"])
  assert.equal(plain(Items.mime({ kind: "image", path: "/tmp/i.png" }, new ArrayBuffer(2)))["x-special/gnome-copied-files"], "copy\nfile:///tmp/i.png")

  const r = plain(Manifest.interpret({ timeoutMs: 100 }, 0, '{"items":[],"error":"cliphist is missing"}', ""))
  assert.deepEqual(r, { error: "cliphist is missing", kind: "backend" })

  const parsed = Manifest.parse({ id: "e", source: "user", dir: "/x", manifest: { name: "E", commands: [{ id: "c", name: "C", root: true, rootTop: true }],
    preferences: [{ id: "clear", title: "Clear", type: "button", label: "Clear", action: "wipe", confirm: { title: "T" } }] } }).ext
  assert.equal(parsed.commands[0].rootTop, true)
  const b = parsed.preferences[0]
  assert.deepEqual([b.type, b.action, b.label, b.confirm.title], ["button", "wipe", "Clear", "T"])
  assert.equal(b.valid("x"), false)

  const hit = id => ({ item: { id }, ranges: [], subtitleRanges: [] })
  const rows = View.root(true, [hit("r")], [{ label: "Calculator", top: true, hits: [hit("m")] }, { label: "Other", hits: [hit("o")] }], [], [])
  assert.deepEqual(plain(rows).filter(x => x.type === "section").map(x => x.label), ["Calculator", "Results", "Other"])
})

test("the key recorder's submap is left when stopped, when the parent dies and after the time", async () => {
  const w = world()
  const e = env(w)
  const run = (script) => spawnSync("bash", ["-c", script], { env: e, encoding: "utf8" })
  run(`'${join(repo, "bin/nagi")}' launcher submap hold 1`)
  assert.deepEqual(hypr(w), ['hl.dsp.submap("nagi-record")', 'hl.dsp.submap("reset")'])
  writeFileSync(join(w, "hypr.log"), "")
  // the parent killed with -9: the hold notices and resets
  run(`'${join(repo, "bin/nagi")}' launcher submap hold 30 & sleep 1; kill -9 $$`)
  assert.ok(await wait(() => hypr(w).length === 2, 4000), hypr(w).join("|"))
  assert.equal(hypr(w)[1], 'hl.dsp.submap("reset")')
  assert.notEqual(run(`'${join(repo, "bin/nagi")}' launcher submap nope`).status, 0)
})
