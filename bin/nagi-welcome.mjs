#!/usr/bin/env node
// nagi welcome: the first login. One screen of steps: the default apps (bin/nagi-apps.mjs) and the terminal's
// shell (bin/nagi-login-shell.mjs), one summary, one install, one password. docs/agents/system.md, "nagi welcome".
//
// It opens by itself once, after a new installation: install.sh leaves $NAGI_STATE_DIR/first-login, and
// `nagi welcome _first` (default/hypr/autostart.lua) opens the window while that file is there. The file goes when
// the person decides: at the end, "Later", or the window closed (`nagi welcome _closed` tells that from a
// session that ends, which leaves it for the next login).
//
// Exit: 0 done, 1 something failed, 129 the window was closed, 130 later.
import fs from "node:fs"
import path from "node:path"
import { execFile, spawn, spawnSync } from "node:child_process"
import * as apps from "./nagi-apps.mjs"
import * as shell from "./nagi-login-shell.mjs"
import { BOLD, DIM, interactive, pad, width } from "./nagi-look.mjs"
import { runSteps } from "./nagi-steps.mjs"
import { CANCELLED, GONE, ROOT, Stop, count, ending, finale, guard, install, main, read, rule, say, show, title } from "./nagi-setup-lib.mjs"

const STATE = process.env.NAGI_STATE_DIR || path.join(process.env.XDG_STATE_HOME || path.join(process.env.HOME || "", ".local/state"), "nagi")
const MARK = path.join(STATE, "first-login")
const NAGI = path.join(ROOT, "bin/nagi")
const TITLE = "Welcome to Nagi"
const AGAIN = "nagi welcome, or Settings › Default apps"
// the first keys to know, by the id of their shortcut: the keys themselves are read, never written here
const KEYS = [["launcher", "Find and open anything"], ["nagi-menu", "The 凪 menu: install, update, settings"], ["terminal", "Terminal"], ["window.close", "Close the window"]]

// the steps are 9 and they are one: what each of the two knows, what it will do, and doing it
function survey() { return { apps: apps.survey(), shell: shell.survey() } }

function plan(world, said) {
  const a = apps.describe(world.apps, said), s = shell.describe(world.shell, said)
  const todo = { repos: [...new Set([...a.todo.repos, ...s.todo.install])], aur: a.todo.aur }
  // chsh takes the password sudo has; with no package there is no sudo, and it asks for it itself: once, both ways
  const password = todo.repos.length || todo.aur.length || s.change ? ["your password, once"] : []
  const file = s.todo.file && !s.change ? [s.todo.file === "show" ? "a line for your ~/.zshrc" : "one file"] : []
  return { apps: a.todo, shell: s.todo, todo, changes: { ...a.changes, shell: s.parts }, total: [...a.total, ...(s.change ? [s.change] : []), ...file], detail: [...a.detail, ...password] }
}

// full, or what NetworkManager can't tell: the download will
const online = signal => new Promise(done =>
  execFile("bash", ["-c", '. "$1"; online', "bash", path.join(ROOT, "install/hardware.sh")], { signal, env: { ...process.env, SYSROOT: "" } }, e => done(!e)))

function keys() {
  let list = []
  try { list = JSON.parse(read(NAGI, ["keys", "list", "--json"]).stdout) } catch (e) {}
  return KEYS.map(([id, does]) => {
    const row = list.find(r => r.id === id && r.enabled && r.keys)
    return row ? [Array.from(row.caps).join(" + ").replace("↵", "Return"), does] : null
  }).filter(Boolean)
}

function first(world) {
  return ["Choose your apps and your terminal's shell: " + count(world.steps.length, "short step") + ".", "Nothing is installed before you confirm, and you can change it all later."]
}

function noNetwork() {
  const said = keyOf("panel.network")
  return ["There is no network, and the packages come from the internet.",
    "Click the network icon on the bar, at the top right of the screen" + (said ? " (or " + said + ")" : "") + ", and choose your Wi-Fi. A cable just works.",
    "It goes on by itself once there is a connection. Your answers stay."]
}
const keyOf = id => (/^Opens with (.*)$/m.exec(read(NAGI, ["keys", "opens", id]).stdout || "") || [])[1] || ""

function apply(world, answers) {
  const p = plan(world, answers), words = apps.inWords(world.steps, answers)
  const some = p.todo.repos.length + p.todo.aur.length, tools = some > 0 || !!p.shell.shell
  say("")
  if (tools) {
    title(TITLE)
    say("")
  }
  const got = install("nagi welcome", p.todo)
  const a = apps.settle(world.apps, p.apps, answers, words, got)
  const s = shell.settle(world.shell, p.shell, answers, words.shell, got, some > 0)
  if (tools) rule()
  const failed = a.failed || s.failed
  finale(TITLE, tools, () => {
    ending(!failed)
    apps.results([...a.rows, s.row], [...a.notes, ...s.notes])
    if (s.line) shell.showLine(world.shell)
    if (failed) {
      say("")
      show([["  Try again: nagi welcome"]])
      if (got.log) show([["  Log: " + got.log, DIM]])
    }
    toStart()
  })
  return failed ? 1 : 0
}

function toStart() {
  const list = keys(), at = Math.max(...list.map(k => width(k[0])), 0) + 3
  if (!list.length) return
  say("")
  show([["  To start", BOLD]])
  for (const [caps, does] of list) show([["  "], [pad(caps, at), BOLD], [does]])
}

// decided: it doesn't open by itself any more. → it was going to
function decided() {
  try { fs.unlinkSync(MARK); return true } catch (e) { return false }
}

function later() {
  // in its own window, which closes now, or at the first login: the terminal's line would not be seen
  if (decided() || process.env.NAGI_HELD) spawnSync("notify-send", ["-a", "Nagi", TITLE, "When you want it: " + AGAIN + "."], { stdio: "ignore" })
  say("Later: " + AGAIN + ".")
}

// a process of its own finds out why
function closed() {
  spawn(NAGI, ["welcome", "_closed"], { detached: true, stdio: "ignore" }).unref()
  process.exit(GONE)
}

async function welcome() {
  shell.allowed()
  if (!interactive()) throw new Stop(1, "it asks in a terminal: nagi welcome --terminal")
  // the window closed at any moment
  process.once("SIGHUP", closed)
  guard()
  const world = survey()
  world.steps = [...apps.steps(world.apps), shell.step(world.shell)]
  let status, answers
  try {
    ({ status, answers } = await runSteps({ title: [TITLE], steps: world.steps, summary: said => apps.summary(plan(world, said)),
      intro: { text: first(world), yes: "Start", no: "Later" },
      wait: { need: said => { const { todo } = plan(world, said); return todo.repos.length + todo.aur.length > 0 }, checking: "Looking for a network…", text: noNetwork(), ready: online } }))
    if (status === "done") {
      const code = apply(world, answers)
      decided()
      return code
    }
  } catch (e) {
    if (!(e instanceof Stop)) throw e
    // while the packages came
    if (e.status === GONE) closed()
    // Ctrl+C or no password, in the middle: decided too
    later()
    throw e
  }
  if (status === "cancelled") {
    later()
    process.exitCode = CANCELLED
    return CANCELLED
  }
  decided()
  say("Nothing to change.")
  toStart()
  return 0
}

await main(async () => {
  if (process.argv.length > 2) throw new Stop(1, "usage: nagi welcome [--terminal]")
  process.exitCode = await welcome()
})
