// A set of questions in the terminal, on one screen: what was answered stays on top, the step in hand
// opens in its place, the next ones wait below, and the last screen is a summary with two buttons.
// Nothing here knows what is asked: the steps are data. docs/agents/system.md, "The steps screen".
//
//   const r = await runSteps({ title: ["Setup", "Default apps"], steps, summary })
//   r.status: "done" (confirmed) | "nothing" (there was nothing to change) | "cancelled";  r.answers: { id: … }
//
// The place ("2 of 8") is on the right of the title; with a single step there is none.
//
//   step      { id, label, about, many, options, start, answer, more }
//     about     one line: what it is for
//     many      several can be marked: the answer is a list
//     options   said => [{ id, name, about, origin, tag, locked, blocked, last }]
//                 origin   a short word of its own column ("AUR")    tag   the one that matters most, on the right
//                 locked   (many) always marked: why, said when one tries to unmark it
//                 blocked  can't be chosen: why, said when one tries     last   set apart, dimmed ("None")
//     start     said => the id the cursor starts on (many: the ids marked); the answer there is comes first
//     cursor    (many) said => the id the cursor starts on
//     answer    said => its text once answered (else the names chosen)
//     more      said => null, or a question that depends on the answer { id, about, options, start }: it opens
//               inside the same step and is not counted
//   summary   said => { changes: { step id: [parts] }, total, detail, yes, nothing, later }
//     changes   what changes, on the step's line; a step without any is dimmed
//     nothing   a text: there is nothing to do, any key ends
//     later     async signal => { total, detail }: what takes time to know; the screen doesn't wait
//   intro     (optional) { text: [lines], yes, no }: a page before the first step; "no" cancels
//   wait      (optional) { need, checking, text: [lines], ready }: a page after the summary's button, while what it
//             needs isn't there (a network). need: said => bool; ready: async signal => bool, asked again and again.
//             It goes on by itself; Esc is back at the summary, with every answer
//
// `said` is every answer so far, by id. Only the terminal's own ANSI colors; none with NO_COLOR.
// The terminal always comes back: at the end, on Ctrl+C (or Esc in the first step), TERM, HUP or an error.
import { StringDecoder } from "node:string_decoder"

// ── text ────────────────────────────────────────────────────────────────

const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u
const NONE = /[\p{Mn}\p{Me}\p{Cf}]/u
const chars = t => [...String(t)]
const cell = c => NONE.test(c) ? 0 : WIDE.test(c) ? 2 : 1
export const clean = t => String(t ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
// the columns a text takes: 凪 is two
export const width = t => chars(t).reduce((n, c) => n + cell(c), 0)

const slice = (t, w) => {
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
export const BOLD = "1", DIM = "2", RED = "1;31", BAND = "7"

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

// ── one step in one line ────────────────────────────────────────────────

const EDGE = 2         // the margin, on both sides
const LABEL = 4        // where a step's name starts
export const NOTHING = "–"    // the mark of an answer that is "None", at the end
const NAME = 14        // the least room for an option's name, with the space after it

// where the answers start, for these labels
export const answerColumn = labels => LABEL + Math.max(...labels.map(width)) + 3

// "✓ Video         Showtime            + install · new default", and more lines when it doesn't fit.
// row: { mark, label, answer, parts, dim, style }: parts at column `at`; style: of the mark and the parts
export function stepLines({ mark = "✓", label, answer, parts = [], dim, style = "" }, { column, at, columns }) {
  const right = columns - EDGE
  const room = parts.length ? Math.max(4, at - column - 2) : right - column
  const said = wrap(answer, room)
  const does = parts.length ? wrap(parts, Math.max(8, right - at), " · ") : []
  const out = []
  for (let i = 0; i < Math.max(1, said.length, does.length); i++) {
    out.push([[" ".repeat(EDGE)], i ? ["  "] : [pad(mark, 2), dim ? DIM : style], [pad(i ? "" : label, column - LABEL), DIM],
      [does[i] ? pad(said[i] || "", at - column) : said[i] || "", dim ? DIM : BOLD], [does[i] || "", style]])
  }
  return out
}

// the column of the parts: after the longest answer, but leaving them half the line
export const partsColumn = (answers, column, columns) =>
  Math.min(column + Math.max(18, ...answers.map(width)) + 2, Math.max(column + 12, Math.floor(columns / 2)))

// ── the screen, without a terminal ──────────────────────────────────────

export class Steps {
  constructor(spec) {
    this.spec = spec
    this.steps = spec.steps
    this.said = {}
    this.column = answerColumn(this.steps.map(s => s.label))
    this.title = "凪  " + spec.title.join(" › ")
    this.open(0)
    this.button = 0
    // a page of text over the steps: "intro", "wait" or none
    this.page = spec.intro ? "intro" : ""
  }

  // the question in hand: a step's own, or the one inside it; null at the summary
  get asked() { return this.inner || this.steps[this.at] || null }
  get first() { return this.at === 0 && !this.inner }

  open(at, inner = null) {
    Object.assign(this, { at, inner, note: "", top: 0, summary: null })
    const q = this.asked
    if (!q) return this.sum()
    this.options = q.options(this.said)
    // the answer there is, unless what was answered before took it off the list
    const old = this.said[q.id], start = q.many ? old ?? q.start?.(this.said) : this.options.some(o => o.id === old) ? old : q.start?.(this.said)
    this.marked = new Set(q.many ? [...this.options.filter(o => o.locked).map(o => o.id), ...(start || [])] : [])
    const on = q.many ? q.cursor?.(this.said) : start
    this.cursor = Math.max(0, this.options.findIndex(o => o.id === on))
  }

  sum() {
    this.button = 0
    this.summary = { ...this.spec.summary(this.said) }
  }

  next() {
    const more = this.inner ? null : this.steps[this.at].more?.(this.said)
    if (more) this.open(this.at, more)
    else this.open(this.at + 1)
  }

  back() {
    if (this.first) return
    if (this.inner) return this.open(this.at)
    const step = this.steps[this.at - 1]
    this.open(this.at - 1, step.more?.(this.said) || null)
  }

  // → "done", "nothing" or "cancelled" when it ends
  press(key) {
    if (key === "ctrl+c") return "cancelled"
    if (this.page) return this.pressPage(key)
    if (key === "esc" && this.first) {
      if (!this.spec.intro) return "cancelled"
      return void Object.assign(this, { page: "intro", button: 0 })
    }
    if (key === "esc") return void this.back()
    if (this.summary) return this.pressButton(key)
    this.note = ""
    const o = this.options[this.cursor], many = this.asked.many
    if (key === "up" || key === "k") this.cursor = Math.max(0, this.cursor - 1)
    else if (key === "down" || key === "j") this.cursor = Math.min(this.options.length - 1, this.cursor + 1)
    else if (key === "home") this.cursor = 0
    else if (key === "end") this.cursor = this.options.length - 1
    else if (many && (key === "tab" || key === "space")) {
      if (o.locked || o.blocked) this.note = o.name + ": " + (o.locked || o.blocked)
      else if (!this.marked.delete(o.id)) this.marked.add(o.id)
    } else if (key === "enter") {
      if (!many && o.blocked) return void (this.note = o.name + ": " + o.blocked)
      this.said[this.asked.id] = many ? this.options.filter(x => this.marked.has(x.id)).map(x => x.id) : o.id
      this.next()
    }
  }

  pressPage(key) {
    if (this.page === "wait") {
      if (key === "esc") Object.assign(this, { page: "", waited: false })
      return
    }
    if (key === "esc") return "cancelled"
    if (["left", "h", "up", "k"].includes(key)) this.button = 0
    else if (["right", "l", "down", "j"].includes(key)) this.button = 1
    else if (key === "tab") this.button = 1 - this.button
    else if (key === "enter") {
      if (this.button) return "cancelled"
      this.page = ""
    }
  }

  pressButton(key) {
    if (this.summary.nothing) return "nothing"
    if (key === "up" || key === "k") this.top = Math.max(0, this.top - 1)
    else if (key === "down" || key === "j") this.top++
    else if (key === "left" || key === "h") this.button = 0
    else if (key === "right" || key === "l") this.button = 1
    else if (key === "tab") this.button = 1 - this.button
    else if (key === "enter") {
      if (this.button === 0) {
        if (!this.spec.wait?.need(this.said)) return "done"
        // `waited`: it was looked at, and it isn't there
        return void Object.assign(this, { page: "wait", waited: false })
      }
      this.back()
    }
  }

  answer(step) {
    if (step.answer) return clean(step.answer(this.said))
    const ids = [this.said[step.id]].flat()
    return step.options(this.said).filter(o => ids.includes(o.id)).map(o => clean(o.name)).join(", ")
  }

  // the answer is the option set apart, "None"
  none(step) { return step.options(this.said).some(o => o.last && o.id === this.said[step.id]) }

  // ── drawing ──

  // → `rows` lines at most, each a list of [text, style]
  frame(columns, rows) {
    this.columns = columns
    this.right = Math.max(8, columns - EDGE)
    return (this.page ? this.pageFrame(rows) : this.summary ? this.summaryFrame(rows) : this.stepFrame(rows)).slice(0, Math.max(1, rows))
  }

  header(place) {
    const title = cut(this.title, this.right - EDGE - width(place) - 2)
    return [[" ".repeat(EDGE)], [title, BOLD], [" ".repeat(Math.max(1, this.right - EDGE - width(title) - width(place)))], [place, DIM]]
  }
  rule() { return [["  "], ["─".repeat(this.right - EDGE), DIM]] }
  keys(list) { return wrap(list, this.right - EDGE, " · ").map(l => [["  "], [l, DIM]]) }

  buttons(yes, no) {
    const button = (t, i) => [this.button === i ? "› " + t + "  " : "  " + t + "  ", this.button === i ? "1;7" : ""]
    return [["  "], button(yes, 0), ["  "], button(no, 1)]
  }

  // the intro, or what is waited for
  pageFrame(rows) {
    const intro = this.page === "intro" ? this.spec.intro : null, wait = this.spec.wait, blank = []
    const text = intro ? intro.text : this.waited ? wait.text : [wait.checking]
    const lines = text.flatMap((t, i) => wrap(t, this.right - EDGE).map(l => [["  "], [l, !intro && !i ? BOLD : ""]]))
    const keys = this.keys(intro ? ["←→ move", "enter choose", "esc " + intro.no.toLowerCase()] : ["esc back", "ctrl+c cancel"])
    const top = [blank, this.header(""), blank, ...lines, ...(intro ? [blank, this.buttons(intro.yes, intro.no)] : [])], bottom = [this.rule(), ...keys]
    // too low: without the keys, then without the air
    if (top.length + bottom.length > rows) bottom.length = 0
    if (top.length > rows) return top.filter(l => l !== blank)
    return [...top, ...Array(rows - top.length - bottom.length).fill(blank), ...bottom]
  }

  stepKeys(q, first) {
    return this.keys(["↑↓ move", ...(q.many ? ["space mark", "enter continue"] : ["enter choose"]), ...(first && !this.spec.intro ? ["esc cancel"] : ["esc back", "ctrl+c cancel"])])
  }

  // the lines above the options: the step's name and what it is for; inside it, its answer and the question
  head(step, inner) {
    const mark = [["  "], ["■ ", RED], [pad(clean(step.label), this.column - LABEL), BOLD]]
    const text = t => wrap(t, this.right - this.column)
    if (!inner) return text(step.about).map((l, i) => i ? [[" ".repeat(this.column)], [l]] : [...mark, [l]])
    return [[...mark, [cut(this.answer(step), this.right - this.column), BOLD]], ...text(inner.about).map(l => [[" ".repeat(this.column)], [l]])]
  }

  // what was answered, in n lines: when they are fewer, the oldest share the first
  answered(n) {
    const steps = this.steps.slice(0, this.at), hidden = steps.length > n ? steps.splice(0, steps.length - n + 1) : []
    const place = { column: this.column, at: 0, columns: this.columns }
    const line = (label, answer, dim) => {
      const l = stepLines({ label, answer: cut(answer, this.right - this.column) }, place)[0]
      return dim ? l.map(([t, style]) => [t, style === BOLD ? DIM : style]) : l
    }
    return [...(hidden.length ? [line(hidden.length + " done", hidden.map(s => this.answer(s)).join(" · "))] : []), ...steps.map(s => line(clean(s.label), this.answer(s), this.none(s)))]
  }

  stepFrame(rows) {
    const step = this.steps[this.at], blank = [], keys = this.stepKeys(this.asked, this.first)
    const head = this.head(step, this.inner)
    const note = this.note ? wrap(this.note, this.right - LABEL).map(l => [["    "], [l, RED]]) : []
    const waiting = this.steps.slice(this.at + 1).map(s => clean(s.label)).join(" · ")
    const n = this.options.length
    const has = { air: 1, header: 1, gapHeader: 1, done: this.at, gapDone: this.at ? 1 : 0, head: head.length, gapHead: 1, apart: this.options.some(o => o.last) ? 1 : 0,
      gapNote: note.length ? 1 : 0, note: note.length, gapNext: 1, next: waiting ? 1 : 0, rule: 1, keys: keys.length }
    const used = () => Object.values(has).reduce((a, b) => a + b, 0)
    // the bottom is the window's: from one step to the next it stays in place
    const H = rows
    // too low: the line over the title goes first, then the answers and the next ones give way, then the
    // other blank lines, then the options scroll
    const least = () => used() + n > H
    if (least()) has.air = 0
    while (least() && has.done > 1) has.done--
    for (const k of ["gapNext", "apart", "next", "gapNote", "gapHead", "done", "gapDone", "gapHeader", "rule", "header"]) {
      if (least()) has[k] = 0
      if (k === "done" && !has.done) has.gapDone = 0
    }
    while (used() + 1 > H && has.keys) has.keys--
    while (used() + 1 > H && has.head > 1) has.head--
    while (used() + 1 > H && has.note) has.note--
    const shown = Math.max(1, Math.min(n, H - used()))
    this.top = Math.min(Math.max(0, this.cursor - shown + 1, Math.min(this.top, this.cursor)), n - shown)
    if (shown < n) {
      const where = `${this.top + 1}-${this.top + shown} of ${n}`, l = paint(head[0], this.right - width(where) - 2, false)
      head[0] = [...clip(head[0], this.right - width(where) - 2), [" ".repeat(this.right - l.width - width(where))], [where, DIM]]
    }
    const list = this.optionLines().slice(this.top, this.top + shown)
    if (has.apart && this.options.at(-1).last) list.splice(-1, 0, blank)
    const top = [...(has.air ? [blank] : []), ...(has.header ? [this.header(this.steps.length > 1 ? `${this.at + 1} of ${this.steps.length}` : "")] : []), ...(has.gapHeader ? [blank] : []), ...(has.done ? this.answered(has.done) : []),
      ...(has.gapDone ? [blank] : []), ...head.slice(0, has.head), ...(has.gapHead ? [blank] : []), ...list, ...(has.gapNote ? [blank] : []), ...note.slice(0, has.note)]
    const bottom = [...(has.next ? [[["    "], [cut(waiting, this.right - LABEL), DIM]]] : []), ...(has.rule ? [this.rule()] : []), ...keys.slice(0, has.keys)]
    return [...top, ...Array(Math.max(0, H - top.length - bottom.length)).fill(blank), ...bottom]
  }

  optionLines() {
    const many = this.asked.many, start = many ? 10 : 6, options = this.options
    const longest = k => Math.max(0, ...options.map(o => width(clean(o[k]))))
    // the tags' column is the same in every step
    const tagW = Math.max(0, ...this.steps.flatMap(s => s.options(this.said)).concat(options).map(o => width(clean(o.tag))))
    const originW = longest("origin"), room = this.right - start - 1
    const ends = (tagW ? tagW + 2 : 0) + (originW ? originW + 2 : 0)
    const nameW = Math.max(6, Math.min(Math.max(NAME - 2, longest("name")), room - ends - Math.min(20, longest("about"))))
    const aboutW = Math.max(0, room - nameW - 2 - ends)
    return options.map((o, i) => {
      const on = i === this.cursor, dim = o.last || (o.blocked ? DIM : "")
      const line = [[on ? "› " : "  "], ...(many ? [[this.marked.has(o.id) ? "[✓] " : "[ ] ", this.marked.has(o.id) ? "" : DIM]] : []),
        [pad(clean(o.name), nameW), dim ? DIM : BOLD], ["  "], [pad(clean(o.about), aboutW), dim ? DIM : ""],
        ...(originW ? [["  "], [pad(clean(o.origin), originW), DIM]] : []), ...(tagW ? [["  "], [pad(clean(o.tag), tagW), DIM]] : []), [" "]]
      // the band: the two colors swapped; nothing is dimmed on it, so it reads in any palette
      return on ? [["  "], ["  ", BAND], ...line.map(([t, style]) => [t, style === BOLD ? "1;7" : BAND])] : [["    "], ...line]
    })
  }

  summaryFrame(rows) {
    const s = this.summary, blank = []
    const answers = this.steps.map(x => this.answer(x)), changes = this.steps.map(x => s.changes?.[x.id] || [])
    const at = partsColumn(answers.filter((_, i) => changes[i].length), this.column, this.columns)
    const lines = this.steps.flatMap((x, i) => stepLines({ mark: this.none(x) ? NOTHING : "✓", label: clean(x.label), answer: answers[i], parts: changes[i], dim: !changes[i].length }, { column: this.column, at, columns: this.columns }))
    const text = (t, style) => t ? wrap(t, this.right - EDGE).map(l => [["  "], [l, style]]) : []
    const total = s.nothing ? text(s.nothing, BOLD) : text(s.total, BOLD)
    // its line is there from the start: nothing moves when the size comes
    const detail = s.nothing ? [] : s.detail || s.later ? [text(s.detail || "Working out the size…", DIM)[0]] : []
    const buttons = s.nothing ? [] : [this.buttons(s.yes, "Back")]
    const keysFor = scrolls => this.keys(s.nothing ? ["enter close", "esc back"] : [...(scrolls ? ["↑↓ scroll"] : []), "←→ move", "enter choose", "esc back", "ctrl+c cancel"])
    let keys = keysFor(false)
    // the rule and the keys at the bottom are where the steps have them
    const has = { air: 1, header: 1, gapHeader: 1, line: 1, total: total.length, detail: detail.length, gapButtons: buttons.length, buttons: buttons.length, gapKeys: 1, rule: 1, keys: keys.length }
    const used = () => Object.values(has).reduce((a, b) => a + b, 0)
    const H = rows, spare = ["air", "gapKeys", "gapButtons", "gapHeader"]
    for (const k of [...spare, "line", "detail", "header", "rule", "total"]) if (used() + (spare.includes(k) ? lines.length : Math.min(lines.length, 3)) > H) has[k] = 0
    const shown = Math.max(0, Math.min(lines.length, H - used()))
    this.top = Math.min(this.top, lines.length - shown)
    if (shown < lines.length) keys = keysFor(true).slice(0, has.keys)
    const top = [...(has.air ? [blank] : []), ...(has.header ? [this.header("Summary")] : []), ...(has.gapHeader ? [blank] : []), ...lines.slice(this.top, this.top + shown),
      ...(has.line ? [this.rule()] : []), ...total.slice(0, has.total), ...detail.slice(0, has.detail), ...(has.gapButtons ? [blank] : []), ...buttons]
    const bottom = [...(has.gapKeys ? [blank] : []), ...(has.rule ? [this.rule()] : []), ...keys]
    return [...top, ...Array(Math.max(0, H - top.length - bottom.length)).fill(blank), ...bottom]
  }
}

// a line cut at w columns, still in pieces
function clip(line, w) {
  const out = []
  let at = 0
  for (const [t, style] of line) {
    const s = slice(t, w - at)
    at += width(s)
    out.push([s, style])
  }
  return out
}

// ── the keys ────────────────────────────────────────────────────────────

const CSI = { A: "up", B: "down", C: "right", D: "left", H: "home", F: "end" }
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
      const key = CSI[seq[2] || seq[3]]
      if (key) keys.push(key)
      text = text.slice(seq[0].length)
    } else if (/^\x1b(?:\[[0-9;:?<>=]*[ -/]*|O)?$/.test(text)) break   // Esc, or a key cut in half
    else if (text[1] === "\x1b") { keys.push("esc"); text = text.slice(1) }
    else text = text.slice(1 + (chars(text.slice(1))[0] || "").length)       // alt and a key: none of ours
  }
  return { keys, rest: text }
}

// ── the terminal ────────────────────────────────────────────────────────

const LOOK_AGAIN = 2000    // ms, between two looks at what is waited for
const ESC_WAIT = 50    // ms: Esc by itself, or the start of an arrow
const ENTER = "\x1b[?1049h\x1b[2J\x1b[?25l\x1b[?7l"
const LEAVE = "\x1b[?7h\x1b[?25h\x1b[0m\x1b[?1049l"
const SIGNALS = { SIGTERM: 143, SIGHUP: 129, SIGINT: 0 }

export const interactive = (input = process.stdin, output = process.stdout) => !!(input.isTTY && output.isTTY) && process.env.TERM !== "dumb"

export async function runSteps(spec, { input = process.stdin, output = process.stdout } = {}) {
  if (!interactive(input, output)) throw new Error("it asks in a terminal")
  const steps = new Steps(spec), color = colored(output), decoder = new StringDecoder("utf8")
  let shown = [], pending = "", timer = null, summary = null, abort = null, waiting = null, entered = false, end
  const ended = new Promise((resolve, reject) => { end = { resolve, reject } })

  // only the lines that changed, in one go: no flicker
  const draw = all => {
    const columns = output.columns || 80, rows = output.rows || 24
    const lines = steps.frame(columns, rows).map(l => paint(l, columns, color))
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

  // what the summary takes time to know
  const work = () => {
    if (steps.summary === summary) return
    abort?.abort()
    abort = null
    summary = steps.summary
    if (!summary?.later || summary.nothing) return
    const mine = summary, a = abort = new AbortController()
    Promise.resolve().then(() => mine.later(a.signal)).then(r => r || {}, () => ({})).then(r => {
      if (steps.summary !== mine || a.signal.aborted) return
      Object.assign(mine, { detail: "" }, r, { later: null })
      // the line stays, so that nothing moves
      if (!mine.detail) mine.detail = " "
      safely(() => draw())
    })
  }

  // the wait page: asked until it is there, or the page is left
  const watch = () => {
    if (steps.page !== "wait") { waiting?.abort(); waiting = null; return }
    if (waiting) return
    const { signal } = waiting = new AbortController()
    const look = async () => {
      const ready = await Promise.resolve(spec.wait.ready(signal)).catch(() => false)
      if (signal.aborted) return
      if (ready) return end.resolve("done")
      steps.waited = true
      safely(() => draw())
      setTimeout(() => { if (!signal.aborted) look() }, LOOK_AGAIN).unref()
    }
    look()
  }

  const safely = f => { try { return f() } catch (e) { end.reject(e) } }
  const take = keys => safely(() => {
    for (const k of keys) {
      const status = steps.press(k)
      if (status) return end.resolve(status)
      work()
      watch()
    }
    if (keys.length) draw()
  })
  const typed = data => {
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

  const restore = () => {
    if (!entered) return
    entered = false
    clearTimeout(timer)
    abort?.abort()
    waiting?.abort()
    // the terminal may be gone (HUP)
    try { input.setRawMode(false) } catch (e) {}
    try { output.write(LEAVE) } catch (e) {}
  }
  const resized = () => safely(() => draw(true))
  const resumed = () => safely(() => { input.setRawMode(true); output.write(ENTER); draw(true) })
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
    entered = true
    input.setRawMode(true)
    output.write(ENTER)
    output.on("resize", resized)
    output.on("error", gone)
    input.on("data", typed)
    input.on("end", gone)
    input.on("error", gone)
    input.resume()
    work()
    draw(true)
    return { status: await ended, answers: steps.said }
  } finally {
    restore()
    input.off("data", typed); input.off("end", gone); input.off("error", gone); input.pause()
    output.off("resize", resized); output.off("error", gone)
    for (const [name, f] of signalled) process.off(name, f)
    process.off("exit", restore)
    process.off("SIGCONT", resumed)
  }
}
