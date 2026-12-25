// The native file extensions (45b): Downloads and Screenshots' real backends against test
// folders (fake files, a big folder, a deleted one), the trash of a private XDG_DATA_HOME (never
// the real one: a canary is checked first), a fake wl-copy, the shortcut / preference / alias
// writers of `nagi launcher`, the Configure page's rows and the key recorder.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync, utimesSync, chmodSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load, plain } from "../dock/load.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const C = load("launcher/js/configure.js")
const M = load("launcher/js/manifest.js")
const temp = mkdtempSync(join(tmpdir(), "nagi-files-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))

const NOW = Math.floor(Date.parse("2026-12-19T12:00:00Z") / 1000)
const day = n => NOW - n * 86400

// a fake wl-copy first in PATH: its type and what it was given
const bin = join(temp, "bin")
mkdirSync(bin)
writeFileSync(join(bin, "wl-copy"), `#!/bin/sh\necho "$*" > "${temp}/copy.args"\ncat > "${temp}/copy.data"\n`)
chmodSync(join(bin, "wl-copy"), 0o755)

let n = 0
function world() {
  const w = join(temp, "w" + n++)
  for (const d of ["dl", "caps", "data", "cache", "config", "xdg"]) mkdirSync(join(w, d), { recursive: true })
  writeFileSync(join(w, "xdg/user-dirs.dirs"), `XDG_DOWNLOAD_DIR="${join(w, "dl")}"\n`)
  return w
}
function env(w, more = {}) {
  return Object.assign({}, process.env, {
    PATH: bin + ":" + process.env.PATH, HOME: process.env.HOME, XDG_DATA_HOME: join(w, "data"), XDG_CACHE_HOME: join(w, "cache"),
    XDG_CONFIG_HOME: join(w, "xdg"), NAGI_CONFIG_DIR: join(w, "config"), NAGI_CAPTURES_DIR: join(w, "caps"),
    NAGI_THUMBNAIL_DIR: join(w, "cache/thumbs"), NAGI_NOW: String(NOW), NAGI_TRASH_DIR: join(w, "trash"),
    NAGI_LAUNCHER_BINDS: join(w, "binds.json"), TZ: "UTC" }, more)
}
function file(w, dir, name, text = "x", age = 0) {
  const p = join(w, dir, name)
  writeFileSync(p, text)
  utimesSync(p, day(age), day(age))
  return p
}
function backend(w, ext, req, more) {
  const r = spawnSync(join(repo, "shell/launcher/extensions", ext, ext === "downloads" ? "backend.mjs" : "backend.mjs"), [JSON.stringify(req)],
    { env: env(w, more), encoding: "utf8", maxBuffer: 1 << 26 })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}
const dl = (w, req = {}) => backend(w, "downloads", Object.assign({ command: "downloads", context: "command", query: "", filter: "all", limit: 200, preferences: { folder: "" } }, req))
// lib/thumbs.mjs, as the shell runs it: these pictures' thumbnails at this size
const thumbs = (w, box, names, more) => {
  const r = spawnSync("sh", ["-c", '(printf "%s\\n" "$1"; sleep 2) | "$0" serve screenshots-screenshots "$2" "$3"',
    join(repo, "shell/launcher/lib/thumbs.mjs"), JSON.stringify({ pictures: names.map(n => join(w, "caps", n)) }), box, join(w, "caps")],
    { env: env(w, { NAGI_THUMBS_IDLE: "50", ...more }), encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim().split("\n").map(l => JSON.parse(l))
}
const shots = (w, req = {}) => backend(w, "screenshots", Object.assign({ command: "screenshots", context: "command", query: "", limit: 200, preferences: {} }, req))

test("Downloads: XDG folder, newest first, sections, sizes, icons, detail, drag, watch", () => {
  const w = world()
  file(w, "dl", "old.txt", "hello", 40)
  file(w, "dl", "slides-ihc.pdf", "%PDF", 0)
  file(w, "dl", "week.zip", "PK", 3)
  file(w, "dl", ".hidden", "x", 0)
  file(w, "dl", "movie.mp4.part", "x", 0)
  mkdirSync(join(w, "dl/a folder"))
  const r = dl(w)
  const titles = r.items.map(i => i.title)
  assert.ok(!titles.includes(".hidden") && !titles.includes("movie.mp4.part"))
  assert.equal(titles.indexOf("slides-ihc.pdf") < titles.indexOf("week.zip"), true)
  assert.equal(titles.indexOf("week.zip") < titles.indexOf("old.txt"), true)
  const pdf = r.items.find(i => i.title === "slides-ihc.pdf")
  assert.equal(pdf.section, "Today")
  assert.equal(r.items.find(i => i.title === "week.zip").section, "This week")
  assert.equal(r.items.find(i => i.title === "old.txt").section, "Older")
  assert.match(pdf.icon, /^theme:/)
  assert.deepEqual(pdf.drag, { file: join(w, "dl/slides-ihc.pdf") })
  assert.equal(r.watch, join(w, "dl"))
  assert.deepEqual(pdf.detail.metadata.map(m => m.label), ["File", "Size", "Type", "Modified", "Where"])
  assert.equal(pdf.detail.metadata[2].value, "PDF document")
  assert.deepEqual(pdf.actions.map(a => a.title), ["Open File", "Show in Folder", "Copy File", "Copy Path", "Move to Trash"])
  assert.equal(pdf.actions[4].confirm, undefined)
  assert.match(r.items.find(i => i.title === "old.txt").accessories.join(" "), /5 B/)
})

test("Downloads: the folder preference, the search and the filters", () => {
  const w = world()
  const other = join(w, "elsewhere")
  mkdirSync(other)
  file(w, "dl", "in-xdg.txt")
  writeFileSync(join(other, "pic.png"), "x")
  writeFileSync(join(other, "doc.pdf"), "x")
  writeFileSync(join(other, "song.mp3"), "x")
  const t = r => r.items.map(i => i.title).sort()
  assert.deepEqual(t(dl(w, { preferences: { folder: other } })), ["doc.pdf", "pic.png", "song.mp3"])
  assert.deepEqual(t(dl(w, { preferences: { folder: other }, query: "PI" })), ["pic.png"])
  assert.deepEqual(t(dl(w, { preferences: { folder: other }, filter: "images" })), ["pic.png"])
  assert.deepEqual(t(dl(w, { preferences: { folder: other }, filter: "documents" })), ["doc.pdf"])
  assert.deepEqual(t(dl(w, { preferences: { folder: other }, filter: "media" })), ["song.mp3"])
  assert.deepEqual(t(dl(w)), ["in-xdg.txt"])
  assert.match(dl(w, { preferences: { folder: join(w, "missing") } }).error, /can't read/)
})

test("Downloads: a big folder is paged by the limit and keeps its total", () => {
  const w = world()
  for (let i = 0; i < 1000; i++) file(w, "dl", `f${String(i).padStart(4, "0")}.txt`, "x", 0)
  const t0 = Date.now()
  const a = dl(w)
  assert.ok(Date.now() - t0 < 4000)
  assert.equal(a.items.length, 200)
  assert.equal(a.total, 1000)
  assert.equal(dl(w, { limit: 400 }).items.length, 400)
  assert.equal(dl(w, { limit: 5000 }).items.length, 1000)
  assert.equal(dl(w, { query: "f09", limit: 200 }).total, 100)
})

test("Downloads: copy file, a vanished file, and the trash with Undo (a private trash)", () => {
  const w = world()
  const p = file(w, "dl", "keep.txt", "hello")
  // copy: the fake wl-copy gets the file's URI as text/uri-list
  const c = backend(w, "downloads", { context: "action", action: "copy-file", item: p, preferences: { folder: "" } })
  assert.equal(c.notice, "File copied")
  assert.match(readFileSync(join(temp, "copy.args"), "utf8"), /text\/uri-list/)
  assert.equal(readFileSync(join(temp, "copy.data"), "utf8"), "file://" + p + "\r\n")
  // outside the folder, or gone: refused, nothing touched
  assert.equal(backend(w, "downloads", { context: "action", action: "trash", item: "/etc/hostname", preferences: { folder: "" } }).notice, "That file is gone")
  assert.ok(existsSync("/etc/hostname"))
  // the trash is the world's own ($NAGI_TRASH_DIR): the real one stays as it is
  const real = join(process.env.HOME, ".local/share/Trash/files")
  const before = existsSync(real) ? readdirSync(real).length : 0
  const mine = join(w, "trash/files")
  const t = backend(w, "downloads", { context: "action", action: "trash", item: p, preferences: { folder: "" } })
  assert.equal(t.notice, "Moved to trash · Undo")
  assert.deepEqual(t.close, false)
  assert.deepEqual(t.undo, { id: "restore", item: p })
  assert.equal(existsSync(p), false)
  assert.ok(existsSync(join(mine, "keep.txt")))
  assert.equal(dl(w).items.some(i => i.title === "keep.txt"), false)
  const u = backend(w, "downloads", { context: "action", action: "restore", item: p, preferences: { folder: "" } })
  assert.equal(u.notice, "Restored")
  assert.equal(readFileSync(p, "utf8"), "hello")
  assert.equal(existsSync(join(mine, "keep.txt")), false)
  assert.equal(existsSync(real) ? readdirSync(real).length : 0, before, "the real trash was touched")
})

test("Undo across disks: a trash on /dev/shm is copied back, not renamed", { skip: !existsSync("/dev/shm") }, () => {
  const w = world()
  const shm = mkdtempSync("/dev/shm/nagi-files-test-")
  try {
    const p = file(w, "dl", "far.txt", "far away")
    const more = { NAGI_TRASH_DIR: shm }
    const run = (action) => backend(w, "downloads", { context: "action", action, item: p, preferences: { folder: "" } }, more)
    assert.equal(run("trash").notice, "Moved to trash · Undo")
    assert.equal(existsSync(p), false)
    assert.equal(run("restore").notice, "Restored")
    assert.equal(readFileSync(p, "utf8"), "far away")
    assert.deepEqual(readdirSync(join(shm, "files")), [])
    assert.deepEqual(readdirSync(join(shm, "info")), [])
    // nothing to restore twice, and never over a file that is there
    assert.equal(run("restore").notice, "it is not in the trash any more")
  } finally {
    rmSync(shm, { recursive: true, force: true })
  }
})

test("a thumbnail fits whole in the tile's box and is never bigger than the picture (47b)", t => {
  const w = world()
  const made = (name, size) => spawnSync("magick", ["-size", size, "xc:navy", join(w, "caps", name)]).status === 0
  if (!made("wide.png", "1600x400") || !made("tall.png", "300x1200") || !made("tiny.png", "60x40")) return t.skip("no magick")
  const size = p => spawnSync("magick", ["identify", "-format", "%wx%h", p], { encoding: "utf8" }).stdout
  const names = ["wide.png", "tall.png", "tiny.png"]
  const tile = { width: 341, height: 213, store: "screenshots-screenshots" }
  thumbs(w, "341x213", names)
  const r = shots(w, { tile })
  const of = n => size(r.items.find(i => i.subtitle === n).thumb)
  assert.deepEqual(names.map(of), ["341x85", "53x213", "60x40"])
  // a smaller tile (another monitor) uses the same ones; a bigger one makes them again (47b2)
  thumbs(w, "227x142", names)
  assert.deepEqual(shots(w, { tile }).items, r.items)
  assert.equal(of("wide.png"), "341x85")
  thumbs(w, "500x300", names)
  assert.equal(size(shots(w, { tile }).items.find(i => i.subtitle === "wide.png").thumb), "500x125")
})

test("Screenshots: the capture's own folder, newest first, the pictures themselves, drag as image", () => {
  const w = world()
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64")
  for (const [name, age] of [["capture-2026-12-19_11-00-00.png", 0], ["capture-2026-12-18_20-41-00.png", 1], ["capture-2026-12-10_09-00-00.png", 9]]) {
    writeFileSync(join(w, "caps", name), png)
    utimesSync(join(w, "caps", name), day(age), day(age))
  }
  writeFileSync(join(w, "caps/notes.txt"), "not a picture")
  const r = shots(w)
  assert.deepEqual(r.items.map(i => i.subtitle), ["capture-2026-12-19_11-00-00.png", "capture-2026-12-18_20-41-00.png", "capture-2026-12-10_09-00-00.png"])
  assert.equal(r.total, 3)
  assert.equal(r.watch, join(w, "caps"))
  assert.deepEqual(r.items.map(i => i.title), ["Today 12:00", "Yesterday 12:00", "10 Dec 12:00"])
  assert.deepEqual(r.items[0].drag, { image: join(w, "caps/capture-2026-12-19_11-00-00.png") })
  assert.deepEqual(r.items[0].actions.map(a => a.title), ["Copy to Clipboard", "Open", "Edit", "Show in Folder", "Move to Trash"])
  assert.deepEqual(r.items[0].actions[2].argv, ["nagi", "capture", "edit", join(w, "caps/capture-2026-12-19_11-00-00.png")])
  // the backend makes no thumbnail (lib/thumbs.mjs does, apart): it answers with the pictures (47b2)
  assert.equal(r.items[0].image, join(w, "caps/capture-2026-12-19_11-00-00.png"))
  assert.ok(!r.items[0].thumb)
  assert.equal(existsSync(join(w, "cache/thumbs/thumbs")), false)
  assert.equal(shots(w, { query: "12-18" }).items.length, 1)
  assert.equal(shots(w, { query: "yesterday" }).items.length, 1)
  // copy image: the fake wl-copy gets the bytes as image/png
  const p = join(w, "caps/capture-2026-12-19_11-00-00.png")
  assert.deepEqual(backend(w, "screenshots", { context: "action", action: "copy-image", item: p }), {})
  assert.match(readFileSync(join(temp, "copy.args"), "utf8"), /image\/png/)
  assert.deepEqual(readFileSync(join(temp, "copy.data")), png)
})

test("Screenshots: the folder comes from the capture's config; a missing one is empty", () => {
  const w = world()
  rmSync(join(w, "caps"), { recursive: true })
  assert.deepEqual(shots(w).items, [])
  const folder = join(w, "elsewhere")
  mkdirSync(folder)
  writeFileSync(join(folder, "a.png"), "x")
  const r = shots(w, {}, undefined)
  assert.equal(r.items.length, 0)
  const own = backend(w, "screenshots", { context: "items", query: "", limit: 200 }, { NAGI_CAPTURES_DIR: folder })
  assert.equal(own.items.length, 1)
})

test("nagi launcher shortcuts set: saved and applied, a taken key refused, none removes", () => {
  const w = world()
  const nagi = (args, more) => spawnSync(join(repo, "bin/nagi"), ["launcher", ...args], { env: env(w, more), encoding: "utf8", maxBuffer: 1 << 26 })
  writeFileSync(join(w, "binds.json"), JSON.stringify([{ modmask: 76, key: "Y", description: "Something", mouse: false, submap: "" }]))
  let r = nagi(["shortcuts", "set", "downloads", "HYPR + SHIFT + X", "--json"])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout).caps, ["HYPR", "Shift", "X"])
  assert.equal(JSON.parse(readFileSync(join(w, "config/launcher.json"), "utf8")).shortcuts["downloads/downloads"], "HYPR + SHIFT + X")
  assert.match(readFileSync(join(w, "config/hypr/launcher.lua"), "utf8"), /SHIFT \+ X.*open\("downloads\/downloads"\)/)
  r = nagi(["shortcuts", "set", "screenshots", "HYPR + Y", "--json"])
  assert.equal(r.status, 1)
  const bad = JSON.parse(r.stdout)
  assert.equal(bad.ok, false)
  assert.match(bad.reason, /Hyprland binds it already \(Something\)/)
  assert.equal(JSON.parse(readFileSync(join(w, "config/launcher.json"), "utf8")).shortcuts["screenshots/screenshots"], undefined)
  assert.equal(nagi(["shortcuts", "set", "downloads", "banana", "--json"]).status, 1)
  assert.equal(nagi(["shortcuts", "set", "downloads", "none"]).status, 0)
  assert.equal(JSON.parse(nagi(["caps"]).stdout)["downloads/downloads"], undefined)
  assert.match(readFileSync(join(w, "config/hypr/launcher.lua"), "utf8"), /^(?!.*downloads\/downloads"\)).*$/ms)
  assert.notEqual(nagi(["shortcuts", "set", "nothing", "HYPR + Q"]).status, 0)
})

test("the defaults: Downloads HYPR+SHIFT+D, Screenshots HYPR+SHIFT+S; a taken one is left out", () => {
  const w = world()
  const nagi = (args) => spawnSync(join(repo, "bin/nagi"), ["launcher", ...args], { env: env(w), encoding: "utf8" })
  writeFileSync(join(w, "binds.json"), "[]")
  assert.deepEqual(JSON.parse(nagi(["caps"]).stdout), { "apps/apps": ["HYPR", "A"], "downloads/downloads": ["HYPR", "Shift", "D"], "screenshots/screenshots": ["HYPR", "Shift", "S"], "clipboard/clipboard": ["HYPR", "Shift", "V"] })
  writeFileSync(join(w, "binds.json"), JSON.stringify([{ modmask: 76, key: "S", description: "Taken", mouse: false, submap: "" }].map(b => Object.assign(b, { modmask: 76 | 1 }))))
  const check = JSON.parse(nagi(["shortcuts", "check", "--json"]).stdout)
  assert.equal(check.ok, false)
  assert.ok(check.problems.some(p => /screenshots\/screenshots.*Hyprland binds it already/.test(p)))
  assert.equal(JSON.parse(nagi(["caps"]).stdout)["screenshots/screenshots"], undefined)
})

test("nagi launcher config pref / alias: checked, written, one alias per command", () => {
  const w = world()
  const nagi = args => spawnSync(join(repo, "bin/nagi"), ["launcher", ...args], { env: env(w), encoding: "utf8" })
  assert.equal(nagi(["config", "pref", "downloads", "folder", JSON.stringify("/tmp/x")]).status, 0)
  assert.equal(nagi(["config", "pref", "downloads", "folder", "5"]).status, 1)
  assert.equal(nagi(["config", "pref", "downloads", "nope", '"x"']).status, 1)
  assert.equal(JSON.parse(readFileSync(join(w, "config/launcher.json"), "utf8")).extensions.downloads.preferences.folder, "/tmp/x")
  assert.equal(nagi(["config", "alias", "downloads", "DL"]).status, 0)
  assert.equal(nagi(["config", "alias", "screenshots", "dl"]).status, 1)
  assert.equal(nagi(["config", "alias", "screenshots", "bad alias"]).status, 1)
  assert.equal(JSON.parse(readFileSync(join(w, "config/launcher.json"), "utf8")).aliases["downloads/downloads"], "dl")
  assert.equal(nagi(["config", "alias", "downloads", "none"]).status, 0)
  assert.deepEqual(JSON.parse(readFileSync(join(w, "config/launcher.json"), "utf8")).aliases, {})
})

test("the run's limit: asked for, and the answer cut to it", () => {
  const cmd = { id: "c", timeoutMs: 3000, search: "backend" }
  assert.equal(JSON.parse(M.request(cmd, { context: "command" })).limit, 200)
  assert.equal(JSON.parse(M.request(cmd, { context: "command", limit: 400 })).limit, 400)
  assert.equal(JSON.parse(M.request(cmd, { context: "command", limit: 99999 })).limit, 2000)
  const many = JSON.stringify({ items: Array.from({ length: 500 }, (_, i) => ({ id: "i" + i })) })
  assert.equal(M.interpret(cmd, 0, many, "", 300).value.items.length, 300)
  assert.equal(M.interpret(cmd, 0, many, "").value.items.length, 200)
})

test("Configure rows: Hotkey and Alias, then the preferences, filtered by the search", () => {
  const prefs = [
    { id: "keep", title: "Keep entries", description: "", type: "select", options: [{ value: "100", title: "100" }, { value: "200", title: "200" }], default: "100" },
    { id: "images", title: "Save images", description: "", type: "toggle", options: [], default: true }
  ]
  const ext = { id: "clip", name: "History", preferences: prefs }
  const rows = C.rows(ext, { key: "clip/h" }, { keep: "200", images: true }, "cb", ["HYPR", "V"], {}, "")
  assert.deepEqual(plain(rows.map(r => r.type === "section" ? "# " + r.label : r.id)), ["# Command", "hotkey", "alias", "# History", "pref:keep", "pref:images"])
  assert.deepEqual(plain(rows[1].keys), ["HYPR", "V"])
  assert.equal(rows[1].description, "Press Enter to record a new one")
  assert.equal(C.valueText(rows[4]), "200")
  assert.equal(C.primary(rows[5]), "Toggle")
  assert.equal(C.nextOption(prefs[0].options, "200", 1), "100")
  assert.equal(C.nextOption(prefs[0].options, "100", -1), "200")
  const found = C.rows(ext, { key: "clip/h" }, {}, "", [], {}, "ali")
  assert.deepEqual(plain(found.map(r => r.type === "section" ? "# " + r.label : r.id)), ["# Command", "alias"])
  const rec = C.rows(ext, { key: "clip/h" }, {}, "", ["HYPR", "V"], { recording: true }, "")
  assert.equal(rec[1].keys.length, 0)
  assert.match(rec[1].description, /Esc cancels/)
  const warn = C.rows(ext, { key: "clip/h" }, {}, "", [], { message: "Hyprland binds it already", warn: true }, "")
  assert.equal(warn[1].warn, true)
  // an extension with no preferences: only the Command group
  assert.equal(C.rows({ id: "a", name: "A", preferences: [] }, {}, {}, "", [], {}, "").filter(r => r.type === "section").length, 1)
})

test("the key recorder: what it records is what `nagi launcher` accepts", () => {
  const C = load("js/combo.js")
  // what it records is what `nagi launcher` accepts
  const w = world()
  const r = spawnSync(join(repo, "bin/nagi"), ["launcher", "shortcuts", "set", "downloads", C.recorded(true, true, true, true, 0x44).combo, "--json"], { env: env(w), encoding: "utf8" })
  assert.equal(JSON.parse(r.stdout).ok, true)
})
