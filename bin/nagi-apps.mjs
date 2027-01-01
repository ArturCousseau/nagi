#!/usr/bin/env node
// nagi apps setup | list [--all|--json]: the default apps Nagi offers (default/nagi/apps.json), chosen in
// the terminal, a step for each type (bin/nagi-steps.mjs). docs/agents/system.md, "nagi apps".
//
// Nothing changes before "Install" at the end. Then bin/nagi-packages installs, `nagi default-app
// set` makes the defaults (only of what is installed), and a dock nobody changed gets the terminal, the
// browser and the file manager in use. Never removes an app.
//
// `nagi welcome` asks the same steps, with the shell's: survey, steps, describe and settle are its too.
//
// Exit: 0 done, 1 something failed, 130 cancelled. Tests: NAGI_APP_DIRS.
import fs from "node:fs"
import path from "node:path"
import { CHROMIUM, appList, desktopEntries, handlersOf } from "./nagi-apps-lib.mjs"
import { BOLD, DIM, RED, clean, colored, cut, interactive, pad, paint, width, wrap } from "./nagi-look.mjs"
import { NOTHING, answerColumn, partsColumn, runSteps, stepLines } from "./nagi-steps.mjs"
import { CANCELLED, ROOT, Stop, columns, count, ending, finale, guard, install, isCommand, main, read, rule, say, show, title, weigh } from "./nagi-setup-lib.mjs"

const HOME = process.env.HOME || ""
const CONFIG = process.env.NAGI_CONFIG_DIR || path.join(process.env.XDG_CONFIG_HOME || path.join(HOME, ".config"), "nagi")
const STATE = process.env.NAGI_STATE_DIR || path.join(process.env.XDG_STATE_HOME || path.join(HOME, ".local/state"), "nagi")
const NAGI = path.join(ROOT, "bin/nagi")
const DOCK_TYPES = ["terminal", "browser", "files"]

const TITLE = ["Setup", "Default apps"]
// what each type is for, in its step
const ABOUT = {
  terminal: "Runs commands and text programs",
  browser: "Opens links and web pages",
  files: "Opens your folders",
  editor: "Opens text and code files",
  image: "Opens pictures and photos",
  pdf: "Opens PDF documents",
  video: "Plays videos",
  audio: "Plays music and other sound files",
}

const nagi = (...args) => read(NAGI, args)
const names = apps => apps.map(a => a.name).join(", ")

// ── what there is ───────────────────────────────────────────────────────

// the list, with each app's state: installed, where it comes from, why it can't be had; after each type's,
// the other installed apps that open it (`listed` false: `nagi default-app list` has them too); its app in use
export function survey() {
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
    const listed = apps.filter(a => a.type === t.id).map(a => ({ ...a, listed: true }))
    t.apps = [...listed, ...handlersOf(t.id, [...entries.values()], apps).filter(h => !listed.some(a => a.desktop === h.value))
      .map(h => ({ type: t.id, name: clean(h.label), desktop: h.value, about: clean(h.comment), installed: true, unavailable: "", listed: false, chromium: CHROMIUM.test(h.value) }))]
    const id = using[t.id]
    // one that was removed is none
    t.current = entries.has(id) ? { desktop: id, name: t.apps.find(a => a.desktop === id)?.name || entries.get(id).name } : null
    // a default that doesn't say it opens the type (set by hand)
    if (t.current && !t.apps.some(a => a.desktop === id)) t.apps.push({ type: t.id, ...t.current, about: clean(entries.get(id).comment), installed: true, unavailable: "", listed: false })
  }
  const type = id => types.find(t => t.id === id)
  const browsers = [...entries.values()].filter(e => e.mime.some(m => /^x-scheme-handler\/https?$/.test(m))).length
  // Chromium itself, or one of the list based on it: what `nagi launch webapp` finds
  const webapps = apps.some(a => a.chromium && a.installed)
  const missing = new Set(read("pacman", ["-T", ...new Set(apps.flatMap(a => a.needs || []))]).stdout.split("\n").filter(Boolean))
  return { types, type, browsers, webapps, missing }
}

// the one word that matters most of an app
const tag = (t, a) => t.current?.desktop === a.desktop ? "in use" : a.installed ? "installed" : a.unavailable ? "unavailable" : a.suggested && !t.current ? "suggested" : ""

// ── nagi apps list ──────────────────────────────────────────────────────

function list(how) {
  const { types } = survey()
  if (how === "--json") {
    return say(JSON.stringify(types.map(t => ({ id: t.id, label: t.label, required: !!t.required, default: t.current,
      apps: t.apps.map(a => ({ name: a.name, package: a.package || null, source: a.from || null, listed: a.listed, desktop: a.desktop, about: a.about, installed: a.installed,
        default: t.current?.desktop === a.desktop, suggested: !!a.suggested, required: !!a.required, unavailable: a.unavailable || null })) }))))
  }
  title("Default apps")
  say("")
  if (how === "--all") return listAll(types)
  const label = Math.max(...types.map(t => width(t.label))) + 3
  const used = Math.max(17, ...types.map(t => width(clean(t.current?.name)))) + 3
  // in a pipe a line is never broken
  const room = process.stdout.isTTY ? Math.max(12, columns() - 4 - label - used) : Infinity
  show([["  " + pad("", label)], [pad("In use", used) + "Also installed", DIM]])
  for (const t of types) {
    const also = few(t.apps.filter(a => a.installed && a.desktop !== t.current?.desktop).map(a => a.name), room)
    for (let i = 0; i < Math.max(1, also.length); i++) {
      show([["  "], [pad(i ? "" : t.label, label), DIM], [pad(i ? "" : clean(t.current?.name) || "none", used), t.current ? BOLD : RED], [also[i] || ""]])
    }
  }
  say("")
  show([["  Change them: nagi apps setup" + (process.stdout.isTTY ? " · every" : ", every") + " option: nagi apps list --all", DIM]])
}

// names in at most two lines, then "+N"
function few(names, room) {
  const all = wrap(names, room, ", ")
  if (all.length <= 2) return all
  for (let n = names.length - 1; n > 0; n--) {
    const lines = wrap([...names.slice(0, n), "+" + (names.length - n)], room, ", ")
    if (lines.length <= 2) return lines
  }
  return ["+" + names.length]
}

function listAll(types) {
  const apps = types.flatMap(t => t.apps), tty = process.stdout.isTTY
  const widest = f => Math.max(...apps.map(a => width(clean(f(a)))))
  const col = f => widest(f) + 3
  const other = tag => tag + (tty ? " · " : ", ") + "not in Nagi's list"
  const origin = a => a.from === "aur" ? "AUR" : ""
  // a long name of somebody's app doesn't push the rest away
  const [name, pack, from] = [tty ? Math.min(28, widest(a => a.name)) + 3 : col(a => a.name), col(a => a.package), col(origin)]
  types.forEach((t, i) => {
    if (i) say("")
    show([["  "], [t.label, BOLD]])
    for (const a of t.apps) {
      show([["    "], [pad(cut(clean(a.name), name - 3), name), a.unavailable ? DIM : a.desktop === t.current?.desktop ? BOLD : ""], [pad(a.package || "", pack) + pad(origin(a), from)], [a.listed ? tag(t, a) : other(tag(t, a)), DIM]])
    }
  })
}

// ── the steps ───────────────────────────────────────────────────────────

const row = (t, a) => ({ id: a.desktop, name: a.name, about: a.about, origin: a.from === "aur" ? "AUR" : "", tag: tag(t, a), blocked: a.unavailable })

export function steps(world) {
  return world.types.map(t => {
    const step = { id: t.id, label: t.label, about: ABOUT[t.id] || "" }
    if (t.id === "terminal") return { ...step, ...terminalStep(world, t) }
    return { ...step,
      // "None" leaves a default there is as it is: where there is one, keeping it is the row in use
      options: () => [...t.apps.map(a => row(t, a)),
        ...(!t.current && (!t.required || world.browsers) ? [{ id: "none", name: "None", about: "No default for this", last: true }] : [])],
      start: () => t.current?.desktop || t.apps.find(a => a.suggested).desktop,
      ...(t.id === "browser" ? { more: said => webappsStep(world, said) } : {}),
    }
  })
}

// several terminals, then which one is the default. What is there already can't be unmarked: setup removes nothing
function terminalStep(world, t) {
  const all = t.apps.map(a => ({ ...row(t, a), locked: a.required ? "Nagi's own terminal, always installed" : a.installed ? "installed already, and setup removes nothing" : "" }))
  return {
    many: true,
    options: () => all,
    cursor: () => t.current?.desktop,
    // the default first
    answer: said => {
      const first = defaultTerminal(world, said)
      return all.filter(o => said.terminal.includes(o.id)).sort((a, b) => (b.id === first) - (a.id === first)).map(o => o.name).join(", ")
    },
    more: said => said.terminal.length < 2 ? null : {
      id: "terminal-default", about: "Which one opens by default?",
      options: s => all.filter(o => s.terminal.includes(o.id)),
      start: () => t.current?.desktop,
    },
  }
}

const defaultTerminal = (world, said) => [said["terminal-default"], world.type("terminal").current?.desktop, ...said.terminal].find(id => said.terminal.includes(id))

const chosen = (world, said, type) => world.type(type).apps.find(a => a.desktop === said[type])
const chromium = world => world.type("browser").apps.find(a => a.desktop === "chromium.desktop")
// a browser that is new here, no Chromium, and none installed
const offersWebapps = (world, said) => {
  const b = chosen(world, said, "browser")
  return !!b && b.desktop !== world.type("browser").current?.desktop && !b.chromium && !world.webapps
}

function webappsStep(world, said) {
  if (!offersWebapps(world, said)) return null
  const c = chromium(world), name = chosen(world, said, "browser").name
  return { id: "webapps", about: "Web apps need a Chromium browser, and " + name + " isn't one.",
    options: () => [{ id: "yes", name: "Add Chromium", about: "Only for web apps: " + name + " is the default", blocked: c.unavailable },
      { id: "no", name: "No web apps", about: "Chromium can be installed later" }],
    start: () => c.unavailable ? "no" : "yes" }
}

// ── what will be done ───────────────────────────────────────────────────

// a row for each type: install (its apps), needs (packages that come with them), webapps (Chromium, only
// for them), def (the new default). Keeping the app in use is nothing at all
function plan(world, said) {
  const rows = world.types.map(t => {
    const terminal = t.id === "terminal", app = terminal ? null : chosen(world, said, t.id)
    const picked = terminal ? t.apps.filter(a => said.terminal.includes(a.desktop)) : app && app.desktop !== t.current?.desktop ? [app] : []
    const id = terminal ? defaultTerminal(world, said) : picked[0]?.desktop
    return { type: t, many: terminal && said.terminal.length > 1, install: picked.filter(a => !a.installed), needs: picked.flatMap(a => a.needs || []).filter(n => world.missing.has(n)),
      webapps: t.id === "browser" && said.webapps === "yes" && offersWebapps(world, said) ? chromium(world) : null,
      def: id && id !== t.current?.desktop ? { type: t, id, name: t.apps.find(a => a.desktop === id)?.name || id } : null }
  })
  const install = [...new Set(rows.flatMap(r => [...r.install, ...(r.webapps ? [r.webapps] : [])]))]
  const packages = from => install.filter(a => a.from === from).map(a => a.package)
  return { rows, defaults: rows.map(r => r.def).filter(Boolean), repos: [...packages("repos"), ...new Set(rows.flatMap(r => r.needs))],
    aur: packages("aur"), built: install.filter(a => a.from === "aur") }
}

function changes({ many, install, needs, webapps, def }) {
  const more = [...needs, ...(webapps ? [webapps.name + " for web apps"] : [])].join(" and ")
  return [...(install.length ? ["+ install" + (many ? " " + names(install) : "")] : []), ...(def ? ["new default" + (many ? " " + def.name : "")] : []),
    ...(more ? [(install.length ? "with " : "+ install ") + more] : [])]
}

// for the summary: { todo, changes, total: [parts besides the packages], detail: [parts] }
export function describe(world, said) {
  const todo = plan(world, said)
  return { todo, changes: Object.fromEntries(todo.rows.map(r => [r.type.id, changes(r)])),
    total: todo.defaults.length ? [count(todo.defaults.length, "new default")] : [],
    detail: todo.built.length ? [(todo.repos.length ? "not counting " : "built here: ") + names(todo.built) + " (AUR)"] : [] }
}

// the summary of what is described, one or several together: { todo: { repos, aur }, changes, total, detail }
export function summary({ todo, changes, total: more, detail }) {
  const n = todo.repos.length + todo.aur.length, out = { changes, yes: n ? "Install" : "Set" }
  if (!n && !more.length) return { ...out, nothing: "Nothing to change." }
  const total = size => [...(n ? [count(n, "package") + (size ? ", " + size : "")] : []), ...more].join(" · ")
  if (!todo.repos.length) return { ...out, total: total(), detail: detail.join(" · ") }
  return { ...out, total: total(), later: async signal => {
    const { deps, down, disk } = await weigh(todo.repos, signal)
    return { total: total(down), detail: [...(deps ? ["with " + deps] : []), ...(disk ? [disk + " on disk"] : []), ...detail].join(" · ") }
  } }
}

// ── doing it ────────────────────────────────────────────────────────────

// after the packages came (`got`, of install()): the defaults and the dock → { rows, for the result; notes; failed }
export function settle(world, todo, said, answers, got) {
  const there = new Set(desktopEntries().map(e => e.id))
  const done = [], notes = []
  let failed = false
  const rows = todo.rows.map(r => {
    const { type, many, def } = r, good = [], bad = []
    const came = r.install.filter(a => got.ok(a.package))
    if (came.length) good.push("installed" + (many ? " " + names(came) : ""))
    for (const a of r.install) if (!came.includes(a)) bad.push((many ? a.name + ": " : "") + got.why(a.package))
    const set = def && there.has(def.id) ? nagi("default-app", "set", type.id, def.id) : null
    if (set?.status === 0) {
      done.push(def)
      good.push("new default" + (many ? " " + def.name : ""))
    } else if (def) {
      if (set) bad.push(clean(set.stderr.trim().split("\n").pop().replace(/^nagi: /, "")))
      else if (!r.install.some(a => a.desktop === def.id)) bad.push(def.name + " is not installed")
      bad.push(type.current ? type.current.name + " stays the default" : "no default is set")
    }
    // what it says of the Open and Save dialogs
    if (set) for (const l of (set.stdout + (set.status === 0 ? set.stderr : "")).split("\n")) if (l.includes("Open and Save dialogs")) notes.push(clean(l.replace(/^nagi: /, "")))
    for (const [name, label] of [...r.needs.map(n => [n, n]), ...(r.webapps ? [[r.webapps.package, r.webapps.name]] : [])]) {
      if (got.ok(name)) good.push((came.length ? "with " : "installed ") + label)
      else bad.push(label + ": " + got.why(name))
    }
    failed ||= bad.length > 0
    return { mark: bad.length ? "✗" : said[type.id] === "none" ? NOTHING : "✓", style: bad.length ? RED : "", label: type.label, answer: answers[type.id], parts: [...good, ...bad], dim: !good.length && !bad.length }
  })
  const pins = done.some(d => DOCK_TYPES.includes(d.type.id)) ? dock(world, done, there) : null
  if (pins) notes.push("Dock: " + pins)
  return { rows, notes, failed }
}

// the lines of the result, as the summary had them
export function results(rows, notes) {
  const column = answerColumn(rows.map(r => r.label)), at = partsColumn(rows.filter(r => r.parts.length).map(r => r.answer), column, columns())
  for (const r of rows) for (const l of stepLines(r, { column, at, columns: columns() })) show(l)
  if (notes.length) say("")
  for (const n of notes) for (const l of wrap(n, columns() - 4)) show([["  "], [l, DIM]])
}

function apply(world, said, answers) {
  const todo = plan(world, said)
  const some = todo.repos.length + todo.aur.length > 0
  // where the steps had it, over what the tools print
  say("")
  if (some) {
    title(TITLE.join(" › "))
    say("")
  }
  const got = install("nagi apps setup", todo), { rows, notes, failed } = settle(world, todo, said, answers, got)
  if (some) rule()
  finale(TITLE.join(" › "), some, () => {
    ending(!failed)
    results(rows, notes)
    if (failed) {
      say("")
      show([["  Try again: nagi apps setup"]])
      if (got.log) show([["  Log: " + got.log, DIM]])
    }
  })
  return failed ? 1 : 0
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

// what was answered, in words, by step
export const inWords = (asked, answers) => Object.fromEntries(asked.map(s => [s.id, s.answer ? s.answer(answers) : clean(s.options(answers).find(o => o.id === answers[s.id]).name)]))

async function setup() {
  if (!interactive()) throw new Stop(1, "it asks in a terminal: nagi apps setup --terminal")
  guard()
  const world = survey(), asked = steps(world)
  const { status, answers } = await runSteps({ title: TITLE, steps: asked, summary: said => summary(describe(world, said)) })
  if (status === "cancelled") throw new Stop(CANCELLED)
  if (status === "nothing") {
    say("Nothing to change.")
    // a key ended it already: the window doesn't ask for another
    return process.env.NAGI_HELD ? CANCELLED : 0
  }
  return apply(world, answers, inWords(asked, answers))
}

if (isCommand(import.meta.url)) await main(async () => {
  const [verb, ...rest] = process.argv.slice(2)
  if (verb === "setup" && !rest.length) process.exitCode = await setup()
  else if (verb === "list" && (!rest.length || (rest.length === 1 && ["--all", "--json"].includes(rest[0])))) list(rest[0])
  else throw new Stop(1, "usage: nagi apps setup [--terminal] | list [--all|--json]")
})
