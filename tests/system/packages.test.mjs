// nagi install | remove | update aur|firmware (bin/nagi-packages) on the fake system
// (tests/fake-bin): pacman, yay, sudo, fzf, gum and fwupdmgr are never the real ones.
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync, symlinkSync, utimesSync } from "node:fs"
import { tmpdir, release } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { left, logoAt, logos, terminal } from "../terminal.mjs"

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
  // the same in a terminal; the answers are only the searches'
  const screen = (args, { picks = [], rows = 24, columns = 80, extra } = {}) => {
    writeFileSync(answers, JSON.stringify(picks))
    return terminal(t, [nagi, ...args], { env: { ...env, LANG: "C.UTF-8", ...extra }, rows, columns })
  }
  return { dir, env, run, screen, read, change, log, calls, events, installed, state, fake, answers }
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
  assert.match(r.stdout, /Download 1[0-9.]+ MiB · on disk [0-9.]+ MiB/)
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
  s.run(["install", "aur"], ["cancel"])   // with a list kept: the first time it says it is loading
  const args = s.log().findLast(c => c.tool === "fzf" && c.args).args
  for (const a of ["--multi", "--pointer=■ ", "--marker=✓ ", "--highlight-line", "--ansi"]) assert.ok(args.includes(a), a)
  // the marked ones and the keys are drawn under the preview, not by fzf in its list
  assert.ok(!args.some(a => /^--(header|footer)/.test(a)) && args.some(a => /^--margin=1,0,\d,0$/.test(a)))
  assert.match(args.find(a => a.startsWith("--bind=start,resize,multi:execute-silent(")).replaceAll("\\", ""), /ui_frame \d .*Install › AUR Package.*alt-i all details.*alt-b PKGBUILD.*alt-p preview.* \{q\} \{\+1\}\)$/)
  assert.ok(args.includes("--bind=alt-p:toggle-preview"))
  assert.match(args.find(a => a.startsWith("--color=")), /fg\+:-1:regular:strip:reverse,bg\+:-1,selected-fg:-1:bold.*pointer:1,marker:-1/)
  assert.match(preview(s, ["all-aur", "zen-browser-bin"]).out, /^Version.*\n(.*\n)*Votes +: 512\n/)
  assert.match(spawnSync(join(repo, "bin/nagi-packages"), ["_preview", "pkgbuild", "zen-browser-bin"], { env: s.env, encoding: "utf8" }).stdout, /pkgname=zen-browser-bin/)
})

const preview = (s, args, width = 100) => {
  const r = spawnSync(join(repo, "bin/nagi-packages"), ["_preview", ...args], { env: { ...s.env, FZF_PREVIEW_COLUMNS: String(width), LANGUAGE: "pt_BR" }, encoding: "utf8" })
  return { ...r, raw: r.stdout, out: r.stdout.replace(/\x1b\[[0-9;]*m/g, "") }
}

test("the footer: how many are marked and which, +N when they do not fit, the keys in more lines when narrow", () => {
  const footer = (columns, ...names) => spawnSync("bash", [join(repo, "bin/nagi-ui.sh"), "ui_footer", "install", "alt-p preview", ...names],
    { env: { ...process.env, LC_ALL: "C.UTF-8", FZF_COLUMNS: String(columns), FZF_SELECT_COUNT: String(names[0] === "current" ? 0 : names.length) }, encoding: "utf8" }).stdout.replace(/\x1b\[[0-9;]*m/g, "")
  // with nothing marked fzf gives the current one's name: no line for it
  assert.equal(footer(98, "current"), "tab select · enter install · alt-p preview · esc cancel\n")
  assert.equal(footer(98, "lazygit", "github-cli"), "✓ 2 selected: lazygit, github-cli\ntab select · enter install 2 · alt-p preview · esc cancel\n")
  for (const width of [30, 34, 40, 50]) {
    const lines = footer(width, "lazygit", "github-cli", "gitui", "git").trim().split("\n")
    assert.ok(lines.every(l => l.length <= width), width + ": " + lines)
    const shown = lines[0].replace(/^✓ 4 selected: /, "").replace(/ \+\d+$/, "").split(", ").length
    assert.equal(shown + Number(lines[0].match(/ \+(\d+)$/)?.[1] || 0), 4)
    assert.equal(lines.slice(1).join(" · "), "tab select · enter install 4 · alt-p preview · esc cancel")
  }
})

test("what is installed already is dimmed, in the searches of what to install only", t => {
  const s = setup(t)
  const list = join(s.dir, "raw")
  mkdirSync(join(s.dir, "bin"))
  writeFileSync(join(s.dir, "bin/fzf"), `#!/bin/sh\ncat >"${list}"\nexit 130\n`, { mode: 0o755 })
  const raw = (...args) => { s.run(args, [], { PATH: join(s.dir, "bin") + ":" + s.env.PATH }); return readFileSync(list, "utf8").split("\n") }
  for (const [args, dim, plain] of [[["install", "package"], "fastfetch", "btop"], [["install", "aur"], "zen-browser-bin", "test-font-git"]]) {
    const lines = raw(...args)
    assert.match(lines.find(l => l.includes(dim)), /^\x1b\[2m.*installed *\x1b\[0m$/)
    assert.doesNotMatch(lines.find(l => l.startsWith(plain)), /\x1b/)
  }
  assert.ok(!raw("remove", "package").join("").includes("\x1b"))
})

test("the preview of a repository's package: only the fields that help, and only those it has", t => {
  const s = setup(t, (st, db) => Object.assign(db.sync.find(p => p.name === "helix"), { desc: "A post-modern editor", url: "https://helix-editor.com",
    deps: ["glibc>=2.40", "libssh2.so=1-64", "sh", "libfoo.so", "glibc", "tree-sitter<1"], optional: ["marksman: for Markdown [installed]", "taplo"],
    info: ["Download Size   : 2030.16 KiB", "Installed Size  : 9916.15 KiB"] }))
  const p = preview(s, ["repo", "helix", "extra", "installed"])
  assert.equal(p.out, ["helix  25.07-2  extra · installed", "A post-modern editor", "",
    "Size      2.0 MiB download · 9.7 MiB installed",
    "Needs     glibc  sh  tree-sitter",
    "Optional  marksman  for Markdown", "          taplo",
    "Website   https://helix-editor.com", ""].join("\n"))
  assert.match(p.raw, /^\x1b\[1mhelix\x1b\[0m {2}25\.07-2 {2}\x1b\[2mextra · installed\x1b\[0m\n/)
  // no dependencies, no address, no optional ones: no such rows
  assert.deepEqual(preview(s, ["repo", "btop", "cachyos", ""]).out.split("\n").slice(2), ["", "Size      0.7 MiB download · 2.0 MiB installed", ""])
  // every field, as pacman says it
  assert.match(preview(s, ["all-repo", "helix", "extra"]).out, /^Repository +: extra\nName/)
  assert.equal(preview(s, ["repo", "../x", "extra"]).status, 1)
  assert.equal(preview(s, ["repo", "nope", "extra"]).out, "")
})

test("the preview: long texts and a narrow window stay aligned; escapes in a description do nothing", t => {
  const many = Array.from({ length: 60 }, (_, i) => "library-" + i)
  const s = setup(t, (st, db) => Object.assign(db.sync.find(p => p.name === "helix"), { desc: "word ".repeat(40) + "\x1b[31mred\x07", url: "https://example.com/" + "a".repeat(90), deps: many,
    optional: many.map(n => n + ": to do something with a rather long explanation of what it is") }))
  for (const width of [100, 60, 34, 10]) {
    const { out, raw } = preview(s, ["repo", "helix", "extra", ""], width)
    const lines = out.trimEnd().split("\n"), body = lines.slice(lines.indexOf("") + 1)
    assert.ok(lines.every(l => l.length <= Math.max(width, 30) - 2), width + "\n" + out)
    assert.ok(body.every(l => /^(Size {6}|Needs {5}|Optional {2}|Website {3}| {10})\S/.test(l)), out)
    const needs = body.slice(body.findIndex(l => l.startsWith("Needs")), body.findIndex(l => l.startsWith("Optional")))
    assert.equal(needs.length, 2)
    assert.equal(needs.join(" ").match(/library-/g).length + Number(needs[1].match(/\+(\d+)$/)[1]), 60)
    assert.ok(!raw.includes("\x1b[31m") && !raw.includes("\x07"))
  }
})

test("the preview of an AUR package: trust first, and its warnings in red", t => {
  const s = setup(t, (st, db) => { db.aur.find(p => p.name === "test-font-git").info = ["Maintainer                    : None", "Out-of-date                   : Yes [Sat 05 Dec 2026 09:11:30 AM -03]"] })
  const zen = preview(s, ["aur", "zen-browser-bin", "installed"])
  assert.equal(zen.out, ["zen-browser-bin  1.18-1  aur · installed", "A test package", "",
    "Trust     512 votes · maintained by tester · updated 5 Dec 2026", "Needs     gtk3", ""].join("\n"))
  assert.ok(!zen.raw.includes("\x1b[31m"))
  const font = preview(s, ["aur", "test-font-git"])
  assert.match(font.raw, /\x1b\[31mNo maintainer: nobody looks after it\x1b\[0m\n {10}\x1b\[31mFlagged as out of date on 5 Dec 2026\x1b\[0m/)
  // paru's words
  s.change((st, db) => { db.aur.find(p => p.name === "test-font-git").info = ["Out-of-date                   : ", "Out Of Date                   : No", "Last Modified                 : Sat, 5 Dec 2026 09:11:30 +0000"] })
  assert.match(preview(s, ["aur", "test-font-git"]).out, /maintained by tester · updated 5 Dec 2026\n/)
  // the row of an update
  assert.match(preview(s, ["aur", "zen-browser-bin", "1.17-1 → 1.18-1"]).out, /^zen-browser-bin {2}1\.17-1 → 1\.18-1 {2}aur\n/)
})

test("the preview of an installed package: who uses it, since when", t => {
  const s = setup(t)
  assert.equal(preview(s, ["installed", "yyjson", ""]).out, ["yyjson  0.12-1  extra · installed 4 Dec 2026", "A test package", "", "Size      0.3 MiB", "Used by   fastfetch", ""].join("\n"))
  assert.match(preview(s, ["installed", "zen-browser-bin", "aur"]).out, / {2}aur · installed 4 Dec 2026\n(.*\n)+Used by {3}nothing\n/)
})

test("alt-i and alt-b in any order: the label says the view that is open, and the same key goes back", t => {
  const s = setup(t)
  s.run(["install", "aur"], ["cancel"])
  const args = s.log().find(c => c.tool === "fzf" && c.args).args
  const does = key => args.find(a => a.startsWith("--bind=" + key + ":transform:")).split(":transform:")[1]
  let label = args.find(a => a.startsWith("--preview-label=")).split("=")[1]
  const press = key => {
    const out = spawnSync("bash", ["-c", does(key)], { env: { ...s.env, FZF_PREVIEW_LABEL: label }, encoding: "utf8" }).stdout
    label = out.match(/change-preview-label\((.*?)\)/)[1]
    return [label.trim(), out.match(/_preview (\S+)/)[1]]
  }
  assert.equal(label, " Info ")
  const info = ["Info", "aur"], all = ["All details", "all-aur"], build = ["PKGBUILD", "pkgbuild"]
  for (const [key, view] of [["alt-i", all], ["alt-i", info], ["alt-b", build], ["alt-b", info], ["alt-i", all], ["alt-b", build], ["alt-i", all], ["alt-i", info]])
    assert.deepEqual(press(key), view)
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

// the AUR's list, kept (52a)
const names = s => join(s.env.HOME, ".cache/nagi/aur-names")
const keep = (s, list, hours = 0) => {
  mkdirSync(join(s.env.HOME, ".cache/nagi"), { recursive: true })
  writeFileSync(names(s), list)
  const at = Date.now() / 1000 - hours * 3600
  utimesSync(names(s), at, at)
}
const kept = s => existsSync(names(s)) ? readFileSync(names(s), "utf8") : null
const inCache = s => readdirSync(join(s.env.HOME, ".cache/nagi"))
const LIST = "nagi-test-tool\nzen-browser-bin\ntest-font-git\n"
const offered = s => s.log().filter(x => x.event === "offered").at(-1).lines.map(l => l.split(/\s+/)[0])
const asks = s => s.calls().filter(c => c === "yay -Slqa").length
const alive = pid => { try { process.kill(pid, 0); return !/^State:\tZ/m.test(readFileSync(`/proc/${pid}/status`, "utf8")) } catch { return false } }
async function until(check, what) {
  for (const end = Date.now() + 15000; Date.now() < end; await new Promise(r => setTimeout(r, 50))) { const v = check(); if (v) return v }
  assert.fail(what)
}

test("AUR's list: the first time it says it is loading, then it is kept and shown with no request", t => {
  const s = setup(t)
  assert.equal(s.run(["install", "aur"], [["test-font-git"], "yes"]).status, 0)
  const first = s.log().find(c => c.tool === "fzf" && c.args).args
  assert.ok(first.includes("--header=Loading the AUR's list…") && first.includes("--bind=enter:accept-non-empty"))
  assert.equal(kept(s), LIST)
  assert.deepEqual(inCache(s), ["aur-names"])
  s.run(["install", "aur"], ["cancel"])
  const again = s.log().findLast(c => c.tool === "fzf" && c.args).args
  assert.ok(!again.some(a => /^--header/.test(a)))
  assert.deepEqual(offered(s), LIST.trim().split("\n"))
  assert.match(s.log().findLast(x => x.event === "offered").lines[0], /^nagi-test-tool +installed$/)
  assert.equal(asks(s), 1)
})

test("AUR's list: older than a day it is shown as it is and renewed behind; a cut one never replaces it", async t => {
  const old = "gone-tool\nzen-browser-bin\ntest-font-git\n"
  const s = setup(t)
  keep(s, old, 23)
  s.run(["install", "aur"], ["cancel"])
  assert.equal(asks(s), 0, "23 hours: no request")
  keep(s, old, 25)
  // a name that left the AUR since: said after the choice, the other one goes in
  const r = s.run(["install", "aur"], [["gone-tool", "test-font-git"], "yes"])
  assert.deepEqual(offered(s)[0], "gone-tool")
  assert.equal(r.status, 1)
  assert.match(r.stdout, /gone-tool: not in the AUR/)
  assert.ok(s.installed().includes("test-font-git"))
  assert.equal(asks(s), 1)
  assert.equal(kept(s), LIST)
  // much shorter than the one kept: not believed, unless that one is a month old
  keep(s, LIST + LIST.replaceAll("\n", "-x\n"), 48)
  s.run(["install", "aur"], [["test-font-git"], "yes"])
  assert.equal(kept(s).split("\n").length, 7)
  keep(s, kept(s), 32 * 24)
  s.run(["install", "aur"], [["test-font-git"], "yes"])
  assert.equal(kept(s), LIST)

  for (const [cut, list] of [["error", LIST], ["quiet", LIST], ["line", LIST]]) {
    s.change(st => { st.aurCut = cut })
    keep(s, list, 48)
    // long enough for the renewal to end: it asks what the package is, then waits for the answer
    s.run(["install", "aur"], [["test-font-git"], "yes"])
    assert.equal(kept(s), list, cut)
    assert.deepEqual(inCache(s), ["aur-names"], cut)
  }
})

test("AUR's list, no network: the one kept; with none, why, and nothing is left", t => {
  const s = setup(t, st => { st.offline = true })
  const none = s.run(["install", "aur"], [])
  assert.equal(none.status, 1)
  assert.match(none.stdout, /The AUR's list did not come: no network/)
  assert.deepEqual(inCache(s), [])
  keep(s, LIST, 72)
  const r = s.run(["install", "aur"], [["test-font-git"]])
  assert.deepEqual(offered(s), LIST.trim().split("\n"))
  assert.match(r.stdout, /test-font-git: no network/)
  assert.equal(kept(s), LIST)
  // cut, and none kept
  const cut = setup(t, st => { st.aurCut = "quiet" })
  assert.match(cut.run(["install", "aur"], []).stdout, /did not come: error: the list came incomplete/)
  assert.deepEqual(inCache(cut), [])
})

test("AUR's list: the window closed in the middle leaves no process and no piece of a file", async t => {
  for (const [signal, list] of [["SIGHUP", null], ["SIGTERM", null], ["SIGHUP", LIST], ["SIGKILL", LIST]]) {
    const s = setup(t, st => { st.aurListMs = 30000 })
    if (list) keep(s, list, 48)
    writeFileSync(s.answers, "[]")
    // its own group, as a terminal's; with a list kept the search is open and waits for a key
    const bin = join(s.dir, "bin")
    mkdirSync(bin)
    writeFileSync(join(bin, "fzf"), "#!/bin/sh\ncat >/dev/null\necho $$ >" + join(s.dir, "fzf") + "\nexec sleep 30\n", { mode: 0o755 })
    const child = spawn(join(repo, "bin/nagi-packages"), ["install", "aur"], { env: { ...s.env, PATH: bin + ":" + s.env.PATH }, detached: true, stdio: "ignore" })
    const ended = new Promise(r => child.on("exit", r))
    const yay = (await until(() => s.log().find(e => e.event === "aur list"), "yay never started")).pid
    if (list) await until(() => existsSync(join(s.dir, "fzf")), "the search did not open")
    assert.ok(alive(yay))
    process.kill(-child.pid, signal)
    await ended
    await until(() => !alive(yay), signal + ": yay is still there")
    await until(() => spawnSync("pgrep", ["-g", String(child.pid)]).status === 1, signal + ": something is left")
    assert.equal(kept(s), list)
    // killed outright, nobody could tidy up: the next search does, when it is an hour old
    if (signal !== "SIGKILL") assert.deepEqual(inCache(s), list ? ["aur-names"] : [], signal)
  }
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

test("the fake pacman refuses what the real one does: --nosave with --print", t => {
  const s = setup(t)
  const pac = (...args) => spawnSync("pacman", args, { env: s.env, encoding: "utf8" })
  const r = pac("-Rns", "--noconfirm", "--print-format", "%n", "--", "fastfetch")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /'--nosave' and '--print' may not be used together/)
  assert.equal(pac("-Rs", "--noconfirm", "--print-format", "%n", "--", "fastfetch").stdout, "fastfetch\nyyjson\n")
  assert.ok(s.installed().includes("fastfetch"))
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
  for (const args of [["install"], ["install", "theme"], ["remove", "applet"], ["update", "theme"], ["update", "system", "--undo"], ["pkg", "remove", "x"]])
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
  assert.match(s.run(["_hold", "true"]).all, /^ {2}Press any key to close\./m)
  // the setups' text has a margin, and so has this
  for (const n of ["nagi-apps.mjs", "nagi-login-shell.mjs", "nagi-welcome.mjs"]) {
    writeFileSync(join(s.dir, n), "#!/bin/sh\n", { mode: 0o755 })
    assert.match(s.run(["_hold", join(s.dir, n)]).all, /^ {2}Press any key to close\./m)
  }
  assert.equal(s.run(["_hold", "false"]).status, 1)
  const r = s.run(["_hold", "sh", "-c", "exit 130"])
  assert.equal(r.status, 130)
  assert.doesNotMatch(r.all, /Press/)
})

// ── in a terminal (59a): the logo, one page, the same end for all ───────

const chosen = (x, button) => x.until(() => x.screen.button === button, button + " chosen")
const fits = x => assert.ok(x.screen.lines.every(l => l.length <= x.screen.columns), x.screen.text)

test("in a terminal: install, with the logo once, over the list, the question and the end", async t => {
  const s = setup(t)
  const x = s.screen(["install", "package"], { picks: [["btop", "lazygit"]], rows: 30 })
  await chosen(x, "Install")
  assert.equal(logoAt(x.screen), 1)
  assert.match(x.screen.text, /\n\n {2}Ready to install\.\n\n {2}2 packages\n {4}btop 1\.4\.5-1\.1\n[\s\S]*Download [^\n]*\n\n {2}Install 2 packages\?\n\n {4}Install {6}Cancel\n\n {2}←→ move · enter choose · esc cancel\n/)
  assert.equal(x.screen.styleOf(x.screen.lines.findIndex(l => /^ {4}Install/.test(l)), "Install"), "30;41")
  fits(x)
  // low: the line stands for the logo; high again: it is back
  await x.resize(18, 60); await x.until(() => /凪 {2}Install › Package/.test(x.screen.text), "the title")
  assert.equal(logoAt(x.screen), -1)
  await chosen(x, "Install"); await x.still(); fits(x)
  await x.resize(30, 80); await x.until(() => logoAt(x.screen) === 1, "the logo")
  await chosen(x, "Install")
  await x.press("enter")
  const end = await x.ended()
  assert.deepEqual(end, { status: 0, restored: true })
  assert.match(left(x), /Installing\.\n[\s\S]*\n {2}─+\n\n {2}✓ Done\.\n\n {2}Installed \(2\)\n {4}btop lazygit\n$/)
  assert.equal(logos(left(x)), 1)
})

test("in a terminal: cancelled by Esc, Ctrl+C, n and Cancel; y is a yes", async t => {
  const s = setup(t)
  for (const keys of ["\x1b", "\x03", "n", "\x1b[C\r"]) {
    const x = s.screen(["install", "package", "btop"])
    await chosen(x, "Install")
    x.send(keys)
    assert.deepEqual(await x.ended(), { status: 130, restored: true })
    assert.match(left(x), /Cancelled\.\n$/)
  }
  const ended = s.screen(["install", "package", "btop"])
  await chosen(ended, "Install")
  ended.signal(15)
  const end = await ended.ended()
  assert.ok(end.restored && !ended.screen.alternate && ended.screen.cursor, JSON.stringify(end))
  assert.ok(!s.calls().some(real))
  const x = s.screen(["install", "package", "btop"])
  await chosen(x, "Install")
  x.send("y")
  assert.equal((await x.ended()).status, 0)
  assert.ok(s.installed().includes("btop"))
})

test("in a terminal: removing asks in red, with Cancel chosen and no red button; what can't go; a failure", async t => {
  const s = setup(t)
  const x = s.screen(["remove", "package", "fastfetch"])
  await chosen(x, "Cancel")
  const q = x.screen.lines.findIndex(l => /Remove \d+ packages?\?/.test(l))
  assert.equal(x.screen.styleOf(q, x.screen.line(q).trim()), "1;31")
  assert.equal(x.screen.styleOf(q + 2, "Cancel"), "7")
  await x.press("enter")
  assert.equal((await x.ended()).status, 130)
  const base = s.screen(["remove", "package", "base"], { rows: 30 })
  assert.equal((await base.ended()).status, 1)
  assert.match(left(base), /▀\n\n {2}✗ Nothing was removed\.\n\n {2}Not removed \(1\)\n {4}base: it is the base system\n/)
  const none = s.screen(["install", "package", "nagi-nowhere"], { rows: 30 })
  assert.equal((await none.ended()).status, 1)
  assert.match(left(none), /▀\n\n {2}✗ It failed\.\n\n {2}Failed \(1\)\n {4}nagi-nowhere: not in the repositories/)
  assert.equal(none.screen.styleOf(none.screen.lines.findIndex(l => l.includes("✗")), "✗ It failed."), "1;31")
})

test("in a terminal: a list longer than the window scrolls, the question stays; long names; NO_COLOR", async t => {
  const s = setup(t, (st, db) => { for (let i = 0; i < 30; i++) db.sync.push({ ...db.sync.find(p => p.name === "btop"), name: "a-package-with-quite-a-long-name-to-show-in-a-narrow-window-" + i }) })
  const names = Array.from({ length: 30 }, (_, i) => "a-package-with-quite-a-long-name-to-show-in-a-narrow-window-" + i)
  const x = s.screen(["install", "package", ...names], { rows: 14, columns: 46, extra: { NO_COLOR: "1" } })
  await x.until(() => /> Install {3,}Cancel/.test(x.screen.text), "the page")
  await x.still()
  assert.match(x.screen.text, /Install 30 packages\?[\s\S]*↑↓ scroll/)
  fits(x)
  assert.doesNotMatch(x.raw, /\x1b\[[1-9][0-9;]*m/)
  let seen = ""
  for (let i = 0; i < 12; i++) { seen += x.screen.text; x.send("\x1b[6~"); await x.still(150) }
  await x.until(() => (seen + x.screen.text).includes("window-29"), "the last one")
  x.send("\x1b")
  assert.equal((await x.ended()).status, 130)
})

test("in a terminal: firmware that needs a package asks for it in the same page", async t => {
  const s = setup(t)
  const x = s.screen(["update", "firmware"], { rows: 30 })
  await x.until(() => x.end || x.screen.button, "a page or the end")
  if (!x.end) { x.send("\x1b"); await x.ended() }
  assert.ok(logos(left(x)) <= 1)
  assert.ok(!x.screen.alternate)
})
