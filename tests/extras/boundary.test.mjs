// nagi-shell × nagi-extras (docs/agents/extras.md): the shell works without any extra, so
// nothing outside extras/ may import, source or call something inside it. An extra may use
// the shell's commands; the shell finds extras only by looking in the folder (bin/nagi).
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url))
// the tests of the rule and of the lookup itself, with made-up extras
const self = "tests/extras/"

// a path into one extra: extras/<id> (placeholders like extras/<id> and extras/README.md are not)
const intoExtra = /(?<![\w.-])extras\/([a-z0-9][a-z0-9_-]*)(?![\w.])/g

// files: [{ path, text }], commands: the extras' command names. Docs and Markdown may talk
// about extras; code and config may not reach one.
export function violations(files, commands) {
  const out = []
  const calls = commands.map(c => ({ c, re: new RegExp(`\\bnagi(?:-|\\s+)${c.replace(/[-]/g, "\\-")}(?![\\w-])`) }))
  for (const { path, text } of files) {
    if (path.startsWith("extras/") || path.startsWith("docs/") || path.endsWith(".md") || path.startsWith(self)) continue
    for (const m of text.matchAll(intoExtra)) out.push(`${path}: path into an extra (${m[0]})`)
    for (const { c, re } of calls) if (re.test(text)) out.push(`${path}: calls the extra command "${c}"`)
  }
  return out
}

function repoFiles() {
  const r = spawnSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: repo, encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.split("\0").filter(Boolean).filter(p => existsSync(join(repo, p)) && statSync(join(repo, p)).isFile())
    .map(p => ({ path: p, buf: readFileSync(join(repo, p)) }))
    .filter(f => !f.buf.subarray(0, 8000).includes(0))   // text only
    .map(f => ({ path: f.path, text: f.buf.toString("utf8") }))
}

function extraCommands() {
  const dir = join(repo, "extras")
  const out = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || !existsSync(join(dir, e.name, "bin"))) continue
    for (const f of readdirSync(join(dir, e.name, "bin"))) if (f.startsWith("nagi-")) out.push(f.slice(5))
  }
  return out
}

test("the check catches a reach into extras/ and lets the rest through", () => {
  const files = [
    { path: "shell/bar/Bar.qml", text: 'import "../../extras/pkg/Thing.qml"' },
    { path: "bin/nagi", text: 'source "$NAGI_PATH/extras/zsh/lib.sh"\nfor d in "$base"/*/; do' },
    { path: "default/hypr/binds.lua", text: 'bind("SUPER+P", "nagi pkg install")' },
    { path: "bin/nagi-doctor", text: "# extras/<id>/bin/nagi-<command> (extras/README.md)\nnagi pkgx" },
    { path: "extras/pkg/bin/nagi-pkg", text: "nagi theme apps; extras/pkg/lib" },
    { path: "docs/agents/extras.md", text: "extras/pkg/bin/nagi-pkg, nagi pkg install" },
  ]
  assert.deepEqual(violations(files, ["pkg"]), [
    "shell/bar/Bar.qml: path into an extra (extras/pkg)",
    "bin/nagi: path into an extra (extras/zsh)",
    "default/hypr/binds.lua: calls the extra command \"pkg\"",
  ])
})

test("nothing outside extras/ reaches into an extra", () => {
  assert.deepEqual(violations(repoFiles(), extraCommands()), [])
})
