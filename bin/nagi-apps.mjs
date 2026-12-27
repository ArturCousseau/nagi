#!/usr/bin/env node
// nagi apps setup | list [--json]: the default apps Nagi offers (default/nagi/apps.json), chosen in the
// terminal, one screen for each type. docs/agents/system.md, "nagi apps".
//
// Nothing changes before the one question at the end. Then bin/nagi-packages installs, `nagi default-app
// set` makes the defaults (only of what is installed), and a dock nobody changed gets the terminal, the
// browser and the file manager in use. Never removes an app.
//
// Exit: 0 done, 1 something failed, 130 cancelled. Tests: NAGI_FAKE_ANSWERS, NAGI_APP_DIRS.
import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { appList, desktopEntries } from "./nagi-apps-lib.mjs"

const ROOT = process.env.NAGI_PATH || path.dirname(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))))
const HOME = process.env.HOME || ""
const CONFIG = process.env.NAGI_CONFIG_DIR || path.join(process.env.XDG_CONFIG_HOME || path.join(HOME, ".config"), "nagi")
const STATE = process.env.NAGI_STATE_DIR || path.join(process.env.XDG_STATE_HOME || path.join(HOME, ".local/state"), "nagi")
const NAGI = path.join(ROOT, "bin/nagi")
const PACKAGES = path.join(ROOT, "bin/nagi-packages")
const CANCELLED = 130
const DOCK_TYPES = ["terminal", "browser", "files"]

class Stop extends Error {
  constructor(status, message) { super(message || ""); this.status = status }
}
const say = line => console.log(line)
const tty = process.stdout.isTTY && !process.env.NO_COLOR
const bold = t => tty ? "\x1b[1m" + t + "\x1b[0m" : t
const red = t => tty ? "\x1b[1;31m" + t + "\x1b[0m" : t
const read = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8", input: "", maxBuffer: 1 << 26 })
const nagi = (...args) => read(NAGI, args)
const count = (n, noun) => n + " " + noun + (n === 1 ? "" : "s")

// ── what there is ───────────────────────────────────────────────────────

// the list, with each app's state: installed, where it comes from, why it can't be had; and each
// type's app in use
function survey() {
  const { types, apps } = appList(ROOT)
  const entries = new Map(desktopEntries().map(e => [e.id, e]))
  const using = JSON.parse(nagi("default-app", "_all").stdout)
  const repos = new Set(read("pacman", ["-Sl"]).stdout.split("\n").map(l => l.split(" ")[1]))
  const helper = ["yay", "paru"].some(h => read("sh", ["-c", "command -v " + h]).status === 0)
  for (const a of apps) {
    a.installed = entries.has(a.desktop)
    a.from = a.source === "repos" && (repos.has(a.package) || !a.aur) ? "repos" : "aur"
    a.unavailable = a.installed ? ""
      : a.from === "aur" ? helper ? "" : "from the AUR, which needs yay or paru: nagi install package yay"
      : repos.has(a.package) ? "" : "not in the repositories (nagi update gets the package lists)"
  }
  for (const t of types) {
    t.apps = apps.filter(a => a.type === t.id)
    const id = using[t.id]
    // one that was removed is none
    t.current = entries.has(id) ? { desktop: id, name: t.apps.find(a => a.desktop === id)?.name || entries.get(id).name } : null
  }
  const type = id => types.find(t => t.id === id)
  const browsers = [...entries.values()].filter(e => e.mime.some(m => /^x-scheme-handler\/https?$/.test(m))).length
  // Chromium itself, or one of the list based on it: what `nagi launch webapp` finds
  const webapps = apps.some(a => a.chromium && a.installed)
  return { types, type, browsers, webapps }
}

function list(json) {
  const { types } = survey()
  if (json) {
    return say(JSON.stringify(types.map(t => ({ id: t.id, label: t.label, required: !!t.required, default: t.current,
      apps: t.apps.map(a => ({ name: a.name, package: a.package, source: a.from, desktop: a.desktop, about: a.about, installed: a.installed,
        default: t.current?.desktop === a.desktop, suggested: !!a.suggested, required: !!a.required, unavailable: a.unavailable || null })) }))))
  }
  for (const t of types) {
    say(bold(t.label) + "  " + (t.current ? t.current.name : "no default"))
    for (const a of t.apps) {
      const state = t.current?.desktop === a.desktop ? "default" : a.installed ? "installed" : a.unavailable ? "unavailable" : ""
      say("  " + [a.name.padEnd(18), a.package.padEnd(18), origin(a).padEnd(12), state].join("  ").trimEnd())
    }
  }
}

const origin = a => a.from === "aur" ? "AUR" : "repositories"

// ── the screens ─────────────────────────────────────────────────────────

const BACK = Symbol("back")
const clean = t => t.replace(/[\u0000-\u001f\u007f-\u009f]/g, "")

function ui(fn, args, input) {
  const r = spawnSync("bash", [path.join(ROOT, "bin/nagi-ui.sh"), "ui_" + fn, ...args],
    { stdio: [input === undefined ? "inherit" : "pipe", "pipe", "inherit"], input, encoding: "utf8" })
  if (r.error || r.status === null) throw new Stop(CANCELLED)
  return r
}

// rows: { id, name, about, app }. → the ids chosen, or BACK (Esc, but on the first screen: cancelled)
function screen({ title, rows, at = [], first, many, note }) {
  const wide = Math.max(12, ...rows.filter(r => r.app).map(r => clean(r.name).length))
  const line = r => {
    const a = r.app
    // a row that is no app ("Keep current (…)") has the place of the other columns for its name
    const text = a ? [clean(r.name).padEnd(wide), origin(a).padEnd(12), (a.installed ? "installed" : a.unavailable ? "unavailable" : "").padEnd(11), r.about].join("  ")
      : clean(r.name).padEnd(wide + 27) + "  " + r.about
    return [r.id, clean(r.name), a?.unavailable || (many && a?.installed) ? "\x1b[2m" + text + "\x1b[0m" : text].join("\t")
  }
  const pos = at.map(id => rows.findIndex(r => r.id === id) + 1).filter(n => n > 0)
  const go = many ? [...pos.map(n => "pos(" + n + ")+select"), "pos(1)"].join("+") : "pos(" + (pos[0] || 1) + ")"
  const r = ui("pick", ["凪  Setup › " + title, "choose", many ? "--name=2" : "--one", "--esc=" + (first ? "cancel" : "back"),
    "--few=" + (many ? "Mark the ones to add with tab" : "Choose one"), "--delimiter=\t", "--with-nth=3", "--expect=esc", "--bind=load:" + go,
    ...(note ? ["--header=" + note] : [])],
  rows.map(line).join("\n") + "\n")
  if (r.status !== 0) throw new Stop(r.status)
  const [key, ...picked] = r.stdout.replace(/\n$/, "").split("\n")
  if (key === "esc") {
    if (first) throw new Stop(CANCELLED)
    return BACK
  }
  return picked.map(l => l.split("\t")[0])
}

// ── the choices ─────────────────────────────────────────────────────────

const row = a => ({ id: a.desktop, name: a.name, about: a.unavailable ? "Can't be installed here" : a.about, app: a })

// the screens there are, given what was chosen so far
function steps(world, said) {
  const out = []
  for (const t of world.types) {
    out.push(t.id)
    if (t.id === "terminal" && terminals(world, said).length > 1) out.push("terminal-default")
    if (t.id === "browser" && offersWebapps(world, said)) out.push("webapps")
  }
  return out
}

// what may be the default terminal: the ones installed or about to be, and the one in use
function terminals(world, said) {
  const t = world.type("terminal")
  const out = t.apps.filter(a => a.required || a.installed || said.terminals.includes(a.desktop)).map(row)
  if (t.current && !out.some(r => r.id === t.current.desktop)) out.unshift({ id: t.current.desktop, name: t.current.name, about: "In use now" })
  return out
}

const chosen = (world, said, type) => world.type(type).apps.find(a => a.desktop === said[type])
const offersWebapps = (world, said) => {
  const b = chosen(world, said, "browser")
  return !!b && !b.chromium && !world.webapps
}

function ask(world, step, said, first) {
  const title = (label, type) => label + "   " + (world.types.findIndex(t => t.id === type) + 1) + " of " + world.types.length
  if (step === "terminal") {
    const t = world.type("terminal")
    for (let note = ""; ;) {
      const got = screen({ title: title("Terminal", "terminal"), first, many: true, at: said.terminals, note,
        rows: t.apps.map(a => a.required ? { ...row(a), about: "Always installed" } : row(a)) })
      if (got === BACK) return BACK
      const bad = t.apps.find(a => a.unavailable && got.includes(a.desktop))
      if (bad) { note = bad.name + ": " + bad.unavailable; continue }
      said.terminals = got.filter(id => !t.apps.find(a => a.desktop === id).required)
      const can = terminals(world, said).map(r => r.id)
      if (!can.includes(said.terminal)) said.terminal = [t.current?.desktop, ...can].find(id => can.includes(id))
      return
    }
  }
  if (step === "terminal-default") {
    const got = screen({ title: title("Terminal › Default", "terminal"), rows: terminals(world, said), at: [said.terminal] })
    if (got === BACK) return BACK
    said.terminal = got[0]
    return
  }
  if (step === "webapps") {
    const c = world.type("browser").apps.find(a => a.desktop === "chromium.desktop")
    const name = chosen(world, said, "browser").name
    const got = screen({ title: title("Browser › Web Apps", "browser"), at: [said.webapps === false ? "no" : "yes"],
      note: c.unavailable ? "Chromium: " + c.unavailable : "Web apps need a browser based on Chromium, and " + name + " isn't one.",
      rows: [...(c.unavailable ? [] : [{ id: "yes", name: "Install Chromium too", about: "Only for web apps: " + name + " is the default" }]),
        { id: "no", name: "No web apps", about: "Chromium can be installed later" }] })
    if (got === BACK) return BACK
    said.webapps = got[0] === "yes"
    return
  }
  const t = world.type(step)
  const rows = []
  if (t.current) rows.push({ id: "keep", name: "Keep current (" + t.current.name + ")", about: "Nothing changes" })
  rows.push(...t.apps.filter(a => a.desktop !== t.current?.desktop).map(row))
  if (!t.required || world.browsers) rows.push({ id: "none", name: "None", about: "Installs nothing, sets nothing" })
  const start = said[step] || (t.current ? "keep" : t.apps.find(a => a.suggested).desktop)
  for (let note = "", at = start; ;) {
    const got = screen({ title: title(t.label, step), rows, at: [at], note })
    if (got === BACK) return BACK
    const app = t.apps.find(a => a.desktop === got[0])
    if (app?.unavailable) { note = app.name + ": " + app.unavailable; at = app.desktop; continue }
    said[step] = got[0]
    return
  }
}

// ── what will be done ───────────────────────────────────────────────────

function plan(world, said) {
  const install = [], defaults = []
  const want = (a, why) => { if (!a.installed && !install.some(i => i.app === a)) install.push({ app: a, why }) }
  const needs = []
  for (const t of world.types) {
    const apps = t.id === "terminal" ? t.apps.filter(a => a.required || said.terminals.includes(a.desktop)) : [chosen(world, said, t.id)].filter(Boolean)
    apps.forEach(a => { want(a); needs.push(...(a.needs || [])) })
    const id = t.id === "terminal" ? said.terminal : apps[0]?.desktop
    if (id && id !== t.current?.desktop) defaults.push({ type: t, id, name: t.apps.find(a => a.desktop === id)?.name || id })
  }
  if (said.webapps && offersWebapps(world, said)) want(world.type("browser").apps.find(a => a.desktop === "chromium.desktop"), "only for web apps")
  const missing = needs.length ? read("pacman", ["-T", ...needs]).stdout.split("\n").filter(Boolean) : []
  const repos = install.filter(i => i.app.from === "repos").map(i => i.app.package).concat(missing)
  const aur = install.filter(i => i.app.from === "aur").map(i => i.app.package)
  return { install, missing, defaults, repos, aur }
}

function summary(world, todo) {
  if (tty) process.stdout.write("\x1b[H\x1b[2J")
  say(bold("凪  Setup › Summary") + "\n")
  if (todo.repos.length + todo.aur.length) {
    say("  Installs")
    for (const { app, why } of todo.install) say("    " + [app.name.padEnd(18), origin(app).padEnd(12), why || ""].join("  ").trimEnd())
    for (const n of todo.missing) say("    " + [n.padEnd(18), "repositories", "needed by it"].join("  "))
    const cost = todo.repos.length ? read(PACKAGES, ["_plan", ...todo.repos]).stdout.trim() : ""
    if (cost) say("    " + cost + (todo.aur.length ? ", and what is built from the AUR" : ""))
    say("")
  }
  if (todo.defaults.length) {
    say("  Becomes the default")
    for (const d of todo.defaults) say("    " + d.type.label.padEnd(18) + "  " + d.name)
    say("")
  }
  const kept = world.types.filter(t => t.current && !todo.defaults.some(d => d.type === t))
  if (kept.length) {
    say("  Stays the default")
    for (const t of kept) say("    " + t.label.padEnd(18) + "  " + t.current.name)
    say("")
  }
  const n = todo.repos.length + todo.aur.length
  const question = n ? "Install " + count(n, "package") + (todo.defaults.length ? " and set " + count(todo.defaults.length, "default") : "") + "?"
    : "Set " + count(todo.defaults.length, "default") + "?"
  return ui("confirm", ["--back", question, n ? "Install" : "Set", "Back"]).status
}

// ── doing it ────────────────────────────────────────────────────────────

function apply(world, todo) {
  let failed = false
  if (todo.repos.length + todo.aur.length) {
    const r = spawnSync(PACKAGES, ["_install", ...todo.repos, ...(todo.aur.length ? ["--", ...todo.aur] : [])], { stdio: "inherit" })
    if (r.status === null || r.status === CANCELLED) throw new Stop(CANCELLED)
    // no password: it said so, and nothing at all is changed
    if (r.status === 4) throw new Stop(1)
    failed = r.status !== 0
  }
  const there = new Set(desktopEntries().map(e => e.id))
  const done = [], not = []
  for (const d of todo.defaults) {
    if (!there.has(d.id)) { not.push([d, d.name + " is not installed"]); continue }
    const r = nagi("default-app", "set", d.type.id, d.id)
    if (r.status === 0) done.push(d)
    else not.push([d, r.stderr.trim().split("\n").pop().replace(/^nagi: /, "")])
    // what it says of the Open and Save dialogs
    for (const l of (r.stdout + (r.status === 0 ? r.stderr : "")).split("\n")) if (l.includes("Open and Save dialogs")) d.note = l.replace(/^nagi: /, "")
  }
  say("")
  if (done.length) {
    say(bold("Default apps"))
    for (const d of done) { say("    " + d.type.label.padEnd(18) + "  " + d.name); if (d.note) say("      " + d.note) }
  }
  if (not.length) {
    say(red("Not the default"))
    for (const [d, why] of not) say("    " + d.type.label.padEnd(18) + "  " + why + "; " + (d.type.current ? d.type.current.name + " stays" : "none is set"))
  }
  const pins = done.some(d => DOCK_TYPES.includes(d.type.id)) ? dock(world, done, there) : null
  if (pins) say("Dock: " + pins)
  return failed || not.length ? 1 : 0
}

// a dock nobody changed gets the terminal, browser and file manager in use; its pins, or the ones a
// former setup put there, are what tells. → what is pinned now, or null
function dock(world, done, there) {
  const parse = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")) } catch (e) { return e.code === "ENOENT" ? null : undefined } }
  const file = path.join(CONFIG, "dock.json"), mark = path.join(STATE, "apps-setup.json")
  const user = parse(file), same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  if (user === undefined || (user && (typeof user !== "object" || Array.isArray(user)))) return null
  const base = parse(path.join(ROOT, "default/nagi/dock.json")).pinned
  const now = user?.pinned ?? base
  if (!same(now, base) && !same(now, parse(mark)?.dock)) return null
  const ids = DOCK_TYPES.map(k => done.find(d => d.type.id === k)?.id || world.type(k).current?.desktop).filter(id => id && there.has(id))
  const pins = ids.map(id => id.replace(/\.desktop$/, ""))
  if (same(pins, now)) return null
  write(mark, { ...(parse(mark) || {}), dock: pins })
  write(file, { ...(user || {}), pinned: pins })
  return ids.map(id => desktopEntries().find(e => e.id === id).name).join(", ")
}

function write(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  // a link (a dotfiles repo's) stays one
  const to = fs.existsSync(file) ? fs.realpathSync(file) : file
  fs.writeFileSync(to + ".tmp", JSON.stringify(value, null, 2) + "\n")
  fs.renameSync(to + ".tmp", to)
}

function setup() {
  if (!process.env.NAGI_FAKE_ANSWERS && !(process.stdin.isTTY && process.stdout.isTTY)) throw new Stop(1, "it asks in a terminal: nagi apps setup --terminal")
  const guard = spawnSync("bash", ["-c", '. "$1"; ui_nested_guard && ui_need fzf gum pacman', "bash", path.join(ROOT, "bin/nagi-ui.sh")], { stdio: ["ignore", "inherit", "inherit"] })
  if (guard.status !== 0) throw new Stop(1)
  const world = survey()
  const said = { terminals: [] }
  for (let step = "terminal"; ;) {
    if (step !== "summary") {
      const back = ask(world, step, said, step === "terminal") === BACK
      const all = [...steps(world, said), "summary"]
      step = all[all.indexOf(step) + (back ? -1 : 1)]
      continue
    }
    const todo = plan(world, said)
    if (!todo.repos.length && !todo.aur.length && !todo.defaults.length) {
      say("Nothing to change.")
      return 0
    }
    const answer = summary(world, todo)
    if (answer === 0) return apply(world, todo)
    if (answer !== 2) throw new Stop(answer)
    step = steps(world, said).pop()
  }
}

try {
  const [verb, ...rest] = process.argv.slice(2)
  if (verb === "setup" && !rest.length) process.exitCode = setup()
  else if (verb === "list" && (!rest.length || (rest.length === 1 && rest[0] === "--json"))) list(rest.length === 1)
  else throw new Stop(1, "usage: nagi apps setup [--terminal] | list [--json]")
} catch (e) {
  if (!(e instanceof Stop)) throw e
  if (e.status === CANCELLED) say("Cancelled.")
  else if (e.message) console.error("nagi: " + e.message)
  process.exitCode = e.status
}
