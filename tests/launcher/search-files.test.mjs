// Files (45f): the real backend and the real fd against a fake home (git and plain folders with
// .gitignore, hidden ones, 10 thousand files), a fake plocate, a private trash. Nothing outside
// the temporary folder is searched.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, symlinkSync, utimesSync, writeFileSync, existsSync, rmSync, chmodSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const temp = mkdtempSync(join(tmpdir(), "nagi-find-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))
const home = join(temp, "home")

function file(rel, text = "x") {
  const p = join(home, rel)
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, text)
  return p
}
const notes = file("Documents/zen-notes.md")
file("Documents/sub/old zen notes.txt")
file(".config/zen-hidden.conf")
file("Developer/app/.gitignore", "build/\n")
file("Developer/app/build/zen-built.o")
file("Developer/app/src/zen.c")
file("plain/.gitignore", "zen-ignored.log\n")
file("plain/zen-ignored.log")
for (let i = 0; i < 10000; i++) file(`bulk/d${i % 50}/entry-${String(i).padStart(5, "0")}.dat`)
file("Documents/entry-main.md")

// paths (47b): the same words in names and in folders, accents, links, a folder an ignore file names
file("work/site/docs/install.md")
file("work/site/docs/agents/dock.md")
file("work/site/install-docs.txt")
file("work/site-old/docs/setup.md")
file("work/Relatórios/março.txt")
file("work/.secret/keys.txt")
file(".gitignore", "Private/\n")
file("Private/plan.txt")
mkdirSync(join(temp, "disk/photos"), { recursive: true })
writeFileSync(join(temp, "disk/photos/lisbon.jpg"), "x")
symlinkSync(join(temp, "disk/photos"), join(home, "Photos"))
symlinkSync(join(home, "work"), join(home, "work-link"))
symlinkSync("/nowhere", join(home, "broken"))
// only what a test touches is recent
const DAY = 86400
const old = Date.now() / 1000 - 90 * DAY
spawnSync("sh", ["-c", `find "${home}" -type f -exec touch -d "@${Math.floor(old)}" {} +`])

const bin = join(temp, "bin")
mkdirSync(bin)
const fake = (name, body) => {
  writeFileSync(join(bin, name), "#!/bin/sh\n" + body)
  chmodSync(join(bin, name), 0o755)
}
fake("wl-copy", `cat > "${temp}/copy.data"\n`)
// plocate answers its index: hidden, ignored, outside and gone ones included
fake("plocate", `printf '%s\\0' "${notes}" "${home}/.config/zen-hidden.conf" "${home}/gone/zen.txt" /outside/zen.txt "${home}/zen-dir-only/other.txt"\n`)

function run(req, prefs = {}, env = {}) {
  const r = spawnSync(join(repo, "shell/launcher/extensions/files/backend.mjs"),
    [JSON.stringify(Object.assign({ command: "files", context: "command", query: "", limit: 200, preferences: prefs }, req))],
    { encoding: "utf8", maxBuffer: 1 << 26, env: Object.assign({}, process.env, { HOME: home, PATH: bin + ":" + process.env.PATH,
      XDG_DATA_HOME: join(temp, "data"), XDG_CACHE_HOME: join(temp, "cache"), XDG_CONFIG_HOME: join(temp, "config"),
      NAGI_TRASH_DIR: join(temp, "trash"), NAGI_FILES_DIR: "" }, env) })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}
const names = v => v.items.map(i => i.title)

test("fd: by name, .gitignore in and outside git, hidden only when asked, the best first", () => {
  assert.deepEqual(names(run({ query: "zen" })), ["zen.c", "zen-notes.md", "old zen notes.txt"])
  assert.deepEqual(names(run({ query: "zen notes" })), ["zen-notes.md", "old zen notes.txt"])
  assert.ok(names(run({ query: "zen" }, { hidden: true })).includes("zen-hidden.conf"))
})

test("fd: included and excluded folders, folders themselves, the root's short answer", () => {
  assert.deepEqual(names(run({ query: "zen" }, { include: "~/Documents, ~/Documents/sub" })), ["zen-notes.md", "old zen notes.txt"])
  assert.deepEqual(names(run({ query: "zen" }, { exclude: "~/Documents/sub, src" })), ["zen-notes.md"])
  const dir = run({ query: "Documents" }).items[0]
  assert.equal(dir.actions[0].title, "Open Folder")
  const root = run({ query: "zen-notes", context: "root", limit: 50 }).items[0]
  assert.deepEqual([root.section, root.subtitle, root.drag.file, root.detail], ["Files", "~/Documents", notes, undefined])
  assert.deepEqual(root.actions.map(a => a.key || ""), ["", "ctrl return", "ctrl c", "ctrl shift c", "ctrl x"])
})

const paths = v => v.items.map(i => i.id.replace(home + "/", ""))

test("paths: pieces of a path in order, words in the name or the folders above, the name first", () => {
  // the folder itself, before what only starts so
  assert.deepEqual(paths(run({ query: "site/docs" })), ["work/site/docs", "work/site-old/docs", "work/site/install-docs.txt"])
  assert.deepEqual(paths(run({ query: "docs install" })), ["work/site/install-docs.txt", "work/site/docs/install.md"])
  assert.deepEqual(paths(run({ query: "install docs" })), paths(run({ query: "docs install" })))
  assert.deepEqual(paths(run({ query: "docs/dock" })), ["work/site/docs/agents/dock.md"])
  assert.deepEqual(paths(run({ query: "dock/docs" })), [])
  // a folder's contents don't come with it, and "/" at the end: folders only
  assert.deepEqual(paths(run({ query: "docs/" })), ["work/site/docs", "work/site-old/docs"])
  assert.deepEqual(paths(run({ query: "relatorios" })), ["work/Relatórios"])
  assert.deepEqual(paths(run({ query: "RELATÓRIOS/marco" })), ["work/Relatórios/março.txt"])
})

test("paths: regex characters are only characters", () => {
  file("odd/a.b (c) [d] 100%+x&y~z.txt")
  for (const q of ["a.b", "(c)", "[d]", "100%+x&y~z", "odd/(c)"]) assert.equal(run({ query: q }).items[0]?.title, "a.b (c) [d] 100%+x&y~z.txt", q)
  assert.deepEqual(names(run({ query: "a.b (x)" })), [])
  rmSync(join(home, "odd"), { recursive: true })
})

test("paths: typed ones, ~ and /, any case, hidden when asked by name, outside the home too", () => {
  assert.equal(paths(run({ query: "~/wor" }))[0], "work")
  assert.deepEqual(paths(run({ query: "~/work/site/" })), ["work/site/docs", "work/site/install-docs.txt"])
  assert.deepEqual(paths(run({ query: "~/WORK/Site/do" }))[0], "work/site/docs")
  assert.equal(paths(run({ query: home + "/work/si" }))[0], "work/site")
  assert.ok(!names(run({ query: "~/work/" })).includes(".secret"))
  assert.equal(paths(run({ query: "~/work/.sec" }))[0], "work/.secret")
  const etc = run({ query: "/etc/pass" })
  assert.equal(etc.items[0].id, "/etc/passwd")
  assert.ok(!etc.items[0].actions.some(a => a.id === "trash"), "nothing outside the searched folders goes to the trash")
  // outside, only what is right there
  assert.ok(run({ query: "/etc/fonts" }).items.every(i => i.subtitle === "/etc"))
})

test("links and ignore files: no folder of the home goes missing", () => {
  assert.deepEqual(paths(run({ query: "photos" })), ["Photos"])
  assert.equal(run({ query: "photos" }).items[0].actions[0].title, "Open Folder")
  assert.deepEqual(paths(run({ query: "lisbon" })), ["Photos/lisbon.jpg"])
  // a link into the home is there, its contents not twice
  assert.deepEqual(paths(run({ query: "work-link" })), ["work-link"])
  assert.deepEqual(paths(run({ query: "setup" })), ["work/site-old/docs/setup.md"])
  // the home's own .gitignore names it: the folder is found, what is in it by going in
  assert.deepEqual(paths(run({ query: "private" })), ["Private"])
  assert.deepEqual(paths(run({ query: "plan" })), [])
  assert.deepEqual(paths(run({ query: "", place: join(home, "Private") })), ["Private/plan.txt"])
  assert.deepEqual(names(run({ query: "broken" })), [])
})

test("a place: a folder's contents, folders first, a search inside it only", () => {
  const dir = run({ query: "site/docs" }).items[0]
  assert.equal(dir.enter, join(home, "work/site/docs"))
  const v = run({ query: "", place: dir.enter })
  assert.deepEqual(paths(v), ["work/site/docs/agents", "work/site/docs/install.md"])
  assert.equal(v.watch, dir.enter)
  assert.equal(v.items[1].enter, undefined)
  assert.deepEqual(paths(run({ query: "dock", place: dir.enter })), ["work/site/docs/agents/dock.md"])
  assert.deepEqual(paths(run({ query: "setup", place: dir.enter })), [])
  assert.match(run({ query: "", place: join(home, "gone") }).error, /gone/)
})

test("nothing typed: the home's folders, then the files opened or changed lately", () => {
  const seconds = Date.now() / 1000
  const touch = (rel, ago) => utimesSync(join(home, rel), seconds - ago, seconds - ago)
  touch("Documents/zen-notes.md", 300)
  touch("work/.secret/keys.txt", 100)
  for (let i = 0; i < 8; i++) touch(`bulk/d0/entry-${String(i * 50).padStart(5, "0")}.dat`, 1000 + i)
  mkdirSync(join(temp, "data"), { recursive: true })
  const mark = (path, ago) => `<bookmark href="file://${encodeURI(path)}" added="x" modified="x" visited="${new Date((seconds - ago) * 1000).toISOString()}">`
  writeFileSync(join(temp, "data/recently-used.xbel"), "<xbel>" + mark(join(home, "work/Relatórios/março.txt"), 200)
    + mark(join(home, "gone.txt"), 10) + mark("/etc/passwd", 5) + mark(join(home, ".config/zen-hidden.conf"), 1) + "</xbel>")
  const v = run({ query: "" })
  const of = s => v.items.filter(i => i.section === s).map(i => i.id.replace(home + "/", ""))
  assert.deepEqual(of("Folders"), ["bulk", "Developer", "Documents", "Photos", "plain", "Private", "work", "work-link"])
  // at most three changed files of one folder
  assert.deepEqual(of("Recent files"), ["work/Relatórios/março.txt", "Documents/zen-notes.md",
    "bulk/d0/entry-00000.dat", "bulk/d0/entry-00050.dat", "bulk/d0/entry-00100.dat"])
  assert.equal(run({ query: "" }, { recent: 1 }).items.filter(i => i.section === "Recent files").length, 1)
  assert.equal(run({ query: "" }, { recent: 0 }).items.filter(i => i.section === "Recent files").length, 0)
})

test("fd: 10 thousand files are counted, cut at the limit, in time", () => {
  const start = Date.now()
  const v = run({ query: "entry" })
  assert.equal(v.items.length, 200)
  assert.equal(v.total, 10001)
  assert.equal(v.items[0].title, "entry-main.md")
  assert.ok(Date.now() - start < 5000)
})

test("plocate, when chosen: what it may not show is left out", () => {
  assert.deepEqual(names(run({ query: "zen" }, { engine: "plocate" })), ["zen-notes.md"])
})

test("without fd it says so", () => {
  const only = join(temp, "only-node")
  mkdirSync(only, { recursive: true })
  if (!existsSync(join(only, "node"))) spawnSync("ln", ["-s", process.execPath, join(only, "node")])
  assert.match(run({ query: "zen" }, {}, { PATH: only }).error, /pacman -S --needed fd/)
})

test("actions: copy, trash and undo, nothing outside the searched folders", () => {
  const p = file("Documents/throwaway.txt")
  assert.equal(run({ context: "action", action: "copy-file", item: p }).notice, "File copied")
  const t = run({ context: "action", action: "trash", item: p })
  assert.equal(t.undo.id, "restore", JSON.stringify(t))
  assert.equal(existsSync(p), false)
  assert.equal(run({ context: "action", action: "restore", item: p }).notice, "Restored")
  assert.equal(existsSync(p), true)
  writeFileSync(join(temp, "outside.txt"), "x")
  for (const bad of [join(temp, "outside.txt"), home, home + "/Documents/../../outside.txt"])
    assert.match(run({ context: "action", action: "trash", item: bad }).notice, /not in a searched folder/)
  assert.equal(existsSync(join(temp, "outside.txt")), true)
})
