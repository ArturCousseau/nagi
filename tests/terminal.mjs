// A program in a terminal, for tests: what it shows is read, not only what it returns. A pty
// (tests/in-pty.py) and the little of a terminal that Nagi's screens use: the cursor, the two screens,
// clearing, the styles, the width of 凪.
import { readFileSync } from "node:fs"
import { execFileSync, spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { width } from "../bin/nagi-look.mjs"

const PTY = fileURLToPath(new URL("in-pty.py", import.meta.url))
// found here: the command's own PATH may have none
const PYTHON = execFileSync("sh", ["-c", "command -v python3"], { encoding: "utf8" }).trim()
export const KEY = { up: "\x1b[A", down: "\x1b[B", right: "\x1b[C", left: "\x1b[D", enter: "\r", esc: "\x1b", tab: "\t", home: "\x1b[H", space: " ", cancel: "\x03" }

export class Screen {
  constructor(rows, columns) {
    Object.assign(this, { rows, columns, rest: "", row: 0, col: 0, style: "", wrap: true, cursor: true, alternate: false, clears: 0, frames: 0, writes: [] })
    this.main = this.cells = this.blank()
  }
  blank() { return Array.from({ length: this.rows }, () => []) }
  resize(rows, columns) {
    Object.assign(this, { rows, columns })
    this.row = Math.min(this.row, rows - 1); this.col = Math.min(this.col, columns - 1)
    for (const s of new Set([this.main, this.cells])) { while (s.length < rows) s.push([]); s.length = rows; for (const l of s) l.length = Math.min(l.length, columns) }
  }
  feed(text) {
    text = this.rest + text
    this.rest = ""
    while (text) {
      if (text[0] === "\x1b") {
        const m = /^\x1b(?:\[([?>=<]?)([0-9;]*)([@-~])|\]P[0-9A-Fa-f]{7}|\]R|\][^\x07\x1b]*(?:\x07|\x1b\\)|[()][A-Z0-9]|[78=>A-Z])/.exec(text)
        if (!m) { this.rest = text; return }
        text = text.slice(m[0].length)
        if (m[3]) this.csi(m[1] + m[3], m[2])
        // the Linux console's 16 colors: changed, or its own again
        else if (/^\x1b\][PR]/.test(m[0])) this.palette = m[0][2] === "P" ? { ...this.palette, [parseInt(m[0][3], 16)]: m[0].slice(4) } : null
        continue
      }
      const c = String.fromCodePoint(text.codePointAt(0))
      text = text.slice(c.length)
      if (c === "\r") this.col = 0
      else if (c === "\n") this.newline()
      else if (c === "\b") this.col = Math.max(0, this.col - 1)
      else if (c >= " ") this.put(c)
    }
  }
  newline() {
    if (this.row < this.rows - 1) this.row++
    else { this.cells.shift(); this.cells.push([]) }
  }
  put(c) {
    const w = width(c)
    if (this.col + w > this.columns) {
      if (!this.wrap) this.col = this.columns - w
      else { this.col = 0; this.newline() }
    }
    const line = this.cells[this.row]
    while (line.length < this.col) line.push({ c: " ", style: "" })
    line[this.col] = { c, style: this.style }
    if (w === 2) line[this.col + 1] = { c: "", style: this.style }
    this.col += w
    this.writes.push(this.row)
  }
  csi(what, args) {
    const [a = 0, b = 0] = args.split(";").map(Number)
    if (what === "H") { this.row = Math.min(this.rows, a || 1) - 1; this.col = Math.min(this.columns, b || 1) - 1 }
    else if (what === "K") this.cells[this.row].length = Math.min(this.cells[this.row].length, this.col)
    else if (what === "J" && a === 2) { this.clears++; for (const l of this.cells) l.length = 0 }
    else if (what === "J") { this.csi("K", ""); for (const l of this.cells.slice(this.row + 1)) l.length = 0 }
    // what a shell's line editor uses besides
    else if (what === "A") this.row = Math.max(0, this.row - (a || 1))
    else if (what === "B") this.row = Math.min(this.rows - 1, this.row + (a || 1))
    else if (what === "C") this.col = Math.min(this.columns - 1, this.col + (a || 1))
    else if (what === "D") this.col = Math.max(0, Math.min(this.col, this.columns - 1) - (a || 1))
    else if (what === "P") this.cells[this.row].splice(this.col, a || 1)
    else if (what === "@") this.cells[this.row].splice(this.col, 0, ...Array.from({ length: a || 1 }, () => ({ c: " ", style: "" })))
    else if (what === "m") this.style = !args || /^(0|22|39)$/.test(args) ? "" : [this.style, args].filter(Boolean).join(";")
    else if (what === "?h" || what === "?l") {
      const on = what === "?h"
      if (a === 1049 && on !== this.alternate) {
        this.alternate = on
        if (on) { this.saved = [this.row, this.col]; this.cells = this.blank() }
        else { this.cells = this.main; [this.row, this.col] = this.saved }
      }
      if (a === 7) this.wrap = on
      if (a === 25) this.cursor = on
      if (a === 2026 && !on) this.frames++
    }
  }
  line(i) { return (this.cells[i] || []).map(x => x?.c ?? " ").join("").trimEnd() }
  get lines() { return this.cells.map((_, i) => this.line(i)) }
  get text() { return this.lines.join("\n").trimEnd() + "\n" }
  // the style of what is written there
  styleOf(i, text) {
    const at = this.cells[i].findIndex((_, k) => this.cells[i].slice(k).map(x => x.c).join("").startsWith(text))
    return at < 0 ? null : this.cells[i][at].style
  }
  // the button that is chosen: on red, or swapped (the one of a removal)
  get button() {
    for (const l of this.cells) {
      const on = l.filter(x => x && /(^|;)(41|7)(;|$)/.test(x.style)).map(x => x.c).join("")
      if (/^ {2}\S.* {2}$/.test(on)) return on.trim()
    }
    return ""
  }
  // the row with the band
  get band() { return this.cells.findIndex(l => l.some(x => x && /(^|;)7(;|$)/.test(x.style))) }
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

export function terminal(t, command, { env, cwd, rows = 24, columns = 80 } = {}) {
  const p = spawn(PYTHON, [PTY, String(rows), String(columns), ...command], { cwd, env: { TERM: "xterm-256color", ...env }, stdio: ["pipe", "pipe", "inherit", "pipe", "pipe"] })
  const screen = new Screen(rows, columns)
  const me = { screen, raw: "", end: null }
  let last = Date.now(), end = ""
  const decoder = new TextDecoder()
  p.stdout.on("data", d => { const s = decoder.decode(d, { stream: true }); me.raw += s; last = Date.now(); screen.feed(s) })
  p.stdio[4].on("data", d => { end += d })
  p.stdin.on("error", () => {}); p.stdio[3].on("error", () => {})
  p.on("close", () => { me.end = JSON.parse(end || "{}") })
  t.after(() => p.kill("SIGKILL"))
  // waits for what the screen shows, or for the end
  me.until = async (f, what = f, limit = 30000) => {
    for (const start = Date.now(); ; await sleep(3)) {
      if (f()) return
      if (me.end) throw new Error("it ended, waiting for " + what + "\n" + me.raw)
      if (Date.now() - start > limit) throw new Error("waited for " + what + "\n" + screen.text)
    }
  }
  me.sees = text => me.until(() => typeof text === "string" ? screen.text.includes(text) : text.test(screen.text), String(text))
  // nothing more comes
  me.still = async (ms = 40) => { do await sleep(10); while (Date.now() - last < ms) }
  me.send = text => { last = Date.now(); p.stdin.write(text) }
  // a key, and what it draws
  me.press = async (...keys) => { for (const k of keys) { me.send(KEY[k] ?? k); await me.still(k === "esc" ? 90 : 25) } }
  // a key that changes the screen: until it did, however slow the machine
  me.step = async k => {
    const n = screen.frames
    me.send(KEY[k] ?? k)
    await me.until(() => me.end || screen.frames > n || !screen.alternate, "what " + JSON.stringify(k) + " changes")
  }
  me.resize = async (r, c) => { screen.resize(r, c); p.stdio[3].write(`size ${r} ${c}\n`); await me.still(80) }
  me.signal = n => p.stdio[3].write(`signal ${n}\n`)
  me.ended = async () => { await me.until(() => me.end, "the end"); return me.end }
  return me
}

// the logo (branding/logo.txt), whole, from the margin, its dot red: the line it starts at, or -1
const LOGO = readFileSync(new URL("../branding/logo.txt", import.meta.url), "utf8").trimEnd().split("\n")
export function logoAt(screen, margin = 2) {
  return screen.lines.findIndex((l, top) => LOGO.every((x, i) => screen.line(top + i) === " ".repeat(margin) + x))
}
export const logos = text => text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").split("▀████████▀").length - 1
// what a command left in the terminal, its pages (on a screen of their own) apart
export const left = m => m.raw.replace(/\x1b\[\?1049h[\s\S]*?\x1b\[\?1049l/g, "").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replaceAll("\r\n", "\n")
