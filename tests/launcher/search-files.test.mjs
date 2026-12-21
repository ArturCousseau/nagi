// Files (45f): the real backend and the real fd against a fake home (git and plain folders with
// .gitignore, hidden ones, 10 thousand files), a fake plocate, a private trash. Nothing outside
// the temporary folder is searched.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, chmodSync } from "node:fs"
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
  assert.deepEqual(names(run({ query: "" })), [])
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
