// nagi update with Nagi itself, as boot.sh installs it: the release package of this checkout, and "new versions" of
// it from a server of this machine that stands in for GitHub. The system is the fake one; nothing comes from the network.
import "../env-guard.mjs"
import { after, before, suite, test } from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { availableParallelism, tmpdir } from "node:os"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import { buildPackage } from "../release/build.mjs"
import { exe, tree, world } from "../install-world.mjs"

// the number of the one in use, older than every release here whatever this checkout's VERSION says
const version = "0.9.0"
const NEW = "f".repeat(40), ANSWERS = {}
let top, server, at, old, installed
const cleanup = []
const edit = (file, f) => writeFileSync(file, f(readFileSync(file, "utf8")))

// a version: the package with these changes → its .tar.gz
function pack(name, sha, change = () => {}) {
  const dir = join(top, name)
  mkdirSync(dir)
  assert.equal(spawnSync("tar", ["-xzf", join(top, "out", `nagi-${version}.tar.gz`), "-C", dir, "--strip-components=1"]).status, 0)
  writeFileSync(join(dir, "COMMIT"), sha + "\n")
  change(dir)
  assert.equal(spawnSync("tar", ["-czf", dir + ".tar.gz", "-C", top, name]).status, 0)
  return readFileSync(dir + ".tar.gz")
}
const packs = {}

// a GitHub with a history: main's commits in order, its tags, and its releases as GitHub counts the latest
// (drafts and pre-releases don't)
function github(g, kind, what, r) {
  const say = (status, body) => { r.writeHead(status); r.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body)) }
  const find = ref => ref === "main" ? g.main.at(-1) : g.tags[ref] || ref
  if (kind === "site") return say(200, packs[what.replace(/^archive\/|\.tar\.gz$/g, "")])
  if (what === "releases/latest") {
    const latest = g.releases.filter(x => !x.draft && !x.prerelease).at(-1)
    return latest ? say(200, { tag_name: latest.tag }) : say(404, {})
  }
  if (what.startsWith("commits/")) return say(200, find(what.slice(8)))
  const [from, to] = what.slice("compare/".length).split("...").map(c => g.main.indexOf(c))
  if (from < 0 || to < 0) return say(404, {})
  say(200, { status: to > from ? "ahead" : to < from ? "behind" : "identical", ahead_by: Math.max(0, to - from) })
}

before(async () => {
  top = mkdtempSync(join(tmpdir(), "nagi-update-nagi-"))
  old = buildPackage(top, version).commit
  packs.plain = pack("plain", NEW)
  packs.rich = pack("rich", NEW, d => {
    edit(join(d, "VERSION"), () => "9.0\n")
    edit(join(d, "packages.txt"), s => s + "nagi-new-tool   # a new thing\n")
    edit(join(d, "packages-aur.txt"), s => s + "nagi-new-aur   # another\n")
    edit(join(d, "default/systemd/nagi-clipboard.service"), s => s + "# changed\n")
    writeFileSync(join(d, "default/systemd/nagi-new.service"), "[Service]\n")
  })
  packs.unit = pack("unit", NEW, d => {
    edit(join(d, "default/systemd/nagi-shell.service"), s => s + "# changed\n")
    writeFileSync(join(d, "BROKEN"), "")
  })
  packs.fails = pack("fails", NEW, d => edit(join(d, "install.sh"), s => s.replace("s_files() {\n", "s_files() {\n  false\n")))
  for (const [c, number] of [["1", "1.0.0"], ["2", "1.0.0"], ["3", "1.0.1"]]) packs[c.repeat(40)] = pack("c" + c, c.repeat(40), d => edit(join(d, "VERSION"), () => number + "\n"))
  packs.half = packs.plain.subarray(0, packs.plain.length >> 1)
  packs.wrong = pack("wrong", "e".repeat(40))
  packs.older = pack("older", NEW, d => edit(join(d, "bin/nagi-update"), s => s.replace("# HANDOFF 1\n", "")))
  packs.syntax = pack("syntax", NEW, d => edit(join(d, "bin/nagi-update"), s => s + "\nif then\n"))

  // /<test>/api/…, /<test>/site/archive/<ref>.tar.gz, as ANSWERS says
  server = createServer((q, r) => {
    const [, name, kind, ...rest] = q.url.split("/"), a = ANSWERS[name], what = rest.join("/")
    a.asked.push(q.url)
    if (a.git) return github(a.git, kind, what, r)
    if (kind === "site") {
      const body = packs[a.pack || "plain"]
      if (a.cut) { r.writeHead(200, { "content-length": body.length }); r.write(body.subarray(0, 100000)); return setTimeout(() => r.destroy(), 50) }
      r.writeHead(200, { "content-length": body.length })
      return r.end(body)
    }
    if (a.status) { r.writeHead(a.status); return r.end("{}") }
    if (what === "releases/latest") { r.writeHead(a.tag ? 200 : 404); return r.end(JSON.stringify(a.tag ? { tag_name: a.tag } : { message: "Not Found" })) }
    if (what === "commits/" + (a.tag || "main")) { r.writeHead(200); return r.end(a.sha || NEW) }
    if (what.startsWith("compare/")) { r.writeHead(200); return r.end(JSON.stringify({ status: a.compare || "ahead", ahead_by: 12, commits: [] })) }
    r.writeHead(404)
    r.end("{}")
  })
  await new Promise(done => server.listen(0, "127.0.0.1", done))
  at = "http://127.0.0.1:" + server.address().port

  // one whole installation, by this version's own install.sh; each test has a copy
  installed = world({ after: f => cleanup.push(f) })
  exe(join(installed.sys, "usr/bin/tuigreet"), "exit 1")
  const app = join(installed.home, ".local/share/nagi/app")
  mkdirSync(app, { recursive: true })
  spawnSync("tar", ["-xzf", join(top, "out", `nagi-${version}.tar.gz`), "-C", app, "--strip-components=1"])
  const r = installed.run(join(app, "install.sh"), ["--yes", "--no-snapshot"])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /After you log in, it asks for your apps and your shell/)
  for (const args of [["enable", "--now", "NetworkManager.service"], ["enable", "--now", "limine-snapper-sync.service"], ["--user", "start", "nagi-shell.service"]])
    assert.equal(installed.run("systemctl", args).status, 0)
})
after(() => { server.closeAllConnections(); server.close(); cleanup.forEach(f => f()); rmSync(top, { recursive: true, force: true }) })

let n = 0
function setup(t, answers = {}, { updates = { repo: [], aur: [] }, limine = true } = {}) {
  const w = world(t), { home, sys, config } = w, fake = w.env.NAGI_FAKE_SYSTEM, state = join(home, ".local/state/nagi")
  for (const [from, to] of [[installed.home, home], [installed.sys, sys], [installed.env.NAGI_FAKE_SYSTEM, fake]]) {
    rmSync(to, { recursive: true, force: true })
    cpSync(from, to, { recursive: true, verbatimSymlinks: true })
  }
  const base = join(home, ".local/share/nagi"), app = join(base, "app")
  edit(join(config, "hypr/hyprland.lua"), s => s.replaceAll(installed.home, home))
  rmSync(join(home, ".local/bin/nagi"))
  symlinkSync(join(app, "bin/nagi"), join(home, ".local/bin/nagi"))
  if (!limine) { rmSync(join(sys, "usr/lib/systemd/system/limine-snapper-sync.service")); rmSync(join(sys, "etc/snapper"), { recursive: true }) }
  // the person's own things, beside app and in the config
  for (const [f, text] of [["wallpapers/mine.png", "png"], [join("extras", "mine", "state.json"), "{}"]]) { mkdirSync(join(base, f, ".."), { recursive: true }); writeFileSync(join(base, f), text) }
  writeFileSync(join(config, "nagi/settings.json"), '{"clock":{"format":"24h"}}\n')
  writeFileSync(join(config, "hypr/user.lua"), "-- mine\n")
  rmSync(join(config, "gtk-3.0"), { recursive: true })   // theirs to remove
  const s = JSON.parse(readFileSync(join(fake, "state.json"), "utf8"))
  Object.assign(s, { updates: structuredClone(updates), versions: { hyprland: "0.57.2-1", quickshell: "0.3.2-1" }, brokenShell: join(app, "BROKEN") })
  // turned off by the person
  s.systemd.system.enabled = s.systemd.system.enabled.filter(u => u !== "bluetooth.service")
  s.systemd.user.enabled = s.systemd.user.enabled.filter(u => u !== "nagi-clipboard.service")
  writeFileSync(join(fake, "state.json"), JSON.stringify(s))
  rmSync(join(fake, "calls.log"), { force: true })
  const name = "t" + ++n
  ANSWERS[name] = { asked: [], ...answers }
  exe(join(w.dir, "curl/curl"), `for a in "$@"; do [[ $a != http://127.0.0.1:* ]] || exec /usr/bin/curl --noproxy '*' "$@"; done; exec ${join(w.fakes, "curl")} "$@"`)
  const env = { PATH: [join(w.dir, "curl"), join(home, ".local/bin"), w.env.PATH].join(":"), WAYLAND_DISPLAY: "wayland-nagi-test", NAGI_UPDATE_SETTLE: "0", NAGI_SHELL_STOP_TIMEOUT: "1",
    NAGI_GITHUB: `${at}/${name}/site`, NAGI_GITHUB_API: `${at}/${name}/api` }
  const mine = () => [tree(join(base, "wallpapers")), tree(join(base, "extras")), readFileSync(join(config, "nagi/settings.json"), "utf8"), readFileSync(join(config, "hypr/user.lua"), "utf8"), existsSync(join(config, "gtk-3.0")),
    ...["bluetooth.service"].map(u => w.state().systemd.system.enabled.includes(u)), ...["nagi-clipboard.service"].map(u => w.state().systemd.user.enabled.includes(u))]
  const before = mine()
  return { ...w, base, app, stateDir: state, sha: (d = app) => readFileSync(join(d, "COMMIT"), "utf8").trim(), answers: ANSWERS[name],
    update: async (args = [], input = "", extra = {}) => {
      const r = await w.start(join(app, "bin/nagi"), ["update", ...args], { ...env, ...extra }, input)
      return { ...r, all: r.stdout + r.stderr }
    },
    whole: () => { assert.deepEqual(mine(), before); assert.ok(!readdirSync(base).some(f => /^app\.(new|swap)/.test(f)), readdirSync(base).join()) },
    record: () => JSON.parse(readFileSync(join(state, "last-nagi-update.json"), "utf8")) }
}
const upgrade = c => / -Syu|pacman -S /.test(c)
const REPO = { repo: ["hyprland 0.57.2-1 -> 0.58.0-1"], aur: [] }

suite("update of Nagi", { concurrency: Math.max(4, Math.min(8, availableParallelism() >> 1)) }, () => {
test("only Nagi: listed, downloaded, swapped, the shell on the new one; back, and forward again", async t => {
  const s = setup(t)
  const no = await s.update([], "n\n")
  assert.equal(no.status, 0, no.all)
  assert.match(no.stdout, new RegExp(`Nagi \\(1\\):\\n {2}\\* nagi {2}${old.slice(0, 7)} → fffffff \\(12 commits\\)\\n {6}http://.*/compare/${old.slice(0, 7)}\\.\\.\\.fffffff\\n[\\s\\S]*Nothing was changed`))
  assert.equal(s.sha(), old)
  // the list, the restart
  const r = await s.update([], "y\ny\n")
  assert.equal(r.status, 0, r.all)
  assert.deepEqual([s.sha(), s.sha(s.app + ".previous")], [NEW, old])
  const c = s.calls()
  assert.ok(!c.some(upgrade), "no package was touched")
  assert.ok(c.some(x => x.startsWith("snapper -c root create")) && c.includes("hyprctl reload") && c.includes("systemctl --user restart nagi-shell.service"))
  assert.match(r.stdout, /ok +Your files[\s\S]*Restart the shell now[\s\S]*nagi doctor: 0 fail[\s\S]*back: nagi update nagi --undo/)
  assert.ok(!existsSync(join(s.stateDir, "last-update.json")), "the system was not updated")
  assert.ok(!existsSync(join(s.stateDir, "nagi-update")))
  const { from, to, result, configCopy } = s.record()
  assert.deepEqual([from, to, result], [old, NEW, "ok"])
  s.whole()
  assert.match((await s.update()).stdout, /Nagi: up to date[\s\S]*Nothing to update/)

  for (const [now, before] of [[old, NEW], [NEW, old]]) {
    s.forget()
    const u = await s.update(["nagi", "--undo"], "y\n")
    assert.equal(u.status, 0, u.all)
    assert.deepEqual([s.sha(), s.sha(s.app + ".previous")], [now, before])
    assert.ok(u.stdout.includes(configCopy.replace(s.home, "~")), u.stdout)
    assert.ok(s.calls().includes("systemctl --user restart nagi-shell.service"))
    s.whole()
  }
  assert.match((await s.update(["nagi", "--undo"], "n\n")).stdout, /Nothing was changed/)
  assert.equal(s.sha(), NEW)
})

test("the system too, and a version with new packages, a new service and changed files", async t => {
  const s = setup(t, { pack: "rich", tag: "v9.0" }, { updates: REPO })
  const r = await s.update([], "y\ny\n")
  assert.equal(r.status, 0, r.all)
  assert.match(r.stdout, new RegExp(`nagi {2}${version.replaceAll(".", "\\.")} → 9\\.0 \\(12 commits\\)\\n {6}http.*/releases/tag/v9\\.0\\n[\\s\\S]*repositories \\(1\\)`))
  assert.match(r.stdout, /It needs, and this update installs: nagi-new-tool/)
  const c = s.calls()
  const at = f => c.findIndex(f)
  assert.ok(c.includes("yay -Syu --noconfirm --answerclean None --answerdiff None --answeredit None --needed -- nagi-new-tool"), c.filter(upgrade).join("\n"))
  assert.ok(at(x => x.startsWith("snapper")) < at(x => x.startsWith("yay -Syu")) && at(x => x.startsWith("yay -Syu")) < at(x => x.startsWith("systemctl --user restart")))
  assert.deepEqual(c.filter(x => x.startsWith("yay -S ")).map(x => x.split(" ").at(-1)), ["aur/nagi-new-aur"], "only the new one of the AUR")
  assert.match(readFileSync(join(s.config, "systemd/user/nagi-clipboard.service"), "utf8"), /# changed/)
  assert.equal(readdirSync(join(s.config, "systemd/user")).filter(f => f.startsWith("nagi-clipboard.service.bak-")).length, 1)
  assert.equal(s.sha(), NEW)
  const j = JSON.parse(readFileSync(join(s.stateDir, "last-update.json"), "utf8"))
  assert.deepEqual([j.packages.hyprland, j.smoke.result, j.snapshot > 0], [{ before: "0.57.2-1", after: "0.58.0-1" }, "ok", true])
  s.whole()
})

test("nagi update nagi: alone; new packages without -y, and nothing swapped when they fail", async t => {
  const s = setup(t, { pack: "rich" }, { updates: REPO })
  s.set({ root: true, pkgdb: { sync: [], aur: [], installed: {} } })
  const bad = await s.update(["nagi"], "y\n")
  assert.equal(bad.status, 1)
  assert.match(bad.all, /They may need newer package lists: nagi update/)
  assert.equal(s.sha(), old)
  s.whole()
  s.set({ pkgdb: { sync: [{ repo: "extra", name: "nagi-new-tool", version: "1-1", size: 1, deps: [] }], aur: [], installed: {} } })
  s.forget()
  // the shell: later
  const r = await s.update(["nagi"], "y\nn\n")
  assert.equal(r.status, 0, r.all)
  assert.doesNotMatch(r.stdout, /repositories/)
  assert.match(r.stdout, /starts with your next login[\s\S]*If it doesn't: nagi update nagi --undo/)
  assert.ok(!s.calls().some(c => c.includes("-Syu") || c.includes("--user restart")))
  assert.equal(s.sha(), NEW)
})

for (const [what, a] of [["the same commit", () => ({ sha: old })], ["the one in use is ahead of the release", () => ({ tag: "v0.0.1", compare: "behind" })]])
  test("nothing new: " + what, async t => {
    const s = setup(t, a())
    const r = await s.update([], "")
    assert.equal(r.status, 0, r.all)
    assert.match(r.stdout, /Nagi: up to date[\s\S]*Nothing to update/)
    assert.ok(!s.calls().some(c => c.startsWith("sudo")))
  })

test("from main to 1.0.0, to 1.0.1, and back; who is on main ahead of a release waits for the next one", async t => {
  const [c1, c2, c3] = ["1", "2", "3"].map(c => c.repeat(40))
  const git = { main: [old, c1], tags: { "v1.0.0": c1, "v1.0.1": c3, "v2.0.0": c3 }, releases: [{ tag: "v2.0.0", draft: true }, { tag: "v1.0.0-rc.1", prerelease: true }] }
  const s = setup(t, { git })
  const upTo = async (sha, change) => {
    const r = await s.update(["nagi"], "y\ny\n")
    assert.equal(r.status, 0, r.all)
    assert.ok(r.stdout.includes(`* nagi  ${change}\n`), r.stdout)
    assert.match(r.stdout, /nagi doctor: 0 fail/)
    assert.equal(s.sha(), sha)
    s.whole()
  }
  const nothing = async () => {
    const r = await s.update(["nagi"], "y\ny\n")
    assert.equal(r.status, 0, r.all)
    assert.match(r.stdout, /up to date/)
  }
  const warnings = async () => JSON.parse((await s.start(join(s.app, "bin/nagi"), ["doctor", "--json"])).stdout).checks.filter(c => c.status !== "ok").map(c => c.id)
  const before = await warnings()
  // v1.0.0 and v2.0.0 are tags with no release that counts: main, as before the first one
  git.main = [old]
  await nothing()
  git.main = [old, c1]
  git.releases.push({ tag: "v1.0.0" })
  await upTo(c1, `${version} → 1.0.0 (1 commit)`)
  assert.equal((await s.start(join(s.app, "bin/nagi"), ["about", "version"])).stdout.trim(), "1.0.0")
  assert.deepEqual(await warnings(), before)
  git.main.push(c2, c3)
  await nothing()
  git.releases.push({ tag: "v1.0.1" })
  await upTo(c3, "1.0.0 → 1.0.1 (2 commits)")
  const u = await s.update(["nagi", "--undo"], "y\n")
  assert.match(u.stdout, /1\.0\.1 \(3333333\) → 1\.0\.0 \(1111111\)/)
  assert.equal(s.sha(), c1)

  // on main, ahead of 1.0.0
  git.releases.pop()
  writeFileSync(join(s.app, "COMMIT"), c2 + "\n")
  await nothing()
  assert.equal(s.sha(), c2)
  git.releases.push({ tag: "v1.0.1" })
  await upTo(c3, "1.0.0 → 1.0.1 (1 commit)")
})

for (const [a, extra, why] of [[{ status: 404 }, {}, /its repository can't be read/], [{ status: 403 }, {}, /limit of requests/], [{}, { NAGI_GITHUB_API: "http://127.0.0.1:1" }, /GitHub didn't answer/]])
  test("GitHub doesn't say, and the system is updated: " + why.source, async t => {
    const s = setup(t, a, { updates: REPO })
    const r = await s.update([], "y\n", extra)
    assert.equal(r.status, 0, r.all)
    assert.match(r.stdout, why)
    assert.ok(s.calls().some(c => c.startsWith("yay -Syu")))
    assert.equal(s.sha(), old)
    assert.ok(!existsSync(s.app + ".previous"))
    const alone = await s.update(["nagi"], "y\n", extra)
    assert.equal(alone.status, 1)
    assert.match(alone.stderr, why)
  })

for (const a of [{ cut: true }, { pack: "half" }, { pack: "wrong" }, { pack: "older" }, { pack: "syntax" }])
  test("a download that isn't good, " + (a.pack || "cut") + ": Nagi stays, the system goes on", async t => {
    const s = setup(t, a, { updates: REPO })
    const r = await s.update([], "y\n")
    assert.equal(r.status, 0, JSON.stringify(a) + r.all)
    assert.match(r.all, /Nagi stays as it is\. Going on with the system/)
    assert.ok(s.calls().some(c => c.startsWith("yay -Syu")))
    assert.deepEqual([s.sha(), existsSync(s.app + ".previous")], [old, false])
    s.whole()
    const alone = await s.update(["nagi"], "y\n")
    assert.equal(alone.status, 1)
    assert.ok(!existsSync(s.app + ".previous"))
    s.whole()
  })

test("the system fails: Nagi is not swapped", async t => {
  const s = setup(t, {}, { updates: REPO })
  s.set({ syuFails: true })
  const r = await s.update([], "y\n")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /stopped at: yay -Syu[\s\S]*Snapshot before the update/)
  assert.deepEqual([s.sha(), existsSync(s.app + ".previous")], [old, false])
  s.whole()
})

test("the new shell doesn't start: the version before comes back by itself, its unit too", async t => {
  const s = setup(t, { pack: "unit" })
  const unit = join(s.config, "systemd/user/nagi-shell.service"), was = readFileSync(unit, "utf8")
  // the list, the unit, the restart
  const r = await s.update([], "y\ny\ny\n")
  assert.equal(r.status, 1, r.all)
  assert.match(r.stdout, /The new shell doesn't start[^\n]*Going back to the version before\.[\s\S]*The shell runs again\.[\s\S]*Nagi is the version before/)
  assert.doesNotMatch(r.all, /Nagi itself is the new version/)
  assert.deepEqual([s.sha(), s.sha(s.app + ".previous")], [old, NEW])
  assert.equal(readFileSync(unit, "utf8"), was)
  assert.ok(s.state().systemd.user.active.includes("nagi-shell.service"))
  assert.equal(s.record().result, "reverted")
  s.whole()
  // by hand to the broken one: it changes back too
  const u = await s.update(["nagi", "--undo"], "y\n")
  assert.equal(u.status, 1)
  assert.match(u.stdout, /does not start with[\s\S]*Changing back/)
  assert.equal(s.sha(), old)
})

test("the new version can't be put in place: back; an update cut after the swap: finished the next time", async t => {
  const s = setup(t, { pack: "fails" })
  const r = await s.update([], "y\n")
  assert.equal(r.status, 1, r.all)
  assert.match(r.stdout, /x +Your files +failed[\s\S]*could not be put in place\. Going back/)
  assert.equal(s.sha(), old)

  const cut = setup(t)
  cpSync(cut.app, cut.app + ".previous", { recursive: true })
  writeFileSync(join(cut.app, "COMMIT"), NEW + "\n")
  mkdirSync(join(cut.stateDir, "updates/2026-01-01-1000"), { recursive: true })
  writeFileSync(join(cut.stateDir, "nagi-update"), `from ${old}\nto ${NEW}\nchange a → b\nsnapshot 7\ncopy ${join(cut.stateDir, "updates/2026-01-01-1000")}\nsystem 0\nbefore hyprland 0.57.2-1\n`)
  const f = await cut.update([], "y\n")
  assert.equal(f.status, 0, f.all)
  assert.match(f.stdout, /was cut before its end[\s\S]*Restart the shell now[\s\S]*snapshot #7/)
  assert.equal(cut.record().result, "ok")
  assert.ok(!existsSync(join(cut.stateDir, "nagi-update")))
})

test("no version before; a clone; a machine without snapshots, and one with broken ones", async t => {
  const s = setup(t, {}, { updates: REPO, limine: false })
  const none = await s.update(["nagi", "--undo"], "y\n")
  assert.equal(none.status, 1)
  assert.match(none.stderr, /there is no version before this one/)
  // ext4 or no Limine: said, and it goes on; no yay nor paru, NetworkManager not in charge of the network: too
  s.set({ connectivity: "none" })
  for (const h of ["yay", "paru"]) rmSync(join(s.fakes, h))
  const r = await s.update([], "y\ny\n")
  assert.equal(r.status, 0, r.all)
  assert.match(r.stdout, /AUR: not checked[\s\S]*No snapshots here \(they need Btrfs and Limine\)[\s\S]*none: not possible here/)
  assert.ok(!s.calls().some(c => /^(sudo )?snapper/.test(c)))
  assert.ok(s.calls().includes("sudo pacman -Syu --noconfirm"))
  assert.equal(s.sha(), NEW)
  assert.equal(JSON.parse(readFileSync(join(s.stateDir, "last-update.json"), "utf8")).snapshot, null)

  const broken = setup(t, {}, { updates: REPO })
  rmSync(join(broken.sys, "etc/snapper"), { recursive: true })
  const b = await broken.update([], "y\n")
  assert.equal(b.status, 1)
  assert.match(b.all, /create-config[\s\S]*snapshots are not whole/)

  const clone = setup(t, {}, { updates: REPO })
  mkdirSync(join(clone.app, ".git"))
  for (const args of [["nagi"], ["nagi", "--undo"]]) {
    const c = await clone.update(args)
    assert.equal(c.status, 0, c.all)
    assert.match(c.stdout, /runs from a clone, ~\/.*: git pull there updates it/)
  }
  const c = await clone.update([], "y\n")
  assert.match(c.stdout, /runs from a clone[\s\S]*repositories \(1\)/)
  assert.deepEqual(clone.answers.asked, [])
})
})
