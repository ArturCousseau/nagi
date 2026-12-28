#!/usr/bin/env node
// Math: a calculator over `qalc` (libqalculate): sums, units, currencies. parse.mjs reads what
// was typed (47b): qalc only ever sees an expression that was understood, and its answer is
// checked against it. At the root what isn't a calculation answers nothing; inside the
// command it says why, and an empty field lists the last answers copied.
// The expression is data: it goes to qalc as one argument, never through a shell.
// Env (tests): NAGI_MATH_DIR (the history's folder), NAGI_QALC_DATA (a folder named `qalculate`:
// the downloaded exchange rates) / NAGI_QALC_SYSTEM (the package's), NAGI_NOW.
import { spawn, spawnSync } from "node:child_process"
import { readFileSync, writeFileSync, mkdirSync, statSync, utimesSync } from "node:fs"
import { join, dirname } from "node:path"
import { homedir } from "node:os"
import { request, say, now } from "../../lib/files.mjs"
import { stateDir, stateRoot, safe } from "../../lib/paths.mjs"
import { read, lookalike, answer, answers, present } from "./parse.mjs"

const req = request()
const HOME = process.env.HOME || homedir()
const HISTORY = 10

// ---- qalc
// Where qalc keeps its rates and its settings. Its settings are Math's own folder: the user's
// qalc.cfg (a decimal comma, another precision) must not change how an answer is read, and
// qalc writes that file at every run. In nested the rates go to the nested state, never the user's
const RATES = process.env.NAGI_QALC_DATA || (process.env.NAGI_NESTED === "1" ? join(stateRoot(), "math/data/qalculate")
  : join(process.env.XDG_DATA_HOME || join(HOME, ".local/share"), "qalculate"))
const SYSTEM = process.env.NAGI_QALC_SYSTEM || "/usr/share/qalculate"
const FILES = ["eurofxref-daily.xml", "rates.json", "btc.json"]

function qalcEnv() {
  return { ...process.env, LC_ALL: "C.UTF-8", XDG_CONFIG_HOME: join(historyFile().dir, "config"), XDG_DATA_HOME: dirname(safe(RATES)) }
}

// qalc's answer to one expression: { out, code }. Plain digits, all of them, and never a
// question about old rates
function qalc(expr) {
  return new Promise(resolve => {
    const child = spawn("qalc", ["-defaults", "-t", "-s", "upxrates 0", "-s", "precision 16", "-s", "exp mode 0", expr],
      { stdio: ["ignore", "pipe", "pipe"], env: qalcEnv() })
    let out = "", err = ""
    const timer = setTimeout(() => child.kill("SIGKILL"), 3000)
    child.stdout.on("data", d => { out += d })
    child.stderr.on("data", d => { err += d })
    child.on("error", () => resolve({ out: "", bad: true, missing: true }))
    child.on("close", code => {
      clearTimeout(timer)
      const lines = out.trim().split("\n").map(l => l.trim()).filter(Boolean)
      // more than the answer: a warning or an error said before it
      resolve({ out: lines[lines.length - 1] || "", bad: code !== 0 || err.trim() !== "" || lines.length !== 1 })
    })
  })
}

// → { left, shown, full, hero, currency } or { why } (nothing sensible; "" no reason to give)
export async function calculate(text) {
  const asked = read(text)
  if (asked.kind === "no") return { why: asked.why }
  const r = await qalc(asked.expr)
  if (r.missing) return { why: "qalc failed" }
  const a = r.bad ? null : answer(r.out)
  if (!a) return { why: "" }
  // it answers in the unit asked for, or not at all
  if (asked.target && !answers(a, asked.target)) return { why: "Can't convert that to " + asked.target.text }
  return { left: asked.left, currency: asked.currency, ...present(a, asked.target) }
}

// ---- the exchange rates
const mtime = f => { try { return statSync(f).mtimeMs } catch { return 0 } }

// when the rates qalc uses are from (ms, 0 unknown): downloaded, else the package's own date
function ratesDate() {
  const got = Math.max(...FILES.map(f => mtime(join(safe(RATES), f))))
  if (got > 0) return got
  try {
    const day = /Cube time='(\d{4}-\d{2}-\d{2})'/.exec(readFileSync(join(SYSTEM, "eurofxref-daily.xml"), "utf8"))
    return day ? Date.parse(day[1] + "T12:00:00Z") : 0
  } catch {
    return 0
  }
}

const DAY = 86400000
const RETRY = 6 * 3600000
const stamp = () => join(historyFile().dir, "rates-try")

// older than a day: `qalc -e` in a process of its own (the answer doesn't wait for it), tried at
// most once every 6 hours, also when it fails (no network). True: one was started
function refreshRates() {
  if (now() - ratesDate() <= DAY || now() - mtime(stamp()) < RETRY) return false
  // nested never uses the network by itself
  if (process.env.NAGI_NESTED === "1" && !process.env.NAGI_QALC_DATA) return false
  try {
    mkdirSync(historyFile().dir, { recursive: true, mode: 0o700 })
    writeFileSync(stamp(), "")
    utimesSync(stamp(), now() / 1000, now() / 1000)
    const child = spawn("timeout", ["60", "qalc", "-defaults", "-e", "-t", "1"], { stdio: "ignore", detached: true, env: qalcEnv() })
    child.on("error", () => {})
    child.unref()
    return true
  } catch {
    return false
  }
}

function ratesNote(updating) {
  const when = ratesDate()
  if (when === 0) return ""
  const days = Math.max(0, Math.floor((now() - when) / DAY))
  const d = new Date(when)
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  const date = d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear()
  return "Exchange rates from " + date + (days === 0 ? "" : days === 1 ? " (yesterday)" : " (" + days + " days old)") + (updating ? " · updating…" : "")
}

// ---- the short history (answers copied)
function historyFile() {
  const dir = stateDir("math", "NAGI_MATH_DIR")
  return { dir, file: join(dir, "history.json") }
}

function readHistory() {
  try {
    const h = JSON.parse(readFileSync(historyFile().file, "utf8"))
    return Array.isArray(h) ? h.filter(x => x && typeof x.expr === "string" && typeof x.result === "string").slice(0, HISTORY) : []
  } catch {
    return []
  }
}

function remember({ expr, result, full }) {
  const { dir, file } = historyFile()
  const h = [{ expr, result, full }].concat(readHistory().filter(x => x.expr !== expr)).slice(0, HISTORY)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeFileSync(file, JSON.stringify(h), { mode: 0o600 })
}

// ---- items
// an answer's id is the answer itself: what is copied is what was shown, also when the rates
// changed meanwhile
const pack = o => "calc:" + JSON.stringify([o.expr, o.result, o.full])
function unpack(id) {
  try {
    const [expr, result, full] = JSON.parse(String(id).replace(/^calc:/, ""))
    return typeof expr === "string" && typeof result === "string" ? { expr, result, full: String(full || result) } : null
  } catch {
    return null
  }
}

const ACTIONS = [
  { title: "Copy Answer", type: "backend", id: "copy", icon: "copy" },
  { title: "Copy Full Value", type: "backend", id: "copy-full", icon: "copy" },
  { title: "Copy Expression and Answer", type: "backend", id: "copy-both", key: "ctrl shift c", icon: "copy" }
]

function answerItem(c) {
  return {
    id: pack({ expr: c.left, result: c.shown, full: c.full }), title: c.shown, subtitle: c.left, icon: "calculator", section: "Calculator",
    actions: ACTIONS.concat(c.currency ? [{ title: "Update Exchange Rates", type: "backend", id: "update-rates", key: "ctrl u", icon: "refresh" }] : []),
    hero: { from: { value: c.left }, to: c.hero, note: c.currency ? ratesNote(refreshRates()) : "" },
    drag: { text: c.shown }
  }
}

function historyItems() {
  return readHistory().map(h => ({
    id: pack(h), title: h.result, subtitle: h.expr, icon: "calculator", section: "Recent",
    actions: ACTIONS.concat([{ title: "Clear History", type: "backend", id: "clear", key: "ctrl shift x", icon: "trash",
      confirm: { title: "Clear the calculator's history?", detail: "The recent answers are forgotten.", button: "Clear" } }]),
    drag: { text: h.result }
  }))
}

async function items() {
  const q = String(req.query || "").trim()
  const root = req.context === "root"
  if (q === "") return { items: root ? [] : historyItems() }
  if (root && lookalike(q)) return { items: [] }
  const c = await calculate(q)
  if (c.shown !== undefined) return { items: [answerItem(c)] }
  if (root) return { items: [] }
  if (c.why === "qalc failed") return { error: "qalc is not installed. In a terminal: sudo pacman -S --needed libqalculate" }
  return { error: c.why || "Not a calculation" }
}

async function act() {
  const action = String(req.action || "")
  if (action === "clear") {
    mkdirSync(historyFile().dir, { recursive: true, mode: 0o700 })
    writeFileSync(historyFile().file, "[]", { mode: 0o600 })
    return { notice: "History cleared", close: false }
  }
  if (action === "update-rates") {
    const before = Math.max(...FILES.map(f => mtime(join(safe(RATES), f))))
    spawnSync("qalc", ["-defaults", "-e", "-t", "1"], { stdio: "ignore", env: qalcEnv(), timeout: 4000 })
    // qalc exits 0 offline too: the files say whether anything came
    const got = Math.max(...FILES.map(f => mtime(join(safe(RATES), f)))) > before
    return { notice: got ? "Exchange rates updated" : "Could not update the rates (offline?)", close: false }
  }
  const h = unpack(req.item)
  if (!h) return { notice: "Nothing to copy", close: false }
  const text = action === "copy-both" ? h.expr + " = " + h.result : action === "copy-full" ? h.full : h.result
  const r = spawnSync("wl-copy", ["--type", "text/plain;charset=utf-8"], { input: text, stdio: ["pipe", "ignore", "ignore"] })
  if (r.status !== 0) return { notice: "wl-copy failed", close: false }
  remember(h)
  return { notice: "Copied", close: false }
}

if (import.meta.url === "file://" + process.argv[1]) {
  try {
    say(req.context === "action" ? await act() : await items())
  } catch (err) {
    console.error(String(err && err.stack || err))
    process.exit(1)
  }
}
