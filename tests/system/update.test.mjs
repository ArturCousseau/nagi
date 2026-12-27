// nagi snapshot, nagi-update and nagi shell restart in a temporary HOME, with every system
// and session tool faked (tests/fake-bin, tests/fake-session): no snapshot, update or
// restart is real. The only processes signalled are sleepers these tests start.
import "../env-guard.mjs"
import { assertFakes, assertSessionFakes, fakeBin, fakeSession } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const nagi = join(repo, "bin/nagi")
const update = join(repo, "bin/nagi-update")

const UPDATES = {
  repo: ["hyprland 0.57.2-1 -> 0.58.0-1", "ripgrep 15.0.0-1 -> 15.1.0-1"],
  aur: ["vicinae-bin 0.20.0-1 -> 0.21.0-1"],
}
const VERSIONS = { hyprland: "0.57.2-1", quickshell: "0.3.2-1", "qt6-base": "6.10.0-1", ripgrep: "15.0.0-1", "vicinae-bin": "0.20.0-1" }

function setup(t, { updates = UPDATES } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-update-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const home = join(dir, "home"), sys = join(dir, "sysroot"), fake = join(dir, "fake")
  for (const d of [home, sys, join(dir, "run"), fake]) mkdirSync(d, { recursive: true })
  const config = join(home, ".config"), state = join(home, ".local/state/nagi")
  const env = { PATH: [fakeSession, fakeBin, join(home, ".local/bin"), process.env.PATH].join(":"),
    HOME: home, XDG_CONFIG_HOME: config, XDG_STATE_HOME: join(home, ".local/state"), XDG_DATA_HOME: join(home, ".local/share"),
    XDG_RUNTIME_DIR: join(dir, "run"), NAGI_FAKE_SYSTEM: fake, NAGI_SYSROOT: sys, LANG: "C.UTF-8",
    WAYLAND_DISPLAY: "wayland-nagi-test", NAGI_UPDATE_SETTLE: "0", NAGI_SHELL_STOP_TIMEOUT: "1" }
  assertFakes(env)
  assertSessionFakes(env)
  const run = (cmd, args, input, extra) => spawnSync(cmd, args, { encoding: "utf8", input: input || "", env: { ...env, ...extra } })

  // a whole installation, so nagi doctor has nothing to fail on
  const installed = run(join(repo, "install.sh"), [])
  assert.equal(installed.status, 0, installed.stderr)
  mkdirSync(join(sys, "etc/snapper/configs"), { recursive: true })
  writeFileSync(join(sys, "etc/snapper/configs/root"), "")
  assert.equal(run("systemctl", ["enable", "--now", "limine-snapper-sync.service"]).status, 0)
  assert.equal(run("systemctl", ["--user", "start", "nagi-shell.service"]).status, 0)

  const read = () => JSON.parse(readFileSync(join(fake, "state.json"), "utf8"))
  const edit = f => { const s = read(); f(s); writeFileSync(join(fake, "state.json"), JSON.stringify(s)) }
  edit(s => { s.updates = structuredClone(updates); s.versions = { ...VERSIONS } })
  rmSync(join(fake, "calls.log"), { force: true })

  const dotfiles = join(home, "dotfiles")
  mkdirSync(dotfiles)
  writeFileSync(join(dotfiles, "linked.lua"), "-- in the repo\n")
  for (const args of [["init", "-q"], ["add", "."], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "t"]])
    assert.equal(run("git", ["-C", dotfiles, ...args]).status, 0)
  writeFileSync(join(config, "nagi/settings.json"), "{\"a\":1}\n")
  writeFileSync(join(config, "hypr/own.lua"), "-- a real file\n")
  symlinkSync(join(dotfiles, "linked.lua"), join(config, "hypr/linked.lua"))

  const calls = () => existsSync(join(fake, "calls.log"))
    ? readFileSync(join(fake, "calls.log"), "utf8").trim().split("\n").map(l => JSON.parse(l)).map(c => [c.tool, ...c.args].join(" ")) : []
  const copies = () => existsSync(join(state, "updates")) ? readdirSync(join(state, "updates")).sort() : []
  const record = () => JSON.parse(readFileSync(join(state, "last-update.json"), "utf8"))
  return { dir, home, sys, config, state, fake, env, run, read, edit, calls, copies, record }
}

const created = c => c.startsWith("snapper -c root create")
const upgraded = c => c.startsWith("yay -Syu")

test("happy path: checks, list, copy, snapshot, yay, smoke test, record", t => {
  const s = setup(t)
  writeFileSync(join(s.config, "nagi/launcher.json"), JSON.stringify({ shortcuts: { "emoji/emoji": "SUPER + E" }, aliases: { "apps/apps": "a" } }))
  const r = s.run(nagi, ["update"], "y\n")
  assert.equal(r.status, 0, r.stdout + r.stderr)
  // ~/dotfiles is there, but nobody named it
  assert.doesNotMatch(r.stdout + r.stderr, /dotfiles/)
  assert.match(r.stdout, /\* hyprland {2}0\.57\.2-1 → 0\.58\.0-1\n\s+https:\/\/github\.com\/hyprwm\/Hyprland\/releases\/tag\/v0\.58\.0/)
  assert.match(r.stdout, /\n {4}ripgrep/)
  assert.match(r.stdout, /\* vicinae-bin/)
  assert.match(r.stdout, /snapshot #2/)
  assert.match(r.stdout, /reboot when you can/)
  assert.doesNotMatch(r.stdout, /Restart the shell now/)
  const c = s.calls()
  assert.ok(c.includes("sudo snapper -c root create --type single --print-number --description nagi: pre-update --userdata nagi=1"))
  assert.ok(c.findIndex(created) < c.findIndex(upgraded), "snapshot before the update")
  assert.ok(!c.some(x => x.startsWith("systemctl --user restart")))
  const [copy] = s.copies()
  assert.match(copy, /^\d{4}-\d{2}-\d{2}-\d{4}$/)
  const at = join(s.state, "updates", copy)
  assert.equal(readFileSync(join(at, "nagi-config/settings.json"), "utf8"), "{\"a\":1}\n")
  assert.ok(existsSync(join(at, "hypr/own.lua")))
  assert.ok(!existsSync(join(at, "hypr/linked.lua")), "links are left to the repos")
  const heads = readFileSync(join(at, "heads.txt"), "utf8")
  assert.match(heads, /^nagi [0-9a-f]{40} (clean|dirty) /m)
  assert.doesNotMatch(heads, /dotfiles/)
  const j = s.record()
  assert.equal(j.snapshot, 2)
  assert.deepEqual(j.packages.hyprland, { before: "0.57.2-1", after: "0.58.0-1" })
  assert.deepEqual(j.packages["vicinae-bin"], { before: "0.20.0-1", after: "0.21.0-1" })
  assert.ok(!("ripgrep" in j.packages))
  assert.deepEqual(j.smoke, { result: "ok", doctor: "ok", hyprctl: "ok", shell: "ok" })
  assert.equal(j.rebootRecommended, true)
  assert.equal(j.configCopy, at)
  assert.ok(Math.abs(Date.now() - Date.parse(j.date)) < 60000)
  // the older launcher.json's shortcuts are moved on the way (49b)
  assert.deepEqual(JSON.parse(readFileSync(join(s.config, "nagi/keys.json"), "utf8")), { "emoji/emoji": { keys: "SUPER + E" } })
  assert.deepEqual(JSON.parse(readFileSync(join(s.config, "nagi/launcher.json"), "utf8")), { aliases: { "apps/apps": "a" } })
})

test("the user's dotfiles repo, when they name one (update.dotfiles)", t => {
  const s = setup(t)
  const name = dir => s.run(nagi, ["settings", "set", "settings.update.dotfiles", dir]).status
  assert.equal(name("dotfiles"), 1, "a full path or ~/")
  assert.equal(name("~/dotfiles"), 0)
  writeFileSync(join(s.home, "dotfiles/new"), "")
  const r = s.run(update, [], "y\n")
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(readFileSync(join(s.record().configCopy, "heads.txt"), "utf8"), new RegExp("^dotfiles [0-9a-f]{40} dirty " + s.home + "/dotfiles$", "m"))
  assert.match(r.stderr, /warn: dotfiles has uncommitted changes/)
  // a folder that isn't there: said, and the update goes on
  s.edit(x => { x.updates = structuredClone(UPDATES) })
  assert.equal(name(join(s.home, "nowhere")), 0)
  const dry = extra => s.run(update, [], "y\n", { NAGI_DRY_RUN: "1", ...extra })
  const gone = dry()
  assert.equal(gone.status, 0, gone.stderr)
  assert.match(gone.stderr, /warn: dotfiles: no folder .*\/nowhere/)
  assert.match(gone.stdout, /would run: yay -Syu/)
  // the variable wins
  assert.match(dry({ NAGI_DOTFILES: join(s.home, "dotfiles") }).stderr, /warn: dotfiles has uncommitted changes/)
})

test("a no at the list changes nothing", t => {
  const s = setup(t)
  for (const input of ["n\n", ""]) {
    const r = s.run(update, [], input)
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /Nothing was changed/)
  }
  assert.ok(!s.calls().some(c => created(c) || upgraded(c)))
  assert.deepEqual(s.copies(), [])
})

test("nothing to update: no question, no snapshot", t => {
  const s = setup(t, { updates: { repo: [], aur: [] } })
  writeFileSync(join(s.config, "nagi/launcher.json"), JSON.stringify({ shortcuts: { "emoji/emoji": "SUPER + E" }, aliases: { "apps/apps": "a" } }))
  const r = s.run(update, [])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /Nothing to update/)
  assert.ok(!s.calls().some(c => created(c) || upgraded(c)))
  // the older launcher.json's shortcuts are moved on the way (49b)
  assert.deepEqual(JSON.parse(readFileSync(join(s.config, "nagi/keys.json"), "utf8")), { "emoji/emoji": { keys: "SUPER + E" } })
  assert.deepEqual(JSON.parse(readFileSync(join(s.config, "nagi/launcher.json"), "utf8")), { aliases: { "apps/apps": "a" } })
})

test("the update asks nothing: yay takes its defaults", t => {
  const s = setup(t)
  const r = s.run(nagi, ["update", "system"], "y\n")
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /^凪 {2}Update › System\n/)
  assert.deepEqual(s.calls().filter(upgraded), ["yay -Syu --noconfirm --answerclean None --answerdiff None --answeredit None"])
})

test("a package conflict: said, and once more with the questions; no network: once, and it ends", t => {
  const s = setup(t)
  s.edit(x => { x.syuConflict = true })
  const r = s.run(update, [], "y\n")
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /A package conflict stopped the update/)
  assert.deepEqual(s.calls().filter(upgraded), ["yay -Syu --noconfirm --answerclean None --answerdiff None --answeredit None", "yay -Syu"])
  s.edit(x => { x.updates = structuredClone(UPDATES); x.syuConflict = false; x.syuFails = true })
  const net = s.run(update, [], "y\n")
  assert.equal(net.status, 1)
  assert.doesNotMatch(net.stdout, /conflict/)
  assert.equal(s.calls().filter(upgraded).length, 3)
})

test("yay fails after the snapshot: the way back, with its number and the copy", t => {
  const s = setup(t)
  s.edit(x => { x.syuFails = true })
  const r = s.run(update, [], "y\n")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /stopped at: yay -Syu/)
  assert.match(r.stderr, /Snapshot before the update: #2/)
  assert.match(r.stderr, /Limine.*boot #2/)
  assert.match(r.stderr, /limine-snapper-restore/)
  assert.ok(r.stderr.includes(join(s.state, "updates", s.copies()[0])))
  assert.match(r.stderr, /cachyos-rate-mirrors/)
  assert.ok(!existsSync(join(s.state, "last-update.json")))
})

test("a failing smoke test is recorded and says the way back", t => {
  const s = setup(t)
  s.edit(x => { x.hyprDown = true })
  const r = s.run(update, [], "y\n")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /smoke test/)
  assert.match(r.stderr, /#2/)
  assert.deepEqual(s.record().smoke, { result: "fail", doctor: "ok", hyprctl: "fail", shell: "ok" })
})

test("checks that block: doctor, snapshots, network, checkupdates", t => {
  const s = setup(t)
  const blocked = (change, re, undo) => {
    s.edit(change)
    const r = s.run(update, [], "y\n")
    assert.equal(r.status, 1, r.stdout)
    assert.match(r.stdout + r.stderr, re)
    s.edit(undo)
  }
  blocked(x => { x.df = { boot: 1e8 } }, /\/boot: 95 MiB free, under 500/, x => { delete x.df })
  blocked(x => { x.df = { root: 5e9 } }, /fix what nagi doctor fails on/, x => { delete x.df })
  blocked(x => { x.systemd.system.active = x.systemd.system.active.filter(u => u !== "limine-snapper-sync.service") },
    /snapshots are not whole/, x => { x.systemd.system.active.push("limine-snapper-sync.service") })
  blocked(x => { x.connectivity = "none" }, /no network/, x => { delete x.connectivity })
  blocked(x => { x.checkupdatesFails = true }, /checkupdates failed/, x => { delete x.checkupdatesFails })
  blocked(x => { x.aurFails = true }, /AUR could not be checked/, x => { delete x.aurFails })
  assert.ok(!s.calls().some(c => created(c) || upgraded(c)))
})

test("no snapshot, no update", t => {
  const s = setup(t)
  s.edit(x => { x.denied = ["snapper"] })
  const r = s.run(update, [], "y\n")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /no snapshot, so no update/)
  assert.ok(!s.calls().some(upgraded))
})

test("the greeter's copy differs: the command, run only on a yes", t => {
  for (const yes of [true, false]) {
    const s = setup(t)
    const share = join(s.sys, "usr/local/share/nagi-greeter")
    mkdirSync(share, { recursive: true })
    writeFileSync(join(share, "VERSION"), "abcdef1234\nfiles 0000\n")
    const r = s.run(update, [], yes ? "y\ny\n" : "y\nn\n")
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.ok(r.stdout.includes(`sudo ${repo}/install/greeter.sh --from-update`))
    assert.equal(s.calls().includes(`sudo ${repo}/install/greeter.sh --from-update`), yes)
    assert.equal(s.record().greeter, yes ? "reinstalled" : "outdated")
  }
})

test("an older nagi-shell.service: copied and reloaded only on a yes, then the restart is offered", t => {
  for (const yes of [true, false]) {
    const s = setup(t)
    const unit = join(s.config, "systemd/user/nagi-shell.service")
    const repoUnit = readFileSync(join(repo, "default/systemd/nagi-shell.service"), "utf8")
    const old = repoUnit.split("\n").filter(l => !l.startsWith("ExecStopPost=")).join("\n")
    writeFileSync(unit, old)
    // the list, the unit, the restart (no)
    const r = s.run(update, [], yes ? "y\ny\nn\n" : "y\nn\n")
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(r.stdout, /differs from the repo's:/)
    assert.equal(readFileSync(unit, "utf8"), yes ? repoUnit : old)
    assert.equal(s.calls().includes("systemctl --user daemon-reload"), yes)
    assert.equal(/Restart the shell now/.test(r.stdout), yes)
    assert.ok(!s.calls().some(x => x.startsWith("systemctl --user restart")))
  }
})

// a stand-in for the shell: a sleeper of ours, on the test's display
function sleeper(t, env, script = "exec sleep 30") {
  const child = spawn("bash", ["-c", script], { env, stdio: "ignore", detached: true })
  t.after(() => { try { process.kill(-child.pid, "SIGKILL") } catch (e) {} })
  spawnSync("sleep", ["0.2"])
  return child.pid
}
const running = pid => { try { return !/\) Z/.test(readFileSync(`/proc/${pid}/stat`, "utf8")) } catch (e) { return false } }

test("quickshell changed: the restart is offered, and ends the old shell with TERM", t => {
  const s = setup(t, { updates: { repo: ["quickshell 0.3.2-1 -> 0.4.0-1"], aur: [] } })
  const pid = sleeper(t, s.env)
  s.edit(x => { x.shellPids = [pid]; x.mainPid = pid })
  const r = s.run(update, [], "y\ny\n")
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /Restart the shell now/)
  assert.match(r.stdout, /quickshell\.org\/changelog\/#v0\.4\.0/)
  assert.doesNotMatch(r.stdout, /reboot when you can/)
  assert.ok(!running(pid))
  assert.ok(s.calls().includes("systemctl --user restart nagi-shell.service"))
  assert.equal(s.record().shellRestarted, true)
})

test("shell restart: a shell that ignores TERM is left alone and nothing is started", t => {
  const s = setup(t)
  const pid = sleeper(t, s.env, "trap '' TERM; sleep 30")
  s.edit(x => { x.shellPids = [pid] })
  const r = s.run(nagi, ["shell", "restart"])
  assert.equal(r.status, 1)
  assert.match(r.stderr, /didn't exit 1s after TERM; not killing it/)
  assert.ok(running(pid))
  assert.ok(!s.calls().some(c => c.startsWith("systemctl --user restart")))
})

test("shell restart: a shell outside systemd is ended, then started by the unit", t => {
  const s = setup(t)
  s.edit(x => { x.systemd.user.active = [] })
  const pid = sleeper(t, s.env)
  s.edit(x => { x.shellPids = [pid] })
  const r = s.run(nagi, ["shell", "restart"])
  assert.equal(r.status, 0, r.stderr)
  assert.ok(!running(pid))
  assert.ok(s.calls().includes("systemctl --user restart nagi-shell.service"))
})

test("shell restart without the unit: as the autostart does, through uwsm", t => {
  const s = setup(t)
  rmSync(join(s.config, "systemd/user/nagi-shell.service"))
  s.edit(x => { x.uwsm = true })
  const r = s.run(nagi, ["shell", "restart"])
  // the fake uwsm starts nothing, so the command says so
  assert.equal(r.status, 1)
  assert.match(r.stderr, /the shell didn't start/)
  assert.ok(s.calls().includes(`uwsm app -- ${nagi} shell run`))
})

test("NAGI_DRY_RUN: reads and says, changes nothing", t => {
  const s = setup(t, { updates: { repo: ["hyprland 0.57.2-1 -> 0.58.0-1"], aur: [] } })
  const share = join(s.sys, "usr/local/share/nagi-greeter")
  mkdirSync(share, { recursive: true })
  writeFileSync(join(share, "VERSION"), "abcdef1234\nfiles 0000\n")
  const r = s.run(update, [], "y\ny\n", { NAGI_DRY_RUN: "1" })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /would run: sudo 'snapper' '-c' 'root' 'create'/)
  assert.match(r.stdout, /would run: yay -Syu/)
  assert.match(r.stdout, /would run: sudo .*install\/greeter\.sh/)
  assert.match(r.stdout, /dry run: nothing was changed/)
  assert.ok(!s.calls().some(c => c.startsWith("sudo ") || created(c) || upgraded(c)), s.calls().join("\n"))
  assert.deepEqual(s.copies(), [])
  assert.ok(!existsSync(join(s.state, "last-update.json")))
  const restart = s.run(nagi, ["shell", "restart"], "", { NAGI_DRY_RUN: "1" })
  assert.match(restart.stdout, /would run: kill -TERM/)
})

test("only the last 6 config copies stay; other folders are left", t => {
  const s = setup(t)
  for (const n of ["2026-01-01-1000", "2026-02-01-1000", "2026-03-01-1000", "2026-04-01-1000", "2026-05-01-1000", "2026-06-01-1000", "2026-07-01-1000", "keep-me"])
    mkdirSync(join(s.state, "updates", n), { recursive: true })
  assert.equal(s.run(update, [], "y\n").status, 0)
  const left = s.copies()
  assert.equal(left.length, 7)
  assert.ok(left.includes("keep-me"))
  assert.ok(!left.includes("2026-01-01-1000") && !left.includes("2026-02-01-1000"))
})

test("nagi snapshot: create, list only Nagi's, errors", t => {
  const s = setup(t)
  const made = s.run(nagi, ["snapshot", "before a test"])
  assert.equal(made.status, 0, made.stderr)
  assert.equal(made.stdout, "2\n")
  const second = s.run(nagi, ["snapshot", "--json", "nagi: again"])
  assert.deepEqual(JSON.parse(second.stdout), { number: 3, description: "nagi: again" })
  const list = JSON.parse(s.run(nagi, ["snapshot", "list", "--json"]).stdout)
  assert.deepEqual(list.map(x => [x.number, x.description]), [[2, "nagi: before a test"], [3, "nagi: again"]])
  assert.match(s.run(nagi, ["snapshot", "list"]).stdout, /^ {4}2 {2}2026-12-05 14:00:00 {2}nagi: before a test$/m)
  assert.equal(s.run(nagi, ["snapshot"]).status, 1)
  assert.equal(s.run(nagi, ["snapshot", "two", "words"]).status, 1)
  rmSync(join(s.sys, "etc/snapper/configs/root"))
  for (const args of [["snapshot", "x"], ["snapshot", "list"]]) {
    const r = s.run(nagi, args)
    assert.equal(r.status, 1)
    assert.match(r.stderr, /snapper has no "root" config/)
  }
})

test("doctor: free space and the age of the last update", t => {
  const s = setup(t)
  const of = id => JSON.parse(s.run(nagi, ["doctor", "--json"]).stdout).checks.find(c => c.id === id).status
  assert.equal(of("space:boot"), "ok")
  assert.equal(of("last-update"), "ok")
  s.edit(x => { x.df = { boot: 1e8, root: 1e9 } })
  assert.equal(of("space:boot"), "fail")
  assert.equal(of("space:root"), "fail")
  mkdirSync(s.state, { recursive: true })
  const ago = days => writeFileSync(join(s.state, "last-update.json"), JSON.stringify({ date: new Date(Date.now() - days * 864e5).toISOString() }, null, 2))
  ago(34)
  assert.equal(of("last-update"), "ok")
  ago(40)
  assert.equal(of("last-update"), "warn")
})

test("nothing from the AUR is said", t => {
  const s = setup(t, { updates: { repo: ["ripgrep 15.0.0-1 -> 15.1.0-1"], aur: [] } })
  const r = s.run(update, [], "n\n")
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /^AUR: none$/m)
})

test("doctor: Quickshell built against another Qt is a warn", t => {
  const s = setup(t)
  const of = () => JSON.parse(s.run(nagi, ["doctor", "--json"]).stdout).checks.find(c => c.id === "quickshell-qt")
  assert.equal(of(), undefined)
  mkdirSync(join(s.sys, "usr/bin"), { recursive: true })
  const qs = body => writeFileSync(join(s.sys, "usr/bin/quickshell"), "#!/bin/sh\n" + body + "\n", { mode: 0o755 })
  qs("exit 0")
  assert.equal(of().status, "ok")
  qs(`printf '\\033[31mCOMPATIBILITY WARNING: Quickshell was built against Qt 6.12.0 but the system has updated to Qt 6.12.1 without rebuilding the package.\\033[0m\\n'; exit 1`)
  assert.equal(of().status, "warn")
  assert.match(of().text, /Qt 6\.12\.0, the system has Qt 6\.12\.1/)
})
