#!/usr/bin/env node
// Math: a calculator over `qalc` (libqalculate): sums, units, currencies. At the root (context
// "root") it answers only when the text looks like a calculation; inside the command it
// answers anything qalc can read and lists the last answers copied when the field is empty.
// The expression is data: it goes to qalc as one argument, never through a shell.
// Env (tests): NAGI_MATH_DIR (the history's folder), NAGI_QALC_DATA / NAGI_QALC_SYSTEM (where
// qalc keeps its exchange rates), NAGI_NOW.
import { spawn, spawnSync } from "node:child_process"
import { readFileSync, writeFileSync, mkdirSync, statSync, existsSync } from "node:fs"
import { join } from "node:path"
import { homedir } from "node:os"
import { request, say, now } from "../../lib/files.mjs"

const req = request()
const HOME = process.env.HOME || homedir()
const MAX = 200
const HISTORY = 10

// ---- is it a calculation
const WORDS = new Set(["to", "in", "into", "as", "of", "per", "mod", "rem", "and", "or", "xor", "not"])

// the root answers only to what looks like one: a digit, and an operator, a function call or a
// number with a unit after it; several plain words with no "to"/"in" are text, not a sum
export function looksLikeMath(q) {
  const t = String(q).trim()
  if (t === "" || t.length > MAX || !/\d/.test(t)) return false
  if (/^[+-]?[\d.,\s]+$/.test(t)) return false
  const words = t.split(/[^A-Za-z°µ$€£¥%]+/).filter(w => w.length >= 2)
  const plain = words.filter(w => !WORDS.has(w.toLowerCase()))
  const conversion = words.some(w => ["to", "in", "into", "as"].includes(w.toLowerCase()))
  if (plain.length >= 3 && !conversion) return false
  if (plain.length >= 2 && !conversion && !/[-+*/^×÷]/.test(t)) return false
  return /\d\s*[-+*/^%×÷!]\s*[\d(.\-a-zA-Z]/.test(t) || /[A-Za-z]\w*\(/.test(t) || /\d\s*[A-Za-z°µ$€£¥%]/.test(t) || /[)]\s*[-+*/^]/.test(t)
}

// ---- qalc
function qalc(args, expr) {
  return new Promise(resolve => {
    const child = spawn("qalc", [...args, expr], { stdio: ["ignore", "pipe", "pipe"] })
    let out = ""
    let err = ""
    const timer = setTimeout(() => child.kill("SIGKILL"), 3000)
    child.stdout.on("data", d => { out += d })
    child.stderr.on("data", d => { err += d })
    child.on("error", () => resolve({ out: "", err: "qalc failed", code: 1 }))
    child.on("close", code => {
      clearTimeout(timer)
      resolve({ out: out.trim(), err: err.trim(), code })
    })
  })
}

const clean = s => s.replace(/\s+/g, " ").trim()
const squash = s => s.replace(/\s+/g, "").toLowerCase()

// → { expr, result, exact, currency } or null (not something qalc understands)
export async function calculate(text) {
  const expr = clean(text)
  if (expr === "") return null
  const [terse, full] = await Promise.all([qalc(["-t"], expr), qalc([], expr)])
  if (terse.code !== 0 || terse.out === "" || terse.err !== "") return null
  const result = clean(terse.out.split("\n").pop())
  if (squash(result) === squash(expr)) return null
  // the plain run says "<input> = <result>" (≈: rounded), and, when a currency was
  // involved, how old the rates are, before it
  const last = clean(full.out.split("\n").pop() || "").replace(/^.*exchange rates now\? /, "")
  const m = /^(.*?)\s([=≈])\s(.*)$/.exec(last)
  return { expr, result, echo: m ? m[1] : expr, rounded: m ? m[2] === "≈" : false,
           currency: /exchange rates/i.test(full.out) || /^(?:[A-Z]{3}|[$€£¥])\s?[\d.]/.test(result) }
}

// "BRL 104.0359" | "$113.78" | "27.77777778 m/s" | "4" → { value, unit }
export function split(text) {
  const t = clean(text)
  let m = /^([A-Z]{3}|[$€£¥])\s?(-?[\d.,]+)$/.exec(t)
  if (m) return { value: m[2], unit: m[1], unitFirst: true }
  m = /^(-?[\d.,]+(?:\s?[eE×][−+-]?\s?\d+)?)\s*(\D.*)?$/.exec(t)
  // a sum of units ("3 mi + 188 yd") is one value, not a value and a unit
  if (m && m[2] && !/^[-+*/^(]/.test(m[2]) && !/[+\d]/.test(m[2].replace(/\^\s*-?\d+|[²³⁻¹⁰-⁹]/g, ""))) return { value: m[1], unit: m[2] }
  return { value: t, unit: "" }
}

// ---- how old the exchange rates are ("" nothing to say)
function ratesNote() {
  const data = process.env.NAGI_QALC_DATA || join(process.env.XDG_DATA_HOME || join(HOME, ".local/share"), "qalculate")
  const system = process.env.NAGI_QALC_SYSTEM || "/usr/share/qalculate"
  let when = 0
  for (const f of ["eurofxref-daily.xml", "rates.json", "btc.json"]) {
    try { when = Math.max(when, statSync(join(data, f)).mtimeMs) } catch { /* not downloaded */ }
  }
  if (when === 0) {
    try {
      const day = /Cube time='(\d{4}-\d{2}-\d{2})'/.exec(readFileSync(join(system, "eurofxref-daily.xml"), "utf8"))
      if (day) when = Date.parse(day[1] + "T12:00:00Z")
    } catch { /* none */ }
  }
  if (when === 0) return ""
  const days = Math.max(0, Math.floor((now() - when) / 86400000))
  const d = new Date(when)
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  const date = d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear()
  return "Exchange rates from " + date + (days === 0 ? " (today)" : days === 1 ? " (yesterday)" : " (" + days + " days old)") +
    (days > 3 ? " · Update Exchange Rates in Actions" : "")
}

// ---- the short history (answers copied)
function historyFile() {
  const dir = process.env.NAGI_MATH_DIR || join(process.env.XDG_STATE_HOME || join(HOME, ".local/state"), "nagi/math")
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

function remember(expr, result) {
  const { dir, file } = historyFile()
  const h = [{ expr, result }].concat(readHistory().filter(x => x.expr !== expr)).slice(0, HISTORY)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeFileSync(file, JSON.stringify(h), { mode: 0o600 })
}

// ---- items
const copyActions = id => [
  { title: "Copy Answer", type: "backend", id: "copy" },
  { title: "Copy Expression and Answer", type: "backend", id: "copy-both", key: "ctrl shift c" }
]

function answerItem(c) {
  const to = split(c.result)
  const from = split(c.echo)
  const note = c.currency ? ratesNote() : ""
  const item = {
    id: "calc:" + c.expr, title: c.result, subtitle: c.echo, icon: "calculator", section: "Calculator",
    keywords: [c.expr], actions: copyActions().concat(c.currency ? [{ title: "Update Exchange Rates", type: "backend", id: "update-rates", key: "ctrl u" }] : []),
    hero: { from: from.value !== "" ? { value: from.value, unit: from.unit, unitFirst: from.unitFirst === true, label: "" } : undefined,
            to: { value: to.value, unit: to.unit, unitFirst: to.unitFirst === true, label: "" }, note: note },
    drag: { text: c.result }
  }
  return item
}

function historyItems() {
  return readHistory().map((h, i) => ({
    id: "hist:" + h.expr, title: h.result, subtitle: h.expr, icon: "calculator", section: i === 0 ? "Recent" : "Recent",
    actions: [{ title: "Copy Answer", type: "backend", id: "copy" }, { title: "Copy Expression and Answer", type: "backend", id: "copy-both", key: "ctrl shift c" },
      { title: "Clear History", type: "backend", id: "clear", key: "ctrl shift x", confirm: { title: "Clear the calculator's history?", detail: "The recent answers are forgotten.", button: "Clear" } }],
    drag: { text: h.result }
  }))
}

async function items() {
  const q = String(req.query || "")
  const root = req.context === "root"
  if (spawnSync("qalc", ["-t", "1"], { stdio: "ignore" }).status !== 0 && !existsSync("/usr/bin/qalc")) {
    return root ? { items: [] } : { error: "qalc is not installed. In a terminal: sudo pacman -S --needed libqalculate" }
  }
  if (clean(q) === "") return { items: root ? [] : historyItems() }
  if (root && !looksLikeMath(q)) return { items: [] }
  const c = await calculate(q)
  if (!c) return root ? { items: [] } : { items: [], error: "qalc can't read that as a calculation" }
  return { items: [answerItem(c)] }
}

async function act() {
  const action = String(req.action || "")
  const id = String(req.item || "")
  if (action === "clear") {
    mkdirSync(historyFile().dir, { recursive: true, mode: 0o700 })
    writeFileSync(historyFile().file, "[]", { mode: 0o600 })
    return { notice: "History cleared", close: false }
  }
  if (action === "update-rates") {
    const r = await qalc(["-e", "-t"], "1+1")
    return r.code === 0 ? { notice: "Exchange rates updated", close: false } : { notice: "Could not update the rates (offline?)", close: false }
  }
  const expr = id.replace(/^(calc|hist):/, "")
  const c = await calculate(expr)
  if (!c) return { notice: "Nothing to copy", close: false }
  const text = action === "copy-both" ? c.echo + " " + (c.rounded ? "≈" : "=") + " " + c.result : c.result
  const r = spawnSync("wl-copy", ["--type", "text/plain;charset=utf-8"], { input: text, stdio: ["pipe", "ignore", "ignore"] })
  if (r.status !== 0) return { notice: "wl-copy failed", close: false }
  remember(c.expr, c.result)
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
