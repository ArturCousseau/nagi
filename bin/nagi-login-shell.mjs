#!/usr/bin/env node
// nagi login-shell [setup]: the shell of the terminals: Zsh with Nagi's config (default/zsh), or Fish or Bash
// as the system has them. docs/agents/system.md, "nagi login-shell". (`nagi shell` is the graphical one.)
//
// Nothing changes before the summary's button. Then bin/nagi-packages installs, ~/.zshrc gets the line that
// loads Nagi's config (yours is copied beside it first; a link is never written) and chsh sets the login
// shell. Never removes a package nor a ~/.zshrc, never changes root's shell.
//
// `nagi welcome` asks the same step, after the apps: survey, step, describe, settle and showLine are its too.
//
// Exit: 0 done, 1 something failed, 130 cancelled. Tests: NAGI_SYSROOT (/etc/shells and the shells).
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { RED, DIM, clean, interactive, wrap } from "./nagi-look.mjs"
import { answerColumn, partsColumn, runSteps, stepLines } from "./nagi-steps.mjs"
import { CANCELLED, Stop, columns, count, ending, finale, guard, install, isCommand, main, read, rule, say, show, title, weigh } from "./nagi-setup-lib.mjs"

const HOME = process.env.HOME || ""
const SYSROOT = process.env.NAGI_SYSROOT || ""
// where zsh reads it
const ZSHRC = path.join(process.env.ZDOTDIR || HOME, ".zshrc")
const TITLE = ["Setup", "Terminal shell"]
const PACKAGES = { fish: ["fish"], bash: ["bash"], zsh: ["zsh"] }
// what Nagi's config loads: the prompt, its icons (only Ghostty and Kitty have them built in), suggestions, colors
const NAGIS = ["zsh", "zsh-theme-powerlevel10k", "ttf-nerd-fonts-symbols-mono", "zsh-autosuggestions", "zsh-syntax-highlighting"]
const NAMES = { zsh: "Zsh", fish: "Fish", bash: "Bash" }

// found through the link of the `nagi` command: in a text login, over SSH, and wherever Nagi's folder is
const LINE = "[[ -r ${NAGI_ZSH::=${${:-$HOME/.local/bin/nagi}:A:h:h}/default/zsh/nagi.zsh} ]] && source $NAGI_ZSH"
const FILE = "# Nagi's zsh: history, completion, prompt, suggestions, colors. What you write below is yours.\n" + LINE + "\n"

const tilde = f => f === HOME || f.startsWith(HOME + "/") ? "~" + f.slice(HOME.length) : f
const nameOf = shell => NAMES[shell] || (shell ? shell[0].toUpperCase() + shell.slice(1) : "None")

// ── what there is ───────────────────────────────────────────────────────

// ~/.zshrc: "none", "empty", "nagi" (it loads Nagi's), "cachyos" (as CachyOS makes it), "own"; and why it is
// not one to write: a link, a folder
function zshrc() {
  let stat
  try { stat = fs.lstatSync(ZSHRC) } catch (e) { if (e.code === "ENOENT") return { kind: "none", keep: folderLink() } }
  const keep = !stat ? "it can't be read" : stat.isSymbolicLink() ? "it is a link" : !stat.isFile() ? "it is not a file" : folderLink()
  let text
  try { text = fs.readFileSync(ZSHRC, "utf8") } catch (e) { return { kind: "own", keep: keep || "it can't be read" } }
  const lines = text.split("\n").map(l => l.trim()).filter(l => l && l[0] !== "#")
  const kind = lines.some(l => l.includes("default/zsh/nagi.zsh")) ? "nagi" : !text.trim() ? "empty"
    : lines.length === 1 && lines[0].endsWith("cachyos-zsh-config/cachyos-config.zsh") ? "cachyos" : "own"
  return { kind, keep }
}

// a $ZDOTDIR that is, or is in, a link of the home folder: a dotfiles repo's
function folderLink() {
  const dir = path.dirname(ZSHRC)
  try {
    const real = fs.realpathSync(dir), home = fs.realpathSync(HOME)
    return dir.startsWith(HOME + "/") && real !== path.join(home, path.relative(HOME, dir)) ? "its folder is a link" : ""
  } catch (e) { return "its folder is not there" }
}

// the login shell now, as the system has it: $SHELL is the one of the last login
function loginShell() {
  const file = read("getent", ["passwd", String(process.getuid())]).stdout?.trim().split(":")[6] || ""
  return file || "/bin/sh"
}

// the file of a shell that can be one's login shell: there, and in /etc/shells
function fileOf(shell) {
  let lines = []
  try { lines = fs.readFileSync(SYSROOT + "/etc/shells", "utf8").split("\n").map(l => l.trim()) } catch (e) {}
  const files = lines.filter(l => l.startsWith("/") && path.basename(l) === shell).filter(l => {
    try { fs.accessSync(SYSROOT + l, fs.constants.X_OK); return true } catch (e) { return false }
  })
  return files.find(f => f.startsWith("/usr/bin/")) || files[0] || ""
}

export function survey() {
  const all = [...new Set([...NAGIS, "fish", "bash"])]
  return { now: path.basename(loginShell()), rc: zshrc(), missing: new Set(read("pacman", ["-T", ...all]).stdout.split("\n").filter(Boolean)) }
}

function status() {
  const now = path.basename(loginShell()), { kind } = zshrc(), file = tilde(ZSHRC)
  const config = now !== "zsh" ? "" : { nagi: ", with Nagi's config", cachyos: ", with CachyOS's config", own: ", with your own " + file }[kind] || ", without a " + file
  const later = process.env.SHELL && path.basename(process.env.SHELL) !== now ? " (from the next login)" : ""
  say(nameOf(now) + config + later)
}

// ── the step ────────────────────────────────────────────────────────────

export function step(world) {
  const { now, rc } = world, tag = shell => now === shell ? "in use" : ""
  const options = [
    { id: "zsh", name: "Zsh", about: "Nagi's: red prompt, suggestions, colored commands", tag: tag("zsh") || "suggested" },
    { id: "fish", name: "Fish", about: "As it comes", tag: tag("fish") },
    { id: "bash", name: "Bash", about: "As it comes", tag: tag("bash") },
    ...(NAMES[now] ? [] : [{ id: now, name: nameOf(now), about: "The one you have, as it is", tag: "in use" }]),
  ]
  const file = tilde(ZSHRC), whose = rc.kind === "cachyos" ? "CachyOS's" : "Yours"
  const more = { id: "zshrc", about: "There is a " + file + " already.",
    options: () => [{ id: "keep", name: "Keep mine", about: whose + " stays as it is" },
      { id: "nagi", name: "Use Nagi's", about: rc.keep ? "Not written, " + rc.keep + ": it shows the line to add" : "Yours is saved beside it" }],
    start: () => "keep" }
  return { id: "shell", label: "Shell", about: "Runs what you type in a terminal", options: () => options, start: () => now,
    answer: said => nameOf(said.shell) + (said.shell !== "zsh" ? "" : nagis(world, said) ? ", Nagi's" : ", with your " + file),
    more: said => said.shell === "zsh" && ["own", "cachyos"].includes(rc.kind) ? more : null }
}

// with Nagi's config, now or already
const nagis = ({ rc }, said) => said.shell === "zsh" && (["none", "empty", "nagi"].includes(rc.kind) || said.zshrc === "nagi")

// ── what will be done ───────────────────────────────────────────────────

// install: the packages; file: "write", "replace" (after a copy) or "show" (a link: the line to add); shell: the new one
function plan(world, said) {
  const mine = nagis(world, said), { now, rc } = world, change = said.shell !== now
  return { install: change || mine ? (mine ? NAGIS : PACKAGES[said.shell] || []).filter(p => world.missing.has(p)) : [],
    file: !mine || rc.kind === "nagi" ? "" : rc.keep ? "show" : ["own", "cachyos"].includes(rc.kind) ? "replace" : "write",
    shell: change ? said.shell : "" }
}

// what changes, and the change of the login shell
export function describe(world, said) {
  const todo = plan(world, said), { install: packages, file, shell } = todo, rc = tilde(ZSHRC)
  const parts = [...(packages.length ? ["+ install " + packages.join(", ")] : []),
    ...(file ? [{ write: "writes " + rc, replace: "saves your " + rc + " and writes Nagi's", show: "shows the line for your " + rc }[file]] : []), ...(shell ? ["new login shell"] : [])]
  return { todo, parts, change: shell ? "login shell: " + nameOf(world.now) + " → " + nameOf(shell) : "" }
}

function summary(world, said) {
  const { todo: { install: packages, file, shell }, parts, change } = describe(world, said), n = packages.length
  if (!parts.length) return { changes: {}, nothing: "Nothing to change." }
  const total = size => [...(n ? [count(n, "package") + (size ? ", " + size : "")] : []), ...(change ? [change] : [])].join(" · ")
  const detail = shell ? "It asks for your password; the change is for your next login" : ""
  return { changes: { shell: parts }, total: total() || (file === "show" ? "Nothing is written" : "One file"), detail, yes: n ? "Install" : file === "show" && !shell ? "Show it" : "Set",
    ...(n ? { later: async signal => ({ total: total((await weigh(packages, signal)).down), detail }) } : {}) }
}

// ── doing it ────────────────────────────────────────────────────────────

// → where the old one went, "" when there was nothing in it
function writeZshrc(replace) {
  let mode = 0o644, copy = ""
  if (replace) {
    const stat = fs.lstatSync(ZSHRC)
    // it changed while the packages came
    if (!stat.isFile()) throw new Error("it is no longer a file")
    mode = stat.mode & 0o777
    const d = new Date(), two = n => String(n).padStart(2, "0")
    const base = ZSHRC + ".backup-" + [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join("-") + "-" + two(d.getHours()) + two(d.getMinutes())
    for (let i = 1; !copy; i++) {
      const to = base + (i > 1 ? "-" + i : "")
      try { fs.copyFileSync(ZSHRC, to, fs.constants.COPYFILE_EXCL); copy = to } catch (e) { if (e.code !== "EEXIST") throw e }
    }
  } else {
    const now = zshrc()
    if (!["none", "empty"].includes(now.kind) || now.keep) throw new Error("somebody else wrote it meanwhile")
  }
  const tmp = ZSHRC + ".nagi-" + process.pid
  try {
    fs.writeFileSync(tmp, FILE, { mode, flag: "wx" })
    fs.renameSync(tmp, ZSHRC)
  } finally { fs.rmSync(tmp, { force: true }) }
  return copy
}

// → "" or why not. chsh asks for the password itself; Ctrl+C there ends chsh, not this.
// ticket: sudo has the password from the packages a moment ago (nagi welcome): root's chsh asks for none. It
// names this user, and `file` is one of /etc/shells (root's chsh would take any). Without the ticket: as above
function changeShell(shell, ticket) {
  const file = fileOf(shell)
  if (!file) return nameOf(shell) + " is not in /etc/shells"
  if (ticket && spawnSync("sudo", ["-n", "chsh", "-s", file, os.userInfo().username], { stdio: "ignore" }).status === 0 && path.basename(loginShell()) === shell) return ""
  const tty = spawnSync("stty", ["-g"], { stdio: ["inherit", "pipe", "ignore"], encoding: "utf8" }).stdout?.trim()
  const ignore = () => {}
  process.on("SIGINT", ignore)
  try {
    say("  Your password, to make " + nameOf(shell) + " your login shell (chsh):")
    const r = spawnSync("chsh", ["-s", file], { stdio: "inherit" })
    // a password prompt that was cut leaves the terminal without echo
    if (tty) spawnSync("stty", [tty], { stdio: ["inherit", "ignore", "ignore"] })
    if (r.status === null || r.status >= 128) return "cancelled"
    if (r.status !== 0 || path.basename(loginShell()) !== shell) return "chsh said no"
    return ""
  } finally { process.off("SIGINT", ignore) }
}

// after the packages came (`got`): ~/.zshrc and the login shell → { row, for the result; notes; failed; line: show it }
export function settle(world, todo, said, answer, got, ticket) {
  const rc = tilde(ZSHRC)
  const good = [], bad = [], notes = []
  const came = todo.install.filter(got.ok)
  if (came.length) good.push("installed " + came.join(", "))
  for (const p of todo.install) if (!got.ok(p)) bad.push(p + ": " + got.why(p))
  // without the shell itself nothing else is done
  const there = !todo.install.includes(said.shell) || got.ok(said.shell)
  if (there && todo.file && todo.file !== "show") {
    try {
      const copy = writeZshrc(todo.file === "replace")
      good.push("wrote " + rc)
      if (copy) notes.push("Your " + rc + " is now " + tilde(copy))
    } catch (e) { bad.push(rc + " is as it was: " + clean(e.message)) }
  }
  if (todo.shell) {
    if (todo.install.length) say("")
    const why = there ? changeShell(todo.shell, ticket) : nameOf(todo.shell) + " is not installed"
    if (why) bad.push(why, nameOf(world.now) + " stays your login shell")
    else {
      good.push("new login shell")
      notes.push("Your terminals open it from your next login" + (said.shell === "zsh" ? "; to try it now: zsh" : ""))
    }
  }
  const parts = [...good, ...bad]
  return { row: { mark: bad.length ? "✗" : "✓", style: bad.length ? RED : "", label: "Shell", answer, parts, dim: !parts.length }, notes, failed: bad.length > 0, line: there && todo.file === "show" }
}

// a ~/.zshrc that isn't written: what to add to it
export function showLine(world) {
  say("")
  for (const l of wrap(tilde(ZSHRC) + " was not changed: " + world.rc.keep + ". Add this line to it, near the top:", columns() - 4)) show([["  " + l]])
  say("")
  // whole, to be copied
  say(LINE)
}

function apply(world, said, answer) {
  const todo = plan(world, said)
  const some = todo.install.length > 0 || !!todo.shell
  say("")
  if (some) {
    title(TITLE.join(" › "))
    say("")
  }
  const got = install("nagi login-shell setup", { repos: todo.install, aur: [] })
  const { row, notes, failed, line } = settle(world, todo, said, answer, got)
  if (some) rule()
  const column = answerColumn(["Shell"])
  finale(TITLE.join(" › "), some, () => {
    ending(!failed)
    for (const l of stepLines({ ...row, dim: false }, { column, at: partsColumn([answer], column, columns()), columns: columns() })) show(l)
    if (notes.length) say("")
    for (const n of notes) for (const l of wrap(n, columns() - 4)) show([["  "], [l, DIM]])
    if (line) showLine(world)
    if (failed) {
      say("")
      show([["  Try again: nagi login-shell setup"]])
      if (got.log) show([["  Log: " + got.log, DIM]])
    }
  })
  return failed ? 1 : 0
}

// who may run it, and where
export function allowed() {
  if (process.getuid() === 0) throw new Stop(1, "run it as yourself: root's shell is never changed")
  // the nested session keeps the real HOME: its tests bring one of their own
  if (process.env.NAGI_NESTED === "1" && path.resolve(HOME) === os.userInfo().homedir) throw new Stop(1, "nested: refused, HOME is the real one")
}

async function setup() {
  allowed()
  if (!interactive()) throw new Stop(1, "it asks in a terminal: nagi login-shell setup --terminal")
  guard()
  const world = survey(), asked = step(world)
  const { status, answers } = await runSteps({ title: TITLE, steps: [asked], summary: said => summary(world, said) })
  if (status === "cancelled") throw new Stop(CANCELLED)
  if (status === "nothing") {
    say("Nothing to change.")
    return process.env.NAGI_HELD ? CANCELLED : 0
  }
  return apply(world, answers, asked.answer(answers))
}

if (isCommand(import.meta.url)) await main(async () => {
  const words = process.argv.slice(2)
  if (!words.length) status()
  else if (words.length === 1 && words[0] === "setup") process.exitCode = await setup()
  else throw new Stop(1, "usage: nagi login-shell [setup [--terminal]]")
})
