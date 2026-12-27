// nagi install | remove | update aur|firmware (bin/nagi-packages) on the fake system
// (tests/fake-bin): pacman, yay, sudo, fzf, gum and fwupdmgr are never the real ones.
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync, symlinkSync } from "node:fs"
import { tmpdir, release } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const nagi = join(repo, "bin/nagi")

function setup(t, edit = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-pkg-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const home = join(dir, "home"), fake = join(dir, "fake"), sys = join(dir, "sys"), state = join(dir, "state")
  for (const d of [home, fake, join(dir, "run"), join(sys, "usr/lib/modules", release())]) mkdirSync(d, { recursive: true })
  writeFileSync(join(sys, "usr/lib/modules", release(), "pkgbase"), "linux-test\n")
  const answers = join(dir, "answers.json")
  const env = { PATH: [fakeBin, process.env.PATH].join(":"), HOME: home, XDG_CONFIG_HOME: join(home, ".config"),
    XDG_DATA_HOME: join(home, ".local/share"), XDG_RUNTIME_DIR: join(dir, "run"), NAGI_CONFIG_DIR: join(home, ".config/nagi"),
    NAGI_STATE_DIR: state, NAGI_FAKE_SYSTEM: fake, NAGI_SYSROOT: sys, NAGI_FAKE_ANSWERS: answers, LANG: "pt_BR.UTF-8" }
  assertFakes(env)
  spawnSync("pacman", ["-Qe"], { env })   // makes the state, with the packages of the fake
  const file = join(fake, "state.json")
  const read = () => JSON.parse(readFileSync(file, "utf8"))
  const change = f => { const s = read(); f(s, s.pkgdb || (s.pkgdb = {})); writeFileSync(file, JSON.stringify(s)) }
  spawnSync("sudo", ["pacman", "-S", "--noconfirm", "--", "yazi"], { env })   // the first write keeps pkgdb
  change((s, db) => { delete db.installed.yazi; edit(s, db) })
  rmSync(join(fake, "calls.log"), { force: true })
  const run = (args, given = [], extra) => {
    writeFileSync(answers, JSON.stringify(given))
    const r = spawnSync(nagi, args, { env: { ...env, ...extra }, encoding: "utf8", input: "", timeout: 60000 })
    return { ...r, all: r.stdout + r.stderr, left: JSON.parse(readFileSync(answers, "utf8")) }
  }
  const log = () => existsSync(join(fake, "calls.log")) ? readFileSync(join(fake, "calls.log"), "utf8").trim().split("\n").map(l => JSON.parse(l)) : []
  const calls = () => log().filter(c => c.args).map(c => [c.tool, ...c.args].join(" "))
  const events = () => log().filter(c => c.event).map(c => c.event)
  const installed = () => Object.keys(read().pkgdb.installed)
  return { dir, env, run, read, change, log, calls, events, installed, state, fake, answers }
}

const real = c => /^sudo pacman -(S|R)|^yay -S --noconfirm/.test(c)
const section = (out, name) => {
  const lines = out.split("\n"), at = lines.findIndex(l => l.startsWith(name + " ("))
  if (at < 0) return []
  const end = lines.findIndex((l, i) => i > at && !l.startsWith("    "))
  return lines.slice(at + 1, end < 0 ? undefined : end).join("\n").trim().split(/\n\s*| (?=[a-z-]+$)/)
}

test("install package: the search, one question, one transaction, the password once", t => {
  const s = setup(t)
  const r = s.run(["install", "package"], [["btop", "lazygit"], "yes"])
  assert.equal(r.status, 0, r.all)
  assert.match(r.stdout, /^凪 {2}Install › Package\n/)
  assert.match(r.stdout, /2 packages\n {4}btop 1\.4\.5-1\.1\n {4}lazygit 0\.55\.1-1/)
  assert.match(r.stdout, /2 dependencies\n {4}(perl-error git|git perl-error)/)
  assert.match(r.stdout, /Download 1[0-9.]+MiB · on disk [0-9.]+MiB/)
  assert.match(r.stdout, /Installed \(2\)\n {4}btop lazygit/)
  assert.doesNotMatch(r.stdout, /Failed|Press any key/)
  const c = s.calls()
  assert.deepEqual(c.filter(real), ["sudo pacman -S --needed --noconfirm -- btop lazygit"])
  assert.equal(c.filter(x => x === "sudo -v").length, 1)
  assert.ok(c.indexOf("sudo -v") < c.findIndex(real))
  assert.ok(!c.some(x => /pacman -Sy|-Syy|snapper/.test(x)), "never -Sy, no snapshot of its own")
  // no repeated name: the first repository's, with what is installed marked
  const { lines } = s.log().find(x => x.event === "offered")
  assert.deepEqual(lines.filter(l => /^btop /.test(l)).map(l => l.split(/\s+/)[1]), ["cachyos"])
  assert.match(lines.find(l => /^fastfetch /.test(l)), /installed/)
  assert.deepEqual(s.events().filter(e => e !== "offered"), [])
})

test("fzf gets the keys, the preview and the marks", t => {
  const s = setup(t)
  s.run(["install", "aur"], ["cancel"])
  const args = s.log().find(c => c.tool === "fzf" && c.args).args
  for (const a of ["--multi", "--pointer=■", "--marker=● "]) assert.ok(args.includes(a), a)
  assert.match(args.findLast(a => a.startsWith("--footer=")), /tab select.*alt-p preview.*alt-b PKGBUILD/)
  assert.ok(args.includes("--bind=alt-p:toggle-preview"))
  assert.match(args.find(a => a.startsWith("--color=")), /pointer:1,marker:-1/)
  const p = spawnSync(join(repo, "bin/nagi-packages"), ["_preview", "aur", "zen-browser-bin"], { env: s.env, encoding: "utf8" })
  assert.match(p.stdout, /^Version.*\n(.*\n)*Votes +: 512\nLast Modified/)
  assert.match(spawnSync(join(repo, "bin/nagi-packages"), ["_preview", "pkgbuild", "zen-browser-bin"], { env: s.env, encoding: "utf8" }).stdout, /pkgname=zen-browser-bin/)
})

test("a name that does not exist, and a strange one: the others go in, exit 1", t => {
  const s = setup(t)
  const r = s.run(["install", "package", "btop", "nope-nope", "a b;touch x", "yazi"], ["yes"])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /Installed \(2\)\n {4}btop yazi/)
  assert.match(r.stdout, /Failed \(2\)/)
  assert.match(r.stdout, /a b;touch x: not a package name/)
  assert.match(r.stdout, /nope-nope: not in the repositories/)
  assert.match(r.stdout, /Try again: nagi install package nope-nope\n/)
  assert.deepEqual(s.calls().filter(real), ["sudo pacman -S --needed --noconfirm -- btop yazi"])
  for (const bad of ["--root=/x", "-Syu"]) assert.equal(s.run(["install", "package", bad]).status, 1)
  assert.equal(s.calls().filter(real).length, 1)
})

test("the transaction fails: one at a time, a failure in the middle stops nobody", t => {
  const s = setup(t, (st, db) => {
    st.togetherFails = "error: failed to commit transaction (invalid or corrupted package)"
    db.sync.find(p => p.name === "helix").fails = "error: helix: signature from \"x\" is unknown trust\nerror: failed to commit transaction (invalid or corrupted package)"
  })
  const r = s.run(["install", "package", "btop", "helix", "yazi"], ["yes"])
  assert.equal(r.status, 1)
  assert.deepEqual(s.calls().filter(real).map(c => c.split("-- ")[1]), ["btop helix yazi", "btop", "helix", "yazi"])
  assert.match(r.stdout, /Installed \(2\)\n {4}btop yazi/)
  assert.match(r.stdout, /helix: the package list is out of date: run nagi update/)
  assert.deepEqual(s.events(), [], "nothing is asked after the confirmation")
  const log = readFileSync(join(s.state, "install.log"), "utf8")
  assert.match(log, /nagi install package btop helix yazi/)
  assert.match(log, /signature from/)
})

test("a conflict is never forced", t => {
  const s = setup(t, (st, db) => { db.sync.find(p => p.name === "helix").conflicts = ["fastfetch"] })
  const r = s.run(["install", "package", "helix", "btop"], ["yes"])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /helix: conflict: .*fastfetch/)
  assert.ok(s.installed().includes("fastfetch") && s.installed().includes("btop"))
  assert.ok(!s.calls().some(c => /--ask|--overwrite|useask|-Rdd/.test(c)))
})

test("pacman busy, no network, the wrong password", t => {
  const s = setup(t, st => { st.pkgLocked = true })
  assert.match(s.run(["install", "package", "btop"], ["yes"]).stdout, /btop: pacman is busy/)
  s.change(st => { st.pkgLocked = false; st.offline = true })
  assert.match(s.run(["install", "package", "btop"], ["yes"]).stdout, /btop: no network/)
  assert.match(s.run(["install", "aur", "zen-browser-bin"]).stdout, /zen-browser-bin: no network/)
  assert.match(s.run(["install", "aur"]).stdout, /list did not come: no network/)
  s.change(st => { st.offline = false; st.sudoDenied = true })
  const before = s.calls().filter(real).length
  const r = s.run(["install", "package", "btop"], ["yes"])
  assert.equal(r.status, 1)
  assert.match(r.stderr, /nothing was changed/)
  assert.equal(s.calls().filter(real).length, before)
})

test("AUR: one by one with the aur/ prefix, a failed build in the middle", t => {
  const s = setup(t, (st, db) => { db.aur[0].buildFails = true; delete db.installed["zen-browser-bin"] })
  const r = s.run(["install", "aur"], [["zen-browser-bin", "nagi-test-tool", "test-font-git"], "yes"])
  assert.equal(r.status, 1)
  assert.deepEqual(s.calls().filter(real), ["zen-browser-bin", "nagi-test-tool", "test-font-git"]
    .map(n => "yay -S --noconfirm --answerclean None --answerdiff None --answeredit None aur/" + n))
  assert.match(r.stdout, /3 AUR packages, built here\n {4}zen-browser-bin 1\.18-1 · 512 votes/)
  assert.match(r.stdout, /not installed yet.*\n {4}git go gtk3/)
  assert.match(r.stdout, /Installed \(2\)\n {4}zen-browser-bin test-font-git/)
  assert.match(r.stdout, /nagi-test-tool: it did not build \(a failure occurred in build\(\)\)/)
  assert.match(r.stdout, /Try again: nagi install aur nagi-test-tool/)
  assert.match(readFileSync(join(s.state, "install.log"), "utf8"), /main\.c:3:1: error/)
  assert.deepEqual(s.events().filter(e => e !== "offered"), [])
})

test("AUR: a conflict, a name of the repositories, one that is nowhere", t => {
  const s = setup(t, (st, db) => { db.aur[2].conflicts = ["fastfetch"] })
  const r = s.run(["install", "aur", "test-font-git", "btop", "nowhere"], ["yes"])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /test-font-git: conflict: test-font-git and fastfetch are in conflict/)
  assert.match(r.stdout, /btop: not in the AUR, it is in the repositories: nagi install package btop/)
  assert.match(r.stdout, /nowhere: not in the AUR\n/)
})

test("cancelled in every screen: 130 and nothing done", t => {
  const s = setup(t, st => { st.updates = { repo: [], aur: ["zen-browser-bin 1.17-1 -> 1.18-1"] } })
  for (const [args, picked] of [[["install", "package"], "btop"], [["install", "aur"], "test-font-git"], [["remove", "package"], "fastfetch"], [["update", "aur"], "zen-browser-bin"]])
    for (const given of [["cancel"], [[picked], "cancel"], [[picked], "no"]]) {
      const r = s.run(args, given)
      assert.equal(r.status, 130, args + " " + given + "\n" + r.all)
      assert.deepEqual(r.left, [])
    }
  assert.equal(s.run(["update", "firmware"], ["cancel"]).status, 130)
  assert.ok(!s.calls().some(c => real(c) || /sudo -v|fwupdmgr update/.test(c)))
  assert.ok(!existsSync(join(s.state, "install.log")))
})

test("already installed: said, nothing asked", t => {
  const s = setup(t)
  const r = s.run(["install", "package", "fastfetch"])
  assert.equal(r.status, 0)
  assert.match(r.stdout, /Already installed\n {4}fastfetch\nNothing to install/)
})

test("sudo stays valid while it runs, and nothing is left behind, not even when killed", async t => {
  const s = setup(t, st => { st.installMs = 1200 })
  const r = s.run(["install", "package", "btop"], ["yes"], { NAGI_SUDO_KEEPALIVE: "0.2" })
  assert.equal(r.status, 0, r.all)
  const renewed = () => s.calls().filter(c => c === "sudo -n -v").length
  assert.ok(renewed() >= 2)
  const wait = ms => new Promise(ok => setTimeout(ok, ms))
  for (const signal of ["", "SIGTERM", "SIGKILL"]) {
    if (signal) {
      writeFileSync(s.answers, JSON.stringify(["yes"]))
      const p = spawn(join(repo, "bin/nagi-packages"), ["install", "package", signal === "SIGTERM" ? "yazi" : "helix"],
        { env: { ...s.env, NAGI_SUDO_KEEPALIVE: "0.2" }, stdio: "ignore" })
      const n = renewed()
      for (let i = 0; i < 100 && renewed() < n + 1; i++) await wait(50)
      const gone = new Promise(ok => p.on("exit", ok))
      p.kill(signal)
      await gone
    }
    await wait(700)
    const n = renewed()
    await wait(700)
    assert.equal(renewed(), n, signal || "end")
  }
})

test("remove: what leaves, in red with no as the default, then no question", t => {
  const s = setup(t)
  const r = s.run(["remove", "package"], [["fastfetch", "zen-browser-bin"], "yes"])
  assert.equal(r.status, 0, r.all)
  assert.match(r.stdout, /2 packages\n {4}fastfetch 2\.56\.0-1\n {4}zen-browser-bin/)
  assert.match(r.stdout, /1 more that nothing else needs\n {4}yyjson\n {2}Frees 2\d\d\.\d ?MiB/)
  const gum = s.log().find(c => c.tool === "gum").args
  assert.ok(gum.includes("--default=false") && gum.includes("--prompt.foreground=1"))
  assert.deepEqual(s.calls().filter(real), ["sudo pacman -Rns --noconfirm -- fastfetch zen-browser-bin"])
  const { lines } = s.log().find(x => x.event === "offered")
  assert.ok(!lines.some(l => /^yyjson /.test(l)), "only what was installed on purpose")
  assert.match(lines.find(l => /^zen/.test(l)), /aur/)
  assert.deepEqual(s.events().filter(e => e !== "offered"), [])
})

test("remove: what Nagi and the machine need is refused, directly and as a dependency", t => {
  const s = setup(t, (st, db) => {
    db.installed.meta = { version: "1", size: 1, deps: ["quickshell"], explicit: true }
    db.installed.quickshell = { version: "1", size: 1, deps: [] }
    db.installed["hyprland-git"] = { version: "1", size: 1, deps: [], explicit: true, provides: ["hyprland"] }
    delete db.installed.hyprland
  })
  const r = s.run(["remove", "package", "hyprland-git", "meta", "base", "linux-test", "limine", "yay", "fastfetch"], ["yes"])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /hyprland-git: Nagi needs it/)
  assert.match(r.stdout, /meta: quickshell would leave with it, and Nagi needs it/)
  assert.match(r.stdout, /base: it is the base system/)
  assert.match(r.stdout, /linux-test: it is the kernel in use/)
  assert.match(r.stdout, /limine: it starts the machine/)
  assert.match(r.stdout, /yay: it is the AUR helper/)
  assert.match(r.stdout, /sudo pacman -Rns hyprland-git base linux-test limine yay meta\n.*nagi doctor/)
  assert.deepEqual(s.calls().filter(real), ["sudo pacman -Rns --noconfirm -- fastfetch"])
  // only refused ones: nothing is asked
  const only = s.run(["remove", "package", "base"])
  assert.equal(only.status, 1)
  assert.deepEqual(s.events(), [])
})

test("remove: needed by another one, unless both go", t => {
  const s = setup(t, (st, db) => {
    db.installed.lib = { version: "1", size: 1, deps: [], explicit: true }
    db.installed.app = { version: "1", size: 1, deps: ["lib"], explicit: true }
  })
  const r = s.run(["remove", "package", "lib", "gone"])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /lib: needed by app/)
  assert.match(r.stdout, /gone: not installed/)
  // with one that is refused in the same list, the two still go together
  assert.equal(s.run(["remove", "package", "lib", "app", "base"], ["yes"]).status, 1)
  assert.ok(!s.installed().includes("lib") && !s.installed().includes("app"))
})

test("update aur: only the ones with a new version; the repositories' are refused", t => {
  const s = setup(t, st => { st.updates = { repo: [], aur: ["zen-browser-bin 1.17-1 -> 1.18-1"] } })
  const r = s.run(["update", "aur"], [["zen-browser-bin"], "yes"])
  assert.equal(r.status, 0, r.all)
  assert.deepEqual(s.log().find(x => x.event === "offered").lines.map(l => l.trim()), ["zen-browser-bin                      1.17-1 → 1.18-1"])
  assert.match(r.stdout, /Updated \(1\)/)
  assert.match(s.run(["update", "aur"]).stdout, /Every AUR package is up to date/)
  assert.match(s.run(["update", "aur", "nagi-test-tool"]).stdout, /nagi-test-tool has no new version/)
  const no = s.run(["update", "aur", "fastfetch"])
  assert.equal(no.status, 1)
  assert.match(no.stdout, /fastfetch: from the repositories: Arch does not support updating a part.*nagi update/)
  assert.equal(s.calls().filter(real).length, 1)
})

// PATH with only these fakes and the plain tools it needs: a program can be missing
function bare(s, ...without) {
  const bin = join(s.dir, "bare")
  mkdirSync(bin)
  for (const f of readdirSync(fakeBin)) if (!without.includes(f)) symlinkSync(join(fakeBin, f), join(bin, f))
  for (const f of ["bash", "env", "node", "awk", "sed", "grep", "cat", "tr", "cut", "head", "tail", "sort", "paste", "fold", "tee", "stat", "date",
    "mktemp", "mkdir", "rm", "mv", "cp", "numfmt", "uname", "dirname", "readlink", "sleep", "jq", "id"])
    symlinkSync(f === "node" ? process.execPath : spawnSync("sh", ["-c", "command -v " + f], { encoding: "utf8" }).stdout.trim(), join(bin, f))
  return { PATH: bin }
}

test("no AUR helper: how to get yay. paru when there is no yay", t => {
  const s = setup(t)
  const r = s.run(["install", "aur"], [], bare(s, "yay", "paru"))
  assert.equal(r.status, 1)
  assert.match(r.stdout, /git clone https:\/\/aur\.archlinux\.org\/yay-bin\.git/)
  const other = setup(t)
  assert.equal(other.run(["install", "aur", "test-font-git"], ["yes"], bare(other, "yay")).status, 0)
  assert.ok(other.calls().includes("paru -S --noconfirm --skipreview --nouseask aur/test-font-git"))
})

test("firmware: nothing to do, an update that needs a restart, no fwupd", t => {
  const s = setup(t, st => { st.firmware = { refresh: 2, list: 2 } })
  const none = s.run(["update", "firmware"])
  assert.equal(none.status, 0, none.all)
  assert.match(none.stdout, /No firmware to update/)
  s.change(st => { st.firmware = { json: { Devices: [{ Name: "Test", Flags: ["updatable", "needs-reboot"] }] } } })
  const one = s.run(["update", "firmware"], ["yes"])
  assert.equal(one.status, 0, one.all)
  assert.match(one.stdout, /Firmware updated\.\nRestart the machine/)
  const without = s.run(["update", "firmware"], ["cancel"], bare(s, "fwupdmgr"))
  assert.match(without.stdout, /need fwupd, which is not installed/)
  assert.equal(without.status, 1, "the fake's repositories have no fwupd")
})

test("the words: usage, the older ones are gone, --terminal", t => {
  const s = setup(t)
  for (const args of [["install"], ["install", "theme"], ["remove", "applet"], ["update", "nagi"], ["pkg", "remove", "x"]])
    assert.equal(s.run(args).status, 1, args.join(" "))
  const run = (...args) => s.run(args, [], { NAGI_DRY_RUN: "1", TERMINAL: "", PATH: join(s.dir, "terminals") + ":" + s.env.PATH }).stdout
  mkdirSync(join(s.dir, "terminals"))
  writeFileSync(join(s.dir, "terminals/xdg-terminal-exec"), "#!/bin/sh\n# --app-id=\n[ \"$1\" = --print-id ] && echo test.desktop\n", { mode: 0o755 })
  assert.match(run("install", "package", "btop", "--terminal"),
    /would run: .*xdg-terminal-exec --app-id=org\.nagi\.terminal \S+\/bin\/nagi _hold \S+\/bin\/nagi-packages install package btop\n/)
  assert.match(run("update", "system", "--terminal"), /org\.nagi\.terminal .*_hold \S+nagi-update\n/)
  // a terminal known here is opened directly: its entry may not say how it takes an app id
  writeFileSync(join(s.dir, "terminals/xdg-terminal-exec"), "#!/bin/sh\n# --app-id=\n[ \"$1\" = --print-id ] && echo foot.desktop\n", { mode: 0o755 })
  writeFileSync(join(s.dir, "terminals/foot"), "", { mode: 0o755 })
  assert.match(run("update", "firmware", "--terminal"), /would run: .*foot --app-id=org\.nagi\.terminal -e /)
  assert.match(run("launch", "tui", "org.nagi.tui.tile.btop", "btop -p 1"), /--app-id=org\.nagi\.tui\.tile\.btop (-e )?bash -c btop -p 1\n/)
  assert.equal(s.run(["launch", "tui", "org.evil", "btop"]).status, 1)
})

test("in nested only the fakes, and a window opened there keeps them in its PATH", t => {
  const s = setup(t)
  const bin = join(s.dir, "real")
  mkdirSync(bin)
  writeFileSync(join(bin, "pacman"), "#!/bin/sh\ntouch " + join(s.dir, "ran") + "\n", { mode: 0o755 })
  for (const args of [["install", "package", "btop"], ["update"]]) {
    const r = s.run(args, [], { NAGI_NESTED: "1", PATH: bin + ":" + s.env.PATH })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /nested: refused, pacman is the real one/)
  }
  assert.ok(!existsSync(join(s.dir, "ran")))
  assert.equal(s.run(["install", "package", "btop"], ["yes"], { NAGI_NESTED: "1" }).status, 0)
  writeFileSync(join(bin, "foot"), "#!/bin/sh\necho \"$1 $(command -v sudo)\"\n", { mode: 0o755 })
  const w = spawnSync(join(fakeBin, "xdg-terminal-exec"), ["--app-id=x", "true"], { env: { ...s.env, PATH: fakeBin + ":" + bin + ":" + process.env.PATH }, encoding: "utf8" })
  assert.equal(w.stdout.trim(), "--app-id=x " + join(fakeBin, "sudo"))
})

test("each terminal gets the app id its own way; an unknown one opens all the same", t => {
  const s = setup(t)
  const lib = readFileSync(nagi, "utf8").match(/terminal_id_args\(\) \{[\s\S]*?\n\}/)[0]
  const id = term => spawnSync("bash", ["-c", lib + "\nterminal_id_args " + term + " org.nagi.terminal"], { env: s.env, encoding: "utf8" }).stdout.trim().split("\n").join(" ")
  assert.equal(id("ghostty"), "--class=org.nagi.terminal")
  assert.equal(id("/usr/bin/foot"), "--app-id=org.nagi.terminal")
  assert.equal(id("kitty"), "--class org.nagi.terminal")
  assert.equal(id("alacritty"), "--class org.nagi.terminal")
  assert.equal(id("wezterm"), "")
})

test("the window waits for a key at the end, and closes at once when cancelled", t => {
  const s = setup(t)
  assert.match(s.run(["_hold", "true"]).all, /Press any key to close\./)
  assert.equal(s.run(["_hold", "false"]).status, 1)
  const r = s.run(["_hold", "sh", "-c", "exit 130"])
  assert.equal(r.status, 130)
  assert.doesNotMatch(r.all, /Press/)
})
