// The release package of this checkout as it is now, uncommitted changes too: a clone with one commit,
// in a temporary folder, and `nagi-dev release build` there. Nothing is written in this repo.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { cpSync, lstatSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

export const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
export const version = readFileSync(join(repo, "VERSION"), "utf8").trim()

export const git = (dir, ...args) => {
  const r = spawnSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args],
    { encoding: "utf8", maxBuffer: 1 << 26 })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}

export const build = (top, dir) => spawnSync(join(top, "clone/dev/bin/nagi-dev"), ["release", "build", dir],
  { encoding: "utf8", env: { PATH: process.env.PATH, HOME: top, XDG_RUNTIME_DIR: top } })

// top/clone, and the package in top/out. number: the package's VERSION, for a test that compares it with others:
// this checkout's own goes up with every release
export function buildPackage(top, number = version) {
  const clone = join(top, "clone")
  const files = git(repo, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0")
    .filter(f => f && lstatSync(join(repo, f), { throwIfNoEntry: false }))
  for (const f of new Set(files)) cpSync(join(repo, f), join(clone, f), { verbatimSymlinks: true })
  if (number !== version) writeFileSync(join(clone, "VERSION"), number + "\n")
  git(top, "init", "-q", "clone")
  git(clone, "add", "-A")
  git(clone, "commit", "-q", "-m", "all")
  const built = build(top, join(top, "out"))
  assert.equal(built.status, 0, built.stderr)
  return { clone, commit: git(clone, "rev-parse", "HEAD"), built, file: join(top, "out", `nagi-${number}.tar.gz`) }
}
