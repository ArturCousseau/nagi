// The release package (dev/bin/nagi-dev release build): built from what is in this checkout now, in
// temporary folders, then run there with the system faked. Without git, without the development
// files, and with somebody else's repo above it. Nothing is installed, cloned from the network,
// or started on a screen.
import "../env-guard.mjs"
import { assertFakes, assertSessionFakes, fakeBin, fakeSession } from "../fake-guard.mjs"
import { test, before, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const version = readFileSync(join(repo, "VERSION"), "utf8").trim()
const OUT = ["tests", "dev", "docs/agents", "default/wallpapers/src", "AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", ".gitattributes", ".gitignore"]
const out = f => OUT.some(o => f === o || f.startsWith(o + "/"))

let top, clone, pkg, commit, built
const git = (dir, ...args) => {
  const r = spawnSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args],
    { encoding: "utf8", maxBuffer: 1 << 26 })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
const build = dir => spawnSync(join(clone, "dev/bin/nagi-dev"), ["release", "build", dir],
  { encoding: "utf8", env: { PATH: process.env.PATH, HOME: top, XDG_RUNTIME_DIR: top } })
const walk = (d, base = "") => readdirSync(join(d, base), { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? walk(d, join(base, e.name)) : [join(base, e.name)]).sort()

before(() => {
  top = mkdtempSync(join(tmpdir(), "nagi-release-"))
  // this checkout as it is, uncommitted changes too, as a clone with one commit
  clone = join(top, "clone")
  const files = git(repo, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0")
    .filter(f => f && lstatSync(join(repo, f), { throwIfNoEntry: false }))
  for (const f of new Set(files)) cpSync(join(repo, f), join(clone, f), { verbatimSymlinks: true })
  git(top, "init", "-q", "clone")
  git(clone, "add", "-A")
  git(clone, "commit", "-q", "-m", "all")
  commit = git(clone, "rev-parse", "HEAD")
  built = build(join(top, "out"))
  assert.equal(built.status, 0, built.stderr)
  // unpacked inside a repo that isn't Nagi's
  const other = join(top, "other")
  mkdirSync(other)
  git(top, "init", "-q", "other")
  git(other, "commit", "-q", "--allow-empty", "-m", "not Nagi's")
  assert.equal(spawnSync("tar", ["-xzf", join(top, "out", `nagi-${version}.tar.gz`), "-C", other]).status, 0)
  pkg = join(other, "nagi-" + version)
})
after(() => rmSync(top, { recursive: true, force: true }))

test("the build: one folder, the sum, the same bytes again; a tree with changes is refused", () => {
  const name = `nagi-${version}.tar.gz`
  assert.deepEqual(readdirSync(join(top, "out")).sort(), [name, name + ".sha256"])
  assert.equal(spawnSync("sha256sum", ["-c", name + ".sha256"], { cwd: join(top, "out") }).status, 0)
  assert.deepEqual(readdirSync(join(top, "other")).filter(n => n !== ".git"), ["nagi-" + version])
  assert.match(built.stdout, new RegExp("files   " + walk(pkg).length + "$", "m"))
  assert.match(built.stdout, /size    \S+B \(\d+ bytes\)/)
  assert.equal(build(join(top, "again")).status, 0)
  assert.ok(readFileSync(join(top, "again", name)).equals(readFileSync(join(top, "out", name))), "two builds differ")
  assert.equal(git(clone, "tag"), "")
  writeFileSync(join(clone, "left-behind"), "")
  const r = build(join(top, "dirty"))
  rmSync(join(clone, "left-behind"))
  assert.equal(r.status, 1)
  assert.match(r.stderr, /left-behind[\s\S]*commit \(or remove\) these first/)
  assert.ok(!existsSync(join(top, "dirty")))
})

// ---- what is in it
const patterns = readFileSync(join(repo, "dev/release/files.txt"), "utf8").split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#"))
const glob = p => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/|\*/g, m => m === "*" ? "[^/]*" : "(?:[^/]+/)*") + "$")
const looksDev = f => /^(shell|applets|extras)\//.test(f) && /(^|[-_.])(tests?|specs?|bench(mark)?|mocks?|fixtures?|fake|sample|debug|scratch)([-_.]|$)/i.test(f.split("/").join("."))
const unplaced = files => files.filter(f => looksDev(f) || !patterns.some(p => glob(p).test(f)))

test("the development files are not in it, and every other file of the repo is", () => {
  const files = walk(pkg)
  assert.deepEqual(files.filter(out), [])
  assert.deepEqual(files, git(clone, "ls-files", "-z").split("\0").filter(f => f && !out(f)).sort())
  for (const f of ["applets/example/manifest.json", "default/greeter/demo/passwd", "docs/keys.md", "docs/images/nagi-overview.jpg",
    "LICENSE", "THIRD_PARTY.md", "packages-dev.txt"]) assert.ok(files.includes(f), f)
})

test("every file in it was placed on purpose (dev/release/files.txt); a new development file fails", () => {
  assert.deepEqual(unplaced(walk(pkg)), [], "in the package and not in dev/release/files.txt: read its first lines")
  const dev = ["bin/nagi-power-sample", "scripts/x.sh", "TODO.md", ".github/workflows/ci.yml", "docs/notes.md", "shell/dock/js/model.test.js",
    "shell/tests/x.qml", "shell/dev.sh", "applets/clock/js/fake-time.js", "install/try.sh", "default/hypr/notes.txt", "extras/" + "bench/x"]
  assert.deepEqual(unplaced(dev), dev)
  assert.deepEqual(patterns.filter(p => !walk(pkg).some(f => glob(p).test(f))), [], "a pattern that takes nothing")
})

test("nothing in it points at what stayed out", () => {
  const ref = /docs\/agents|nagi-dev\b|(?<![\w/.-])(\.\/)?(tests|dev)\/|AGENTS\.md|CLAUDE\.md|CONTRIBUTING\.md|wallpapers\/src|(?<![\w/.-])src\//
  // the full clone's own file, named by `nagi dev setup`
  const fine = l => l.includes("How to work on it: $dir/CONTRIBUTING.md")
  const bad = []
  for (const f of walk(pkg)) {
    if (/\.(png|jpg|ttf|otf)$/.test(f) || f.endsWith("data.json")) continue
    readFileSync(join(pkg, f), "utf8").split("\n").forEach((line, i) => {
      const md = f.endsWith(".md")
      // Markdown: links to the repo on GitHub, whole; code: comments may stay
      const text = md ? line.replace(/\[[^\]]*\]\(https:\/\/github\.com\/ArturCousseau\/nagi\/(blob|tree)\/main\/[^)]*\)/g, "")
        : line.replace(/https:\/\/github\.com\/ArturCousseau\/nagi\/\S*/g, "")
      if (ref.test(text) && (md || !/^\s*(#|\/\/|--|\*|\/\*)/.test(line)) && !fine(line)) bad.push(`${f}:${i + 1}: ${line.trim()}`)
    })
  }
  assert.deepEqual(bad, [])
  // relative links of the documents: to files that are there; the ones to GitHub: files of the repo
  for (const f of walk(pkg).filter(f => f.endsWith(".md")))
    for (const [, to] of readFileSync(join(pkg, f), "utf8").matchAll(/\]\(([^)#\s]+)[^)]*\)/g)) {
      const mine = /^https:\/\/github\.com\/ArturCousseau\/nagi\/(?:blob|tree)\/main\/(.+)/.exec(to)
      if (mine) assert.ok(existsSync(join(repo, mine[1])), f + " → " + to)
      else if (!/^[a-z]+:/.test(to)) assert.ok(existsSync(join(pkg, dirname(f), to)), f + " → " + to)
    }
})

// ---- it runs
function world(t) {
  const dir = mkdtempSync(join(top, "run-"))
  const home = join(dir, "home"), sys = join(dir, "sysroot"), fake = join(dir, "fake"), config = join(home, ".config")
  for (const d of [home, sys, fake, join(dir, "run"), join(dir, "proc")]) mkdirSync(d, { recursive: true })
  const env = { PATH: [fakeSession, fakeBin, join(home, ".local/bin"), process.env.PATH].join(":"), HOME: home, XDG_CONFIG_HOME: config,
    XDG_STATE_HOME: join(home, ".local/state"), XDG_DATA_HOME: join(home, ".local/share"), XDG_CACHE_HOME: join(home, ".cache"), XDG_RUNTIME_DIR: join(dir, "run"),
    NAGI_FAKE_SYSTEM: fake, NAGI_SYSROOT: sys, NAGI_PROC_DIR: join(dir, "proc"), NAGI_FAKE_ANSWERS: join(dir, "answers.json"),
    WAYLAND_DISPLAY: "wayland-nagi-test", NAGI_UPDATE_SETTLE: "0", NAGI_SHELL_STOP_TIMEOUT: "1", LANG: "C.UTF-8" }
  assertFakes(env)
  assertSessionFakes(env)
  const run = (cmd, args = [], { input = "", answers = [], ...extra } = {}) => {
    writeFileSync(env.NAGI_FAKE_ANSWERS, JSON.stringify(answers))
    const r = spawnSync(cmd, args, { encoding: "utf8", input, env: { ...env, ...extra }, timeout: 60000 })
    assert.doesNotMatch(r.stdout + r.stderr, /not a git repository|No such file or directory|docs\/agents|nagi-dev|(?<![\w/.-])tests\//, basename(cmd) + " " + args.join(" "))
    return r
  }
  const ok = (...a) => { const r = run(...a); assert.equal(r.status, 0, basename(a[0]) + " " + (a[1] || []).join(" ") + ":\n" + r.stdout + r.stderr); return r.stdout }
  return { dir, home, sys, fake, config, env, run, ok }
}

test("the commands of a package", t => {
  const s = world(t), nagi = join(pkg, "bin/nagi")
  assert.match(s.ok(join(pkg, "install.sh"), ["--dry-run"]), /would run: 'sudo' 'pacman'/)
  assert.deepEqual(readdirSync(s.home), [], "--dry-run wrote something")
  for (const f of ["install.sh", "install/greeter.sh", "bin/nagi-update"]) s.ok(join(pkg, f), ["--help"])
  assert.match(s.ok(nagi, ["--help"]), /nagi dev setup \[folder\]/)
  // a whole installation (fake pacman, sudo and systemctl), then the doctor finds nothing missing of Nagi's
  s.ok(join(pkg, "install.sh"))
  const doctor = JSON.parse(s.run(nagi, ["doctor", "--json"]).stdout)
  assert.deepEqual(doctor.checks.filter(c => c.status === "fail").map(c => c.text), [])
  assert.ok(!doctor.checks.some(c => /packages-dev/.test(c.text)))
  assert.equal(s.ok(nagi, ["about", "version"]).trim(), version)
  assert.equal(s.ok(nagi, ["about", "commit"]).trim(), commit.slice(0, 7))
  assert.match(s.ok(nagi, ["keys", "list"]), /launcher/i)
  assert.match(s.ok(nagi, ["theme", "list"]), /nagi-akane/)
  s.ok(nagi, ["applet", "new", "mine"])
  assert.ok(existsSync(join(s.config, "nagi/applets/mine/manifest.json")))
  s.ok(nagi, ["launcher", "ext", "new", "mine"])
  assert.match(s.ok(nagi, ["greeter", "demo"]), /Password: nagitest/)
})

test("the login screen of a package starts, and its copy knows the commit", t => {
  const s = world(t)
  const r = spawnSync("bash", ["-c", '. "$1/install/greeter-files.sh"; greeter_copy "$1" "$2" && greeter_modes "$2" && greeter_check "$2" "$1"', "-", pkg, join(s.dir, "copy")],
    { encoding: "utf8", timeout: 60000 })
  if (spawnSync("sh", ["-c", "command -v quickshell"]).status === 0) assert.equal(r.status, 0, r.stdout + r.stderr)
  const root = join(s.dir, "root")
  for (const d of ["etc/greetd", "etc/pam.d", "etc/tmpfiles.d", "usr/local/share", "var/lib"]) mkdirSync(join(root, d), { recursive: true })
  s.ok(join(pkg, "install/greeter.sh"), [], { NAGI_ROOT: root })
  assert.match(readFileSync(join(root, "usr/local/share/nagi-greeter/VERSION"), "utf8"), new RegExp("^" + commit + "\nfiles "))
})

test("nagi-update from a package: heads.txt has its commit", t => {
  const s = world(t)
  s.ok(join(pkg, "install.sh"))
  mkdirSync(join(s.sys, "etc/snapper/configs"), { recursive: true })
  writeFileSync(join(s.sys, "etc/snapper/configs/root"), "")
  s.ok("systemctl", ["enable", "--now", "limine-snapper-sync.service"])
  s.ok("systemctl", ["--user", "start", "nagi-shell.service"])
  const file = join(s.fake, "state.json"), state = JSON.parse(readFileSync(file, "utf8"))
  state.updates = { repo: ["hyprland 0.57.2-1 -> 0.58.0-1"], aur: [] }
  state.versions = { hyprland: "0.57.2-1" }
  writeFileSync(file, JSON.stringify(state))
  const r = s.run(join(pkg, "bin/nagi-update"), [], { input: "y\n" })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  const updates = join(s.home, ".local/state/nagi/updates")
  assert.equal(readFileSync(join(updates, readdirSync(updates)[0], "heads.txt"), "utf8"), `nagi ${commit} release ${pkg}\n`)
})

test("where it comes from: a clone, a worktree, a package, neither", t => {
  const s = world(t)
  const about = (dir, extra) => s.run(join(dir, "bin/nagi"), ["about", "commit"], extra)
  assert.equal(about(clone).stdout.trim(), git(clone, "rev-parse", "--short", "HEAD"))
  // the session's git variables don't move it to another repo
  assert.equal(about(clone, { GIT_DIR: join(top, "other/.git") }).stdout.trim(), git(clone, "rev-parse", "--short", "HEAD"))
  git(clone, "worktree", "add", "-q", "--detach", join(s.dir, "tree"))
  assert.equal(about(join(s.dir, "tree")).stdout.trim(), git(clone, "rev-parse", "--short", "HEAD"))
  git(clone, "worktree", "remove", "--force", join(s.dir, "tree"))
  const bare = join(s.dir, "bare")
  mkdirSync(join(bare, "bin"), { recursive: true })
  for (const f of ["bin/nagi", "bin/nagi-source.sh", "COMMIT"]) cpSync(join(clone, f), join(bare, f))
  const r = about(bare)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /the commit is unknown/)
})

// ---- nagi dev setup
test("nagi dev setup: clones after a yes and says what is left; a no does nothing", t => {
  const s = world(t), nagi = join(pkg, "bin/nagi"), from = { NAGI_DEV_REPOSITORY: clone }, dir = join(s.home, "nagi")
  let r = s.run(nagi, ["dev", "setup"], { ...from, answers: ["no"] })
  assert.equal(r.status, 130)
  assert.match(r.stdout, new RegExp("to    " + dir + "\n[\\s\\S]*Nothing was done\\."))
  assert.ok(!existsSync(dir))
  r = s.run(nagi, ["dev", "setup"], { ...from, answers: ["yes"] })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(git(dir, "rev-parse", "HEAD"), commit)
  assert.ok(existsSync(join(dir, "tests")) && existsSync(join(dir, "dev")))
  assert.match(r.stdout, /sudo pacman -S --needed .*shellcheck/)
  assert.ok(r.stdout.includes(`cd ${dir} && ./install.sh`), r.stdout)
  // only told: no package, no session file
  const log = join(s.fake, "calls.log")
  assert.doesNotMatch(existsSync(log) ? readFileSync(log, "utf8") : "", /"sudo"|"-S"|systemctl/)
  assert.deepEqual(readdirSync(s.home), ["nagi"])
  // from the clone itself, with or without a folder
  for (const args of [["dev", "setup"], ["dev", "setup", join(s.home, "more")]])
    assert.equal(s.ok(join(dir, "bin/nagi"), args, from), `This Nagi is already a full clone: ${dir}\n`)
  assert.ok(!existsSync(join(s.home, "more")))
})

test("nagi dev setup: a folder that exists, no git, no network", t => {
  const s = world(t), nagi = join(pkg, "bin/nagi"), from = { NAGI_DEV_REPOSITORY: clone }
  mkdirSync(join(s.home, "nagi"))
  writeFileSync(join(s.home, "nagi/mine"), "mine")
  symlinkSync("/nonexistent", join(s.home, "link"))
  // no answer is given: a question would fail as "unexpected"
  for (const [args, where] of [[[], "nagi"], [[join(s.home, "link")], "link"]]) {
    const r = s.run(nagi, ["dev", "setup", ...args], from)
    assert.equal(r.status, 1)
    assert.match(r.stderr, new RegExp(where + " is already there, and stays as it is"))
  }
  assert.deepEqual(readdirSync(join(s.home, "nagi")), ["mine"])
  // a PATH with everything but git
  const bin = join(s.dir, "bin")
  mkdirSync(bin)
  for (const n of readdirSync("/usr/bin")) if (!/^git/.test(n)) symlinkSync(join("/usr/bin", n), join(bin, n))
  let r = s.run(nagi, ["dev", "setup", join(s.home, "a")], { ...from, PATH: [fakeSession, fakeBin, bin].join(":") })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /needs git: sudo pacman -S --needed git/)
  assert.equal(s.ok(nagi, ["about", "commit"], { PATH: [fakeSession, fakeBin, bin].join(":") }).trim(), commit.slice(0, 7))
  // nothing listens on port 1 of this machine
  r = s.run(nagi, ["dev", "setup", join(s.home, "a")], { NAGI_DEV_REPOSITORY: "https://127.0.0.1:1/nagi", answers: ["yes"] })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /the clone failed .*Your Nagi is as it was/)
  assert.ok(!existsSync(join(s.home, "a")))
  for (const args of [["dev"], ["dev", "x"], ["dev", "setup", ""], ["dev", "setup", "--x"], ["dev", "setup", "a", "b"]])
    assert.match(s.run(nagi, args).stderr, /usage: nagi dev setup \[folder\]/)
})
