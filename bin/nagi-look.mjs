// What Nagi's Node commands share to draw in the terminal: the logo, texts by their width, the keys, and a
// screen that gives the terminal back however it ends. The bash ones have install/screen.sh, the same look.
// Who uses it: nagi-steps.mjs (the steps), nagi-form.mjs (a few fields), nagi-setup-lib.mjs (what is printed).
// docs/agents/system.md, "The look of the terminal screens".
//
// Only the terminal's own ANSI colors; none with NO_COLOR.
import fs from "node:fs"
import { StringDecoder } from "node:string_decoder"
import { spawnSync } from "node:child_process"

// ── text ────────────────────────────────────────────────────────────────

const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u
const NONE = /[\p{Mn}\p{Me}\p{Cf}]/u
const chars = t => [...String(t)]
const cell = c => NONE.test(c) ? 0 : WIDE.test(c) ? 2 : 1
export const clean = t => String(t ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
// the columns a text takes: 凪 is two
export const width = t => chars(t).reduce((n, c) => n + cell(c), 0)

export const slice = (t, w) => {
  let out = "", n = 0
  for (const c of chars(t)) {
    if (n + cell(c) > w) break
    out += c
    n += cell(c)
  }
  return out
}
// cut with "…" when it doesn't fit
export const cut = (t, w) => width(t) <= w ? t : w < 1 ? "" : slice(t, w - 1).trimEnd() + "…"
export const pad = (t, w) => cut(t, w) + " ".repeat(Math.max(0, w - width(cut(t, w))))

// in lines of w columns, broken between the pieces: words, or the parts of a list joined by `by`
export function wrap(pieces, w, by = " ") {
  const lines = []
  // a part longer than a line is broken at its words
  const list = Array.isArray(pieces) ? pieces.flatMap(p => width(p) > w ? wrap(p, w) : [p]) : clean(pieces).split(" ")
  for (const p of list) {
    const last = lines.at(-1)
    if (last !== undefined && width(last + by + p) <= w) lines[lines.length - 1] = last + by + p
    else lines.push(p)
  }
  return lines.map(l => cut(l, w))
}

export const colored = stream => !!stream.isTTY && !process.env.NO_COLOR
// BUTTON: the one that is chosen
export const BOLD = "1", DIM = "2", RED = "1;31", BAND = "7", BUTTON = "30;41"

// a line is a list of [text, style]: as one string, at most `columns` wide
export function paint(line, columns, color) {
  let out = "", at = 0
  for (const [text, style] of line) {
    const t = slice(text, columns - at)
    at += width(t)
    if (t) out += color && style ? `\x1b[${style}m${t}\x1b[0m` : t
  }
  return { out, width: at }
}

// ── the logo ────────────────────────────────────────────────────────────

const LOGO = (() => {
  try { return fs.readFileSync(new URL("../branding/logo.txt", import.meta.url), "utf8").trimEnd().split("\n") } catch (e) { return [] }
})()
export const EDGE = 2         // the margin, on both sides
const DOT = 2                 // its first lines: the dot of the i, red
export const LOGO_ROWS = LOGO.length
const LOGO_WIDE = Math.max(0, ...LOGO.map(l => l.length))

// does it fit above this many lines? (with a blank one under it)
export const logoFits = (lines, columns, rows) => LOGO_ROWS > 0 && columns > EDGE + LOGO_WIDE && lines + LOGO_ROWS + 1 <= rows
export const logoLines = () => LOGO.map((l, i) => i < DOT ? [[" ".repeat(EDGE + l.length - l.trimStart().length)], [l.trimStart(), "31"]] : [[" ".repeat(EDGE)], [l]])

// two buttons, the chosen one on red; "›" stands for it without colors
export const buttonPair = (names, chosen, color) => [[" ".repeat(EDGE)], ...names.flatMap((t, i) => [[(i === chosen && !color ? "› " : "  ") + t + "  ", i === chosen ? BUTTON : ""], ["  "]])]

// ── the keys ────────────────────────────────────────────────────────────

const CSI = { A: "up", B: "down", C: "right", D: "left", H: "home", F: "end", "3~": "delete" }
const PLAIN = { "\r": "enter", "\n": "enter", "\t": "tab", " ": "space", "\x03": "ctrl+c" }

// what was typed → the keys, and what may still be the start of one
export function readKeys(text) {
  const keys = []
  while (text) {
    if (text[0] !== "\x1b") {
      const c = chars(text)[0]
      keys.push(PLAIN[c] || c)
      text = text.slice(c.length)
      continue
    }
    const seq = /^\x1b(?:\[([0-9;:?<>=]*)[ -/]*([@-~])|O([A-Za-z]))/.exec(text)
    if (seq) {
      const key = CSI[seq[2] === "~" ? seq[1] + "~" : seq[2] || seq[3]]
      if (key) keys.push(key)
      text = text.slice(seq[0].length)
    } else if (/^\x1b(?:\[[0-9;:?<>=]*[ -/]*|O)?$/.test(text)) break   // Esc, or a key cut in half
    else if (text[1] === "\x1b") { keys.push("esc"); text = text.slice(1) }
    else text = text.slice(1 + (chars(text.slice(1))[0] || "").length)       // alt and a key: none of ours
  }
  return { keys, rest: text }
}

// ── the screen ──────────────────────────────────────────────────────────

const ESC_WAIT = 50    // ms: Esc by itself, or the start of an arrow
const ENTER = "\x1b[?1049h\x1b[2J\x1b[?25l\x1b[?7l"
const LEAVE = "\x1b[?7h\x1b[?25h\x1b[0m\x1b[?1049l"
const SIGNALS = { SIGTERM: 143, SIGHUP: 129, SIGINT: 0 }

export const interactive = (input = process.stdin, output = process.stdout) => !!(input.isTTY && output.isTTY) && process.env.TERM !== "dumb"

// A view on a screen of its own, until it ends → what it ended with: what press() said, "cancelled", or end.resolve's.
//   view.frame(columns, rows) → its lines     view.press(key) → a status when that ends it
//   hook({ draw, end, safely, busy, outside }) → { after, stop }: after() runs before each draw a key brings
//     busy(f)     f holds everything up (a download): Ctrl+C works meanwhile. Redraw before it
//     outside(f)  f has the terminal as it was, and the view comes back after it
export async function runScreen(view, hook = () => ({}), { input = process.stdin, output = process.stdout } = {}) {
  if (!interactive(input, output)) throw new Error("it asks in a terminal")
  const color = colored(output), decoder = new StringDecoder("utf8")
  let shown = [], pending = "", timer = null, entered = false, dropping = false, end
  const ended = new Promise((resolve, reject) => { end = { resolve, reject } })

  // only the lines that changed, in one go: no flicker
  const draw = all => {
    if (!entered) return
    const columns = output.columns || 80, rows = output.rows || 24
    const lines = view.frame(columns, rows).map(l => paint(l, columns, color))
    let out = ""
    for (let i = 0; i < rows; i++) {
      const l = lines[i] || { out: "", width: 0 }
      if (!all && shown[i] === l.out) continue
      shown[i] = l.out
      out += `\x1b[${i + 1};1H${l.out}` + (l.width < columns ? "\x1b[K" : "")
    }
    shown.length = rows
    if (out) output.write("\x1b[?2026h" + out + "\x1b[?2026l")
  }

  const safely = f => { try { return f() } catch (e) { end.reject(e) } }
  let hooks = {}
  const take = keys => safely(() => {
    for (const k of keys) {
      const status = view.press(k)
      if (status) return end.resolve(status)
      hooks.after?.()
    }
    if (keys.length) draw()
  })
  const typed = data => {
    if (dropping) return
    clearTimeout(timer)
    const r = readKeys(pending + decoder.write(data))
    pending = r.rest
    if (pending) timer = setTimeout(() => {
      const esc = pending === "\x1b"
      pending = ""
      if (esc) take(["esc"])
    }, ESC_WAIT)
    take(r.keys)
  }

  // what was typed before the view, or while something held it up, answers nothing: dropped from the terminal itself
  // (node has no flush; without a /dev/tty there is nothing to do). Ctrl+C is the exception: it always cancels
  const dropKeys = () => {
    let tty, stop = false
    clearTimeout(timer)
    pending = ""
    dropping = true   // read() tells "data" too
    for (let d; (d = input.read()) !== null;) stop ||= d.includes("\x03")
    dropping = false
    try {
      tty = fs.openSync("/dev/tty", fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOCTTY)
      for (let b = Buffer.alloc(1024), n; (n = fs.readSync(tty, b)) > 0;) stop ||= b.subarray(0, n).includes("\x03")
    } catch (e) {} finally { if (tty !== undefined) fs.closeSync(tty) }
    if (stop) end.resolve("cancelled")
  }

  const enter = () => {
    entered = true
    input.setRawMode(true)
    output.write(ENTER)
    input.resume()
  }
  const leave = () => {
    if (!entered) return
    entered = false
    clearTimeout(timer)
    // the terminal may be gone (HUP)
    try { input.setRawMode(false) } catch (e) {}
    try { output.write(LEAVE) } catch (e) {}
  }
  const restore = () => { if (entered) hooks.stop?.(); leave() }
  const stty = word => spawnSync("stty", [word], { stdio: ["inherit", "ignore", "ignore"] })
  // a signal that came meanwhile is heard when this one waits
  const heard = () => new Promise(done => setTimeout(done, 0))
  const busy = async f => {
    // still raw, so nothing typed shows; only Ctrl+C is a signal
    stty("isig")
    try { return f() } finally {
      stty("-isig")
      dropKeys()
      await heard()
    }
  }
  const outside = async f => {
    leave()
    input.pause()
    try { return f() } finally {
      await heard()
      enter()
      dropKeys()
      draw(true)
    }
  }

  const resized = () => safely(() => draw(true))
  const resumed = () => safely(() => { if (entered) { input.setRawMode(true); output.write(ENTER); draw(true) } })
  const gone = () => end.resolve("cancelled")
  const signalled = Object.entries(SIGNALS).map(([name, code]) => [name, () => {
    if (!code) return end.resolve("cancelled")
    restore()
    process.exit(code)
  }])
  try {
    for (const [name, f] of signalled) process.on(name, f)
    process.on("exit", restore)
    process.on("SIGCONT", resumed)
    output.on("resize", resized)
    output.on("error", gone)
    input.on("data", typed)
    input.on("end", gone)
    input.on("error", gone)
    enter()
    hooks = hook({ draw, end, safely, busy, outside }) || {}
    hooks.after?.()
    dropKeys()
    draw(true)
    return await ended
  } finally {
    restore()
    input.off("data", typed); input.off("end", gone); input.off("error", gone); input.pause()
    output.off("resize", resized); output.off("error", gone)
    for (const [name, f] of signalled) process.off(name, f)
    process.off("exit", restore)
    process.off("SIGCONT", resumed)
  }
}
