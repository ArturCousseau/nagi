// nagi-dev release check, in a clone of this checkout with an origin in the same temporary folder: each thing that
// stops a release, and that it changes nothing.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { buildPackage, git } from "./build.mjs"

test("release check says what is missing, and changes nothing", t => {
  const top = mkdtempSync(join(tmpdir(), "nagi-check-"))
  t.after(() => rmSync(top, { recursive: true, force: true }))
  const { clone } = buildPackage(top), temporary = join(top, "tmp"), origin = join(top, "origin.git")
  spawnSync("mkdir", [temporary])
  const refs = () => git(clone, "for-each-ref") + git(origin, "for-each-ref")
  const check = () => {
    const before = refs()
    const r = spawnSync(join(clone, "dev/bin/nagi-dev"), ["release", "check"], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: top, XDG_RUNTIME_DIR: top, TMPDIR: temporary } })
    assert.equal(refs(), before)
    assert.deepEqual(readdirSync(temporary), [])
    return { status: r.status, out: r.stdout + r.stderr, bad: r.stdout.split("\n").filter(l => l.startsWith("  x ")) }
  }
  const commit = (text, push = true) => {
    writeFileSync(join(clone, "VERSION"), text + "\n")
    git(clone, "commit", "-qam", text)
    if (push) git(clone, "push", "-q", "origin", "main")
  }
  git(clone, "branch", "-M", "main")
  git(top, "init", "-q", "--bare", "origin.git")
  git(clone, "remote", "add", "origin", origin)
  git(clone, "push", "-q", "origin", "main")

  commit("1.0")
  let r = check()
  assert.deepEqual([r.status, r.bad.length], [1, 2], r.out)
  assert.match(r.out, /x {3}VERSION is X\.Y\.Z: it is "1\.0"/)

  commit("1.0.0")
  r = check()
  assert.deepEqual([r.status, r.bad], [0, []], r.out)
  assert.match(r.out, /ok {2}the package builds \(nagi-1\.0\.0\.tar\.gz\)\n\nv1\.0\.0 can be published/)

  const only = (why, undo) => {
    r = check()
    assert.equal(r.status, 1, r.out)
    assert.equal(r.bad.length, 1, r.out)
    assert.match(r.bad[0], why)
    undo()
  }
  git(clone, "tag", "v1.0.0")
  only(/its tag is new: v1\.0\.0 is here already/, () => { git(clone, "push", "-q", "origin", "v1.0.0"); git(clone, "tag", "-d", "v1.0.0") })
  only(/v1\.0\.0 is on origin already/, () => git(origin, "tag", "-d", "v1.0.0"))
  git(clone, "checkout", "-q", "-b", "other")
  only(/on main: on other/, () => git(clone, "checkout", "-q", "main"))
  commit("1.0.1", false)
  only(/the same as origin's main: origin's main is .* push or pull first/, () => git(clone, "push", "-q", "origin", "main"))

  writeFileSync(join(clone, "new"), "")
  r = check()
  assert.equal(r.bad.length, 2, r.out)
  assert.match(r.out, /nothing uncommitted: 1 changed[\s\S]*the package builds: not tried/)
  rmSync(join(clone, "new"))
  git(clone, "remote", "set-url", "origin", join(top, "nowhere"))
  r = check()
  assert.equal(r.bad.length, 2, r.out)
  assert.match(r.out, /origin didn't answer/)
})
