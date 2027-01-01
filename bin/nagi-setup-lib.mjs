// What the terminal setups share (nagi apps setup, nagi login-shell setup, nagi welcome): the lines they print, installing
// with bin/nagi-packages, how they end. The questions are bin/nagi-steps.mjs. docs/agents/system.md.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFile, spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { BOLD, DIM, RED, clean, colored, logoFits, logoLines, paint } from "./nagi-look.mjs"

export const ROOT = process.env.NAGI_PATH || path.dirname(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))))
export const PACKAGES = path.join(ROOT, "bin/nagi-packages")
export const CANCELLED = 130
// the window was closed
export const GONE = 129

export class Stop extends Error {
  constructor(status, message) { super(message || ""); this.status = status }
}
// what is printed while `finale` collects it
let held = null
export const say = line => { if (held) held.push(...line.split("\n")); else console.log(line) }
export const columns = () => process.stdout.columns || 80
// a line of [text, style] pieces
export const show = line => say(paint(line, Infinity, colored(process.stdout)).out.trimEnd())
export const read = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8", input: "", maxBuffer: 1 << 26 })
export const count = (n, noun) => n + " " + noun + (n === 1 ? "" : "s")
export const title = text => show([["  "], [(process.stdout.isTTY ? "凪  " : "") + text, BOLD]])
// between what the tools print and the result
export function rule() {
  say("")
  show([["  "], ["─".repeat(Math.max(1, columns() - 4)), DIM]])
  say("")
}

// how every action ends, in a terminal: the same line in all of them (the bash ones: ui_end in nagi-ui.sh)
export function ending(ok, some = true) {
  if (!process.stdout.isTTY) return
  show([["  "], ok ? ["✓ Done.", BOLD] : ["✗ " + (some ? "Done, but not all of it." : "It failed."), RED]])
  say("")
}

// the last page: what f prints, with the logo over it when the window has room for both, else the title,
// unless it is there already, over what the tools printed (titled)
export function finale(text, titled, f) {
  held = []
  let result
  const lines = held
  try { result = f() } finally { held = null }
  // the blank line over the logo, and the two lines of "Press any key"
  const logo = process.stdout.isTTY && logoFits(lines.length + 4, columns(), process.stdout.rows || 24)
  if (logo) {
    for (const l of logoLines()) show(l)
    say("")
  } else if (!titled) {
    title(text)
    say("")
  }
  for (const l of lines) say(l)
  return result
}

// only where the tools are the test's, in a nested session; and with pacman
export function guard() {
  const r = spawnSync("bash", ["-c", '. "$1"; ui_nested_guard && ui_need pacman', "bash", path.join(ROOT, "bin/nagi-ui.sh")], { stdio: ["ignore", "inherit", "inherit"] })
  if (r.status !== 0) throw new Stop(1)
}

// what these packages bring and weigh: { deps: "12 dependencies", down: "80 MiB", disk: "240 MiB" }, each only
// when pacman can tell
export async function weigh(repos, signal) {
  const said = await new Promise(done => execFile(PACKAGES, ["_plan", ...repos], { signal }, (e, text) => done(e ? "" : text.trim())))
  const [, deps, down, disk] = /^(?:(.*) · )?download (.*) · on disk (.*)$/.exec(said) || []
  return { deps, down, disk }
}

// who: the command, for the log and to say how to try again. todo: { repos, aur }, names
// → { ok(name), why(name), log }: what came of each package
export function install(who, todo) {
  const none = { ok: () => true, why: () => "", log: "" }
  if (!todo.repos.length && !todo.aur.length) return none
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nagi-setup-")), report = path.join(dir, "report")
  try {
    const r = spawnSync(PACKAGES, ["_install", report, ...todo.repos, ...(todo.aur.length ? ["--", ...todo.aur] : [])], { stdio: "inherit", env: { ...process.env, NAGI_SETUP: who } })
    if (r.status === null || r.status === CANCELLED) throw new Stop(CANCELLED)
    if (r.status === GONE) throw new Stop(GONE)
    // no password: it said so, and nothing at all is changed
    if (r.status === 4) throw new Stop(1)
    let text = ""
    try { text = fs.readFileSync(report, "utf8") } catch (e) {}
    const lines = text.split("\n").map(l => /^(\S+) (\S+) ?(.*)$/.exec(l)).filter(Boolean)
    const of = (what, name) => lines.find(l => l[1] === what && l[2] === name)
    return { ok: name => !!of("ok", name), why: name => clean(of("failed", name)?.[3]) || "not installed", log: lines.find(l => l[1] === "log")?.slice(2).filter(Boolean).join(" ") || "" }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// this file is the command, not a part of another one (nagi welcome)
export const isCommand = url => fs.realpathSync(process.argv[1]) === fileURLToPath(url)

export async function main(run) {
  try {
    await run()
  } catch (e) {
    if (!(e instanceof Stop)) throw e
    if (e.status === CANCELLED) say("Cancelled.")
    else if (e.message) console.error("nagi: " + e.message)
    process.exitCode = e.status
  }
}
