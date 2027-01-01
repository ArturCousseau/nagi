// A few fields in the terminal, on one screen: what was answered stays (✓), the one in hand has the ■, the next
// ones wait dimmed. nagi install tui|webapp (bin/nagi-shortcuts.mjs). docs/agents/system.md, "The form".
//
//   const { status, value } = await runForm({ title, phrase, fields: [{ id, label, waits }], last }, async form => …)
//     waits   what is dimmed in the field's place until its turn    last   what Enter does in the last field ("add")
//
// The function asks, one thing at a time; what it returns is `value`, with the status "done":
//   await form.ask(id, { value, placeholder, help, back })   → the text, or BACK (Esc, when back is true)
//   await form.choose(id, [name…], { back })                 → one of them, or BACK
//   await form.confirm(question, yes)                        → true or false
//   form.set(id, text)      answered, without asking         form.wrong(text)   why it is asked again
//   form.note(text)         a line to know                   await form.busy(text, f)   f takes its time (Ctrl+C works)
//   await form.outside(f)   f has the terminal               Ctrl+C, or Esc where there is no going back: "cancelled"
import { BOLD, DIM, EDGE, RED, buttonPair, clean, colored, logoFits, logoLines, runScreen, slice, width, wrap } from "./nagi-look.mjs"

export const BACK = Symbol("back")
const chars = t => [...t]

class Form {
  constructor(spec, color) {
    Object.assign(this, { spec, color, said: {}, now: null, error: "", told: "", working: "" })
    this.column = EDGE + 2 + Math.max(...spec.fields.map(f => width(f.label))) + 2
  }

  // ── what the function calls ──

  asked(id, more) { return new Promise(answer => { Object.assign(this, { now: { id, answer, ...more } }); this.io.draw() }) }
  ask(id, { value = "", placeholder = "", help = [], back = false } = {}) {
    delete this.said[id]
    const text = chars(clean(value))
    return this.asked(id, { text, at: text.length, placeholder, help, back })
  }
  choose(id, names, { back = false } = {}) { delete this.said[id]; return this.asked(id, { names, at: 0, back }) }
  confirm(question, yes) { return this.asked(null, { question, names: [yes, "Cancel"], at: 0 }) }
  set(id, text) { this.said[id] = text }
  wrong(text) { this.error = text }
  note(text) { this.told = text }
  async busy(text, f) {
    this.working = text
    this.io.draw()
    try { return await this.io.busy(f) } finally { this.working = "" }
  }
  outside(f) { return this.io.outside(f) }

  // ── the keys ──

  reply(answer, text) {
    const { id, answer: done } = this.now
    if (id && text !== undefined) this.said[id] = text
    Object.assign(this, { now: null, error: "" })
    done(answer)
  }

  press(key) {
    if (key === "ctrl+c") return "cancelled"
    const q = this.now
    // typed while it worked: nobody asked
    if (!q) return
    if (key === "esc") return q.question ? this.reply(false) : q.back ? this.reply(BACK) : "cancelled"
    if (q.names) return this.pressNames(q, key)
    if (key === "enter") { const text = q.text.join(""); return this.reply(text, text.trim() || q.placeholder) }
    const put = c => { q.text.splice(q.at, 0, ...c); q.at += c.length }
    if (key === "left") q.at = Math.max(0, q.at - 1)
    else if (key === "right") q.at = Math.min(q.text.length, q.at + 1)
    else if (key === "home" || key === "\x01") q.at = 0
    else if (key === "end" || key === "\x05") q.at = q.text.length
    else if (key === "\x7f" || key === "\b") { if (q.at) q.text.splice(--q.at, 1) }
    else if (key === "delete" || key === "\x04") q.text.splice(q.at, 1)
    else if (key === "\x15") { q.text.splice(0, q.at); q.at = 0 }
    else if (key === "\x17") {
      const from = chars(q.text.slice(0, q.at).join("").replace(/\S*\s*$/, "")).length
      q.text.splice(from, q.at - from)
      q.at = from
    } else if (key === "space") put([" "])
    else if (chars(key).length === 1 && clean(key)) put([key])
  }

  pressNames(q, key) {
    const n = q.names.length
    if (["left", "up", "h", "k"].includes(key)) q.at = (q.at + n - 1) % n
    else if (["right", "down", "l", "j", "tab"].includes(key)) q.at = (q.at + 1) % n
    else if (q.question && (key === "y" || key === "n")) return this.reply(key === "y")
    else if (key === "enter") return q.question ? this.reply(q.at === 0) : this.reply(q.names[q.at], q.names[q.at])
  }

  // ── drawing ──

  // the text in hand with its cursor, the part of it that fits
  typed(q, room) {
    const mark = this.color ? c => [c, "7"] : c => ["▏" + (c === " " ? "" : c)]
    if (!q.text.length && q.placeholder) return [mark(chars(q.placeholder)[0]), [slice(q.placeholder.slice(1), room - 1), DIM]]
    let from = 0
    while (width(q.text.slice(from, q.at + 1).join("")) >= room) from++
    const after = slice(q.text.slice(q.at + 1).join(""), Math.max(0, room - 1 - width(q.text.slice(from, q.at + 1).join(""))))
    return [[q.text.slice(from, q.at).join("")], mark(q.text[q.at] || " "), [after]]
  }

  fieldLines(field) {
    const q = this.now?.id === field.id ? this.now : null, room = Math.max(8, this.columns - EDGE - this.column)
    const label = (mark, style, of) => [[" ".repeat(EDGE)], [mark, style], [field.label + " ".repeat(Math.max(1, this.column - EDGE - 2 - width(field.label))), of]]
    if (q?.names) return [[...label("■ ", RED, BOLD), ...buttonPair(q.names, q.at, this.color).slice(1)]]
    if (q) return [[...label("■ ", RED, BOLD), ...this.typed(q, room)]]
    if (this.said[field.id] !== undefined)
      return wrap(clean(this.said[field.id]), room).map((l, i) => i ? [[" ".repeat(this.column)], [l]] : [...label("✓ ", "", ""), [l]])
    return [[[" ".repeat(EDGE + 2)], [field.label.padEnd(this.column - EDGE - 2), DIM], [slice(field.waits || "", room), DIM]]]
  }

  frame(columns, rows) {
    this.columns = columns
    const { spec, now } = this, room = Math.max(8, columns - 2 * EDGE), blank = []
    const text = (t, style) => t.split("\n").flatMap(l => wrap(l, room - (l.length - l.trimStart().length)).map(x => [[" ".repeat(EDGE + l.length - l.trimStart().length)], [x, style]]))
    const fields = spec.fields.flatMap(f => this.fieldLines(f))
    const more = [...(this.error ? [blank, ...text(this.error, RED)] : []), ...(this.told ? [blank, ...text(this.told, DIM)] : []),
      ...(this.working ? [blank, ...text(this.working, DIM)] : []),
      ...(now?.help?.length ? [blank, ...now.help.flatMap(l => l ? text(l, DIM) : [blank])] : []),
      ...(now?.question ? [blank, ...text(now.question, BOLD), blank, buttonPair(now.names, now.at, this.color)] : [])]
    const enter = now?.question ? "choose" : now && spec.fields.at(-1).id === now.id ? spec.last : "next"
    const list = [...(now?.names ? ["←→ move"] : []), ...(now ? ["enter " + enter] : []), ...(now?.back ? ["esc back", "ctrl+c cancel"] : [now ? "esc cancel" : "ctrl+c cancel"])]
    const keys = wrap(list, room, " · ").map(l => [["  "], [l, DIM]])
    const head = wrap(spec.phrase, room).map(l => [["  "], [l]])
    const body = [...head, blank, ...fields, ...more, blank, ...keys]
    if (logoFits(body.length + 2, columns, rows)) return [blank, ...logoLines(), blank, ...body]
    const all = [blank, [["  "], [slice("凪  " + spec.title, room), BOLD]], blank, ...body]
    if (all.length <= rows) return all
    // too low: without the air, then without the keys and the help; the field in hand is what stays
    const tight = all.filter(l => l !== blank)
    if (tight.length <= rows) return tight
    const at = Math.max(0, tight.findIndex(l => l[1]?.[0] === "■ "))
    return tight.slice(Math.max(0, Math.min(at, tight.length - rows)))
  }
}

export async function runForm(spec, work) {
  const form = new Form(spec, colored(process.stdout))
  let value
  const status = await runScreen(form, io => {
    form.io = io
    Promise.resolve().then(() => work(form)).then(v => { value = v; io.end.resolve("done") }, io.end.reject)
  })
  return { status, value, said: form.said }
}
