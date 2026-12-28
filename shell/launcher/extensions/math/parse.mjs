// Understands what was typed before `qalc` sees it (47b). read(text) →
//   { kind: "conversion", left, expr, target, currency }  a conversion: `expr` is always
//       "<quantity> to -<unit>" (the "-" keeps qalc from mixing units: "62 mi + 241 yd")
//   { kind: "calc", left, expr, target, currency }        a sum (target: its first unit, or null)
//   { kind: "no", why }                                   not a calculation; why: a short reason ("" none)
// `left` is what was typed, tidied up. Numbers: "1,5" and "1.5" are the same; a thousands
// separator only where it can't be anything else ("1.234,56", "1,234,567").
// Pure: no process, no files (tests/launcher/math.test.mjs).
import { lookup, times, sameDim, written } from "./units.mjs"

const CONNECTORS = new Set(["in", "to", "as", "into", "em", "para", "=", "->"])
const CONSTANTS = { pi: "π", "π": "π", tau: "τ", "τ": "τ", phi: "φ", e: "e" }
const QALC_CONSTANT = { "π": "pi", "τ": "(2*pi)", "φ": "golden", e: "e" }
// functions, and how many arguments they take: with more than one, a "," splits them
const FUNCTIONS = { sqrt: 1, cbrt: 1, abs: 1, sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, sinh: 1, cosh: 1, tanh: 1, ln: 1, exp: 1,
  floor: 1, ceil: 1, log10: 1, log2: 1, factorial: 1, log: 2, round: 2, root: 2, max: 9, min: 9, gcd: 9, lcm: 9, mod: 2, rem: 2 }
const SUPER = { "²": 2, "³": 3, "⁴": 4, "⁻¹": -1, "⁻²": -2, "⁻³": -3 }

class No extends Error {}
const no = why => { throw new No(why || "") }

// "1.234,56" → "1234.56"; null: can't be a number (an address, a version)
export function number(text) {
  const m = /^([\d.,]+)([eE][+-]?\d+)?$/.exec(text)
  if (!m) return null
  let n = m[1]
  const dots = n.split(".").length - 1
  const commas = n.split(",").length - 1
  const grouped = (s, c) => new RegExp("^\\d{1,3}(\\" + c + "\\d{3})+$").test(s)
  if (dots > 0 && commas > 0) {
    const dec = n.lastIndexOf(".") > n.lastIndexOf(",") ? "." : ","
    const [whole, frac, more] = n.split(dec)
    if (more !== undefined || !grouped(whole, dec === "." ? "," : ".") || !/^\d+$/.test(frac)) return null
    n = whole.replace(/[.,]/g, "") + "." + frac
  } else if (dots > 1 || commas > 1) {
    if (!grouped(n, dots > 1 ? "." : ",")) return null
    n = n.replace(/[.,]/g, "")
  } else {
    n = n.replace(",", ".")
    if (n.startsWith(".")) n = "0" + n
    if (n.endsWith(".") || !/^\d+(\.\d+)?$/.test(n)) return null
  }
  return n + (m[2] ? m[2].toLowerCase().replace("+", "") : "")
}

// ---- tokens: { t: num | id | op, v, at, end }
function tokens(s) {
  const out = []
  const re = /\s+|(?<num>(?:\d[\d.,]*|[.,]\d+)(?:[eE][+-]?\d+(?![A-Za-z\d]))?)|(?<cur>(?:US|CA|AU|NZ|HK|MX|[RUAC])\$|[$€£¥₿₹₩₺₪₽₫₲₱₴฿])|(?<op>->|→|\*\*|[-+*/^×÷·−–()%!=?;])|(?<sup>⁻?[¹²³⁴])|(?<id>[°º]?\p{L}[\p{L}\p{M}_]*(?:\d+(?=\s*\())?|[°º″′"])/uy
  let at = 0
  while (at < s.length) {
    re.lastIndex = at
    const m = re.exec(s)
    if (!m) no()
    const g = m.groups
    const end = re.lastIndex
    if (g.num !== undefined) {
      // a comma or a dot that ends the number isn't part of it: "max(1, 5)"
      const v = g.num.replace(/[.,]+$/, "")
      out.push({ t: "num", v, at, end: at + v.length })
      if (v.length < g.num.length) {
        if (g.num.slice(v.length) !== ",") no()
        out.push({ t: "op", v: ",", at: end - 1, end })
      }
    } else if (g.cur !== undefined) out.push({ t: "id", v: g.cur, at, end, sign: true })
    else if (g.sup !== undefined) out.push({ t: "sup", v: g.sup, at, end })
    else if (g.op !== undefined) out.push({ t: "op", v: { "→": "->", "**": "^", "×": "*", "·": "*", "÷": "/", "−": "-", "–": "-" }[g.op] || g.op, at, end })
    else if (g.id !== undefined) {
      // "3x4": times, between two numbers
      const last = out[out.length - 1]
      if (/^x$/i.test(g.id) && last && (last.t === "num" || last.v === ")") && /^\s*[\d(]/.test(s.slice(end))) out.push({ t: "op", v: "*", at, end })
      else out.push({ t: "id", v: g.id, at, end })
    }
    at = end
  }
  return out
}

// ---- a sum: a recursive descent that writes qalc's expression and the tidy text
// a parsed part: { q, text, dim (null: not known), currency, op: had an operation, level, amount? }
class Parser {
  constructor(toks, pick) {
    this.toks = toks
    this.i = 0
    this.pick = pick || (() => true)  // which meaning of an ambiguous unit
  }
  peek(n = 0) { return this.toks[this.i + n] || { t: "end", v: "" } }
  is(v) { const k = this.peek(); return k.t === "op" && k.v === v }
  take(v) { if (!this.is(v)) no(); this.i++ }
  get done() { return this.i >= this.toks.length }

  unitOf(tok) {
    if (tok.t !== "id") return null
    const all = lookup(tok.v)
    return all.find(this.pick) || all[0] || null
  }

  power() {
    let n = 1
    const k = this.peek()
    if (k.t === "sup") { this.i++; return SUPER[k.v] || no() }
    if (this.is("^")) {
      const neg = this.peek(1).v === "-"
      const e = this.peek(neg ? 2 : 1)
      if (e.t !== "num" || !/^\d$/.test(e.v)) no()
      this.i += neg ? 3 : 2
      n = neg ? -Number(e.v) : Number(e.v)
    } else if (k.t === "num" && /^[23]$/.test(k.v) && this.i > 0 && this.toks[this.i - 1].end === k.at) {
      this.i++  // "m2", "ft3"
      n = Number(k.v)
    }
    return n
  }

  // "km", "km/h", "m^2", "kg*m/s2" → { q, text, dim, unit (a single one) } or null
  units() {
    const first = this.unitOf(this.peek())
    if (!first) return null
    let q = "", text = "", dim = {}, count = 0, sign = 1, single = null
    for (;;) {
      const u = this.unitOf(this.peek())
      this.i++
      const n = this.power()
      const compound = /\//.test(u.q)
      q += (compound ? "(" + u.q + ")" : u.q) + (n !== 1 ? "^" + n : "")
      text += u.symbol + (n === 1 ? "" : n === 2 ? "²" : n === 3 ? "³" : "^" + n)
      dim = times(dim, u.dim, n * sign)
      single = count === 0 && n === 1 ? u : null
      count++
      const next = this.peek(1)
      if ((this.is("/") || this.is("*") || this.word("per", "por")) && this.unitOf(next) && !this.func(next, 1)) {
        sign = this.is("*") ? 1 : -1
        q += sign === 1 ? "*" : "/"
        text += sign === 1 ? "·" : "/"
        this.i++
      } else return { q, text, dim, unit: single, currency: this.money }
    }
  }
  word(...w) { const k = this.peek(); return k.t === "id" && w.includes(k.v.toLowerCase()) }
  func(tok, ahead = 0) { return tok.t === "id" && Object.hasOwn(FUNCTIONS, tok.v.toLowerCase()) && this.peek(ahead + 1).v === "(" }

  // a number with what follows it: "20%", "5!", "10 cm", "R$ 50"
  primary(comma) {
    const k = this.peek()
    if (k.t === "num") return this.amount(null)
    if (k.t === "id") {
      if (this.func(k)) {
        const name = k.v.toLowerCase()
        const most = FUNCTIONS[name]
        this.i += 2
        const args = [this.expr(most > 1)]
        while (this.is(",") || this.is(";")) {
          this.i++
          args.push(this.expr(most > 1))
        }
        this.take(")")
        if (args.length > most) no()
        return { q: name + "(" + args.map(a => a.q).join("; ") + ")", text: name + "(" + args.map(a => a.text).join(", ") + ")",
                 dim: null, currency: args.some(a => a.currency), op: true }
      }
      if (k.sign) {
        const u = this.unitOf(k)
        if (!u || this.peek(1).t !== "num") no()
        this.i++
        return this.amount(u)
      }
      const c = CONSTANTS[k.v.toLowerCase()]
      if (c && !(k.v === "E")) {
        this.i++
        return { q: QALC_CONSTANT[c], text: c, dim: {}, currency: false, op: false, constant: true }
      }
      no()
    }
    if (this.is("(")) {
      this.i++
      const e = this.expr(false)
      this.take(")")
      const u = this.units()
      return { q: "(" + e.q + ")" + (u ? "*(" + u.q + ")" : ""), text: "(" + e.text + ")" + (u ? " " + u.text : ""), dim: u ? null : e.dim,
               currency: e.currency || (u ? money(u) : false), op: e.op }
    }
    return no()
  }

  // sign: the currency written before the number
  amount(sign) {
    const k = this.peek()
    const raw = k.v
    this.i++
    let n = number(raw)
    if (n === null) no()
    // money has no thousandths: "1.500 reais", "$1,234" are thousands
    const cash = u => { if (/^\d{1,3}[.,]\d{3}$/.test(raw)) n = raw.replace(/[.,]/, ""); return u }
    const one = (u, text, q, dim) => (this.first = this.first || u, { q: q || "(" + n + " " + u.q + ")", text, dim: dim || u.dim, currency: money(u), op: false, amount: true })
    if (sign) return one(cash(sign), moneyText(n, sign))
    if (this.is("%") && !["num"].includes(this.peek(1).t) && this.peek(1).v !== "(") {
      this.i++
      return { q: "(" + n + "/100)", text: n + "%", dim: {}, currency: false, op: false, percent: n }
    }
    if (this.is("!")) {
      this.i++
      return { q: "(" + n + "!)", text: n + "!", dim: {}, currency: false, op: true }
    }
    const next = this.peek()
    if (next.t === "id" && !this.func(next) && !(Object.hasOwn(CONSTANTS, next.v.toLowerCase()) && lookup(next.v).length === 0)) {
      const u = this.units()
      if (!u) no()
      if (u.unit && u.unit.currency) return one(cash(u.unit), moneyText(n, u.unit))
      return one(u, n + (u.text === "°" ? "" : " ") + u.text)
    }
    return { q: n, text: n, dim: {}, currency: false, op: false, number: true }
  }

  factor(comma) {
    if (this.is("-") || this.is("+")) {
      const s = this.peek().v
      this.i++
      const f = this.factor(comma)
      // "-5 °C" is a temperature, not minus one
      if (s === "-" && f.amount && /^\(\d/.test(f.q)) return { ...f, q: "(-" + f.q.slice(1), text: "-" + f.text }
      return { ...f, q: s === "-" ? "(-" + f.q + ")" : f.q, text: (s === "-" ? "-" : "") + f.text, percent: undefined, number: false }
    }
    const base = this.primary(comma)
    if (this.is("^") || this.peek().t === "sup") {
      let ex
      if (this.is("^")) {
        this.i++
        ex = this.factor(comma)
      } else {
        const v = String(SUPER[this.peek().v] || no())
        this.i++
        ex = { q: v, text: v, currency: false }
      }
      return { q: base.q + "^(" + ex.q + ")", text: base.text + "^" + ex.text, dim: Object.keys(base.dim || { x: 1 }).length ? null : {},
               currency: base.currency || ex.currency, op: true }
    }
    return base
  }

  term(comma) {
    let a = this.factor(comma)
    for (;;) {
      const k = this.peek()
      if (this.is("*") || this.is("/") || (this.is("%") && (this.peek(1).t === "num" || this.peek(1).v === "("))) {
        this.i++
        const b = this.factor(comma)
        const op = k.v
        a = { q: a.q + op + b.q, text: a.text + " " + (op === "*" ? "×" : op) + " " + b.text,
              dim: a.dim && b.dim && op !== "%" ? times(a.dim, b.dim, op === "/" ? -1 : 1) : null, currency: a.currency || b.currency, op: true }
      } else if (a.amount && k.t === "num") {
        // "5 ft 3 in": one amount in two units
        const b = this.factor(comma)
        if (!b.amount || !sameDim(a.dim, b.dim)) no()
        a = { ...a, q: "(" + a.q + "+" + b.q + ")", text: a.text + " " + b.text }
      } else if (!a.amount && (k.v === "(" || (k.t === "id" && (this.func(k) || (CONSTANTS[k.v.toLowerCase()] && a.number))))) {
        // "2(3+4)", "2 pi"
        const b = this.factor(comma)
        a = { q: a.q + "*" + b.q, text: a.text + (b.constant ? "" : " ") + b.text, dim: null, currency: a.currency || b.currency, op: true }
      } else return a
    }
  }

  expr(comma) {
    if (comma) this.splitCommas()
    let a = this.term(comma)
    while (this.is("+") || this.is("-")) {
      const op = this.peek().v
      this.i++
      const b = this.term(comma)
      // "350 + 10%": ten percent of what is there
      const q = b.percent !== undefined ? "((" + a.q + ")*(1" + op + b.percent + "/100))" : a.q + op + b.q
      if (b.percent === undefined && a.dim && b.dim && !sameDim(a.dim, b.dim)) no("Those units don't add up")
      a = { q, text: a.text + " " + op + " " + b.text, dim: a.dim, currency: a.currency || b.currency, op: true }
    }
    return a
  }

  // max(1,5): the "," of a number is the one between two arguments here
  splitCommas() {
    const k = this.peek()
    if (k.t !== "num" || !k.v.includes(",")) return
    const parts = k.v.split(",")
    const out = []
    parts.forEach((p, n) => {
      if (n > 0) out.push({ t: "op", v: ",", at: k.at, end: k.at })
      out.push({ t: "num", v: p, at: k.at, end: k.end })
    })
    this.toks.splice(this.i, 1, ...out)
  }
}

const money = u => !!(u && (u.currency || (u.q && /\b[A-Z]{3}\b/.test(u.q) && u.dim && u.dim.$)))
const grouped = (whole, sep) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, sep)

// an amount of money as it is read: { value, sign, first }; BRL the Brazilian way
export function moneyParts(n, u, decimals) {
  const x = Number(n)
  let s
  if (decimals === undefined) s = Number.isInteger(x) ? String(Math.abs(x)) : Math.abs(x).toFixed(2)
  else s = Math.abs(x).toFixed(decimals)
  if (/e/.test(s)) return { value: n, sign: u.q, first: true }
  const [whole, frac] = s.split(".")
  const br = u.q === "BRL"
  return { value: (x < 0 ? "-" : "") + grouped(whole, br ? "." : ",") + (frac ? (br ? "," : ".") + frac : ""), sign: u.sign || u.q, first: true }
}
// "R$ 50", "$50", "CHF 50"
export function moneyJoin(p) {
  return p.sign + (/^[$€£¥₿₹₩₺₪₽₫₲₱₴฿]$|^[A-Z]{1,2}\$$/.test(p.sign) && p.sign !== "R$" ? "" : " ") + p.value
}
const moneyText = (n, u) => moneyJoin(moneyParts(n, u))

// ---- reading
function parseAll(toks, pick, method = "expr") {
  const p = new Parser(toks.slice(), pick)
  const v = p[method](false)
  if (!v || !p.done) no()
  // the unit of its first amount: a sum answers in it
  return { ...v, first: p.first }
}
const attempt = f => { try { return f() } catch (e) { if (e instanceof No) return null; throw e } }

// "20% of 350", "15% off 80"
function percentOf(toks) {
  if (toks.length < 4 || toks[0].t !== "num" || toks[1].v !== "%" || toks[2].t !== "id") return null
  const w = toks[2].v.toLowerCase()
  if (!["of", "de", "off"].includes(w)) return null
  const n = number(toks[0].v)
  const b = n === null ? null : attempt(() => parseAll(toks.slice(3)))
  if (!b) return null
  return { q: w === "off" ? "((" + b.q + ")*(1-" + n + "/100))" : "((" + b.q + ")*" + n + "/100)", text: n + "% " + (w === "off" ? "off" : "of") + " " + b.text,
           dim: b.dim, currency: b.currency, first: b.first, op: true }
}

// the quantity at the left of a conversion, meant as something `dim` measures
function quantity(toks, dim, implied) {
  if (toks.length === 0) return null
  const pick = u => sameDim(u.dim, dim)
  const p = percentOf(toks) || attempt(() => parseAll(toks, pick))
  if (p) return p.number || (p.dim && Object.keys(p.dim).length === 0 && !p.op) ? null : p
  // no number: one of it ("usd to brl")
  if (!implied) return null
  const u = attempt(() => parseAll(toks, pick, "units"))
  return u && u.unit && u.unit.currency ? { q: "(1 " + u.q + ")", text: moneyText("1", u.unit), dim: u.dim, currency: true, op: false } : null
}

function conversion(toks) {
  let why = ""
  const make = (left, right, implied) => {
    if (left.length === 0 || right.length === 0) return null
    const all = right.length === 1 ? lookup(right[0].v) : []
    const targets = right.length === 1 ? all.map(u => ({ q: u.q, text: u.symbol, dim: u.dim, unit: u })) : [attempt(() => parseAll(right, null, "units"))]
    for (const t of targets) {
      if (!t) continue
      const l = quantity(left, t.dim, implied)
      if (!l) continue
      if (l.dim && !sameDim(l.dim, t.dim)) {
        why = why || "Can't convert that to " + t.text
        continue
      }
      return { kind: "conversion", left: l.text, expr: l.q + " to -" + t.q, target: t, currency: l.currency || money(t.unit),
               same: l.text.endsWith(" " + t.text) && !l.op }
    }
    return null
  }
  // the last connector first: "10 in in cm", "10cm in in"
  for (let i = toks.length - 2; i > 0; i--) {
    const k = toks[i]
    if (!CONNECTORS.has(k.v.toLowerCase())) continue
    const right = toks.slice(i + 1).filter((x, n) => !(n === 0 && x.v === "?"))
    const c = make(toks.slice(0, i), right, true)
    if (c) return c
  }
  // no connector: "50 usd brl", "10 in cm"; "10 cm in" isn't finished
  if (CONNECTORS.has(toks[toks.length - 1].v.toLowerCase())) return why ? { kind: "no", why } : null
  for (let i = toks.length - 1; i > 1; i--) {
    if (toks[i].t !== "id" || toks[i - 1].v === "/" || toks[i - 1].v === "*") continue
    const c = make(toks.slice(0, i), toks.slice(i), false)
    if (c && c.target.dim && attempt(() => parseAll(toks.slice(0, i))) && !why) return c
  }
  return why ? { kind: "no", why } : null
}

// what is written like a sum and is more likely something else: at the root (52a) it answers nothing,
// inside the command it is a sum like any other. Only these three, whole and with no spaces:
// a date (a 4-digit year, day and month either way round), a phone number (3-3-4), a screen size
export function lookalike(text) {
  const s = String(text).trim()
  const d = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/.exec(s) || /^(\d{1,2})([-/])(\d{1,2})\2\d{4}$/.exec(s)
  if (d) {
    const [x, y] = d[4] === undefined ? [d[1], d[3]] : [d[3], d[4]]
    const date = (day, month) => day >= 1 && day <= 31 && month >= 1 && month <= 12
    return date(Number(x), Number(y)) || date(Number(y), Number(x))
  }
  return /^\d{3}-\d{3}-\d{4}$/.test(s) || /^\d{3,4}[x×]\d{3,4}$/i.test(s)
}

export function read(text) {
  const s = String(text).replace(/\s+/g, " ").replace(/\bfl\.? ?oz\b/gi, "floz").trim()
  if (s === "" || s.length > 200) return { kind: "no", why: "" }
  try {
    let toks = tokens(s)
    // "2+2=" asks the same as "2+2"
    while (toks.length > 1 && (toks[toks.length - 1].v === "=" || toks[toks.length - 1].v === "?")) toks = toks.slice(0, -1)
    const c = toks.some(k => k.t === "id") ? conversion(toks) : null
    if (c && c.kind === "conversion") return c.same ? { kind: "no", why: "" } : c
    const p = percentOf(toks) || attempt(() => parseAll(toks))
    if (p && p.op) {
      const f = p.first
      const target = f && p.dim && sameDim(p.dim, f.dim) ? { q: f.q, text: f.text || f.symbol, dim: f.dim, unit: f.symbol ? f : f.unit } : null
      return { kind: "calc", left: p.text, expr: target ? "(" + p.q + ") to -" + target.q : p.q, target, currency: p.currency }
    }
    if (p && p.amount) return { kind: "no", why: "Convert it to what? " + p.text + " to …" }
    if (c) return c
    // read again for the reason
    if (!p) parseAll(toks)
    return { kind: "no", why: "" }
  } catch (e) {
    if (e instanceof No) return { kind: "no", why: e.message }
    throw e
  }
}

// ---- the answer: qalc's text against what was asked
// "BRL 260.0896", "$8.85", "22.2 °C", "0.1 m", "4" → { number, unit: parsed units or null, text } or null
export function answer(text) {
  const s = String(text).trim().replace(/−/g, "-")
  let m = /^(-?)([A-Z]{3}|[$€£¥₿₹₩₺₪₽₫₲₱₴฿]|zł|Kč|[A-Z]{1,2}\$)\s?(-?)(\d[\d.]*(?:[eE]-?\d+)?)$/.exec(s)
  if (m) {
    const u = lookup(m[2]).find(x => x.currency)
    return { number: (m[1] || m[3]) + m[4], unit: u ? { q: u.q, text: u.symbol, dim: u.dim, unit: u } : null, rest: m[2] }
  }
  m = /^(-?\d[\d.]*(?:[eE]-?\d+)?)\s*(.*)$/.exec(s)
  if (!m || !Number.isFinite(Number(m[1]))) return null
  if (m[2] === "") return { number: m[1], unit: null, rest: "" }
  const known = written.get(m[2])
  const u = known ? { q: known.q, text: known.symbol, dim: known.dim, unit: known } : attempt(() => parseAll(tokens(m[2]), null, "units"))
  // "1 / 0", a vector, a sum of units: not an answer
  return u ? { number: m[1], unit: u, rest: m[2] } : null
}

// the result is in the unit that was asked for
export function answers(a, target) {
  if (!a || !a.unit) return false
  const canon = q => attempt(() => parseAll(tokens(q), null, "units"))
  const same = (x, y) => x && y && x.q === y.q
  return same(a.unit, target) || same(canon(a.unit.q), canon(target.q))
}

const trim0 = s => s.includes(".") ? s.replace(/\.?0+$/, "") : s
// up to 6 significant digits; a whole number is never rounded below 10^15
export function short(n) {
  const x = Number(n)
  const abs = Math.abs(x)
  if (x === 0) return "0"
  if (abs >= 1e15 || abs < 1e-6) {
    const [a, e] = x.toExponential(5).split("e")
    return trim0(a) + "e" + e.replace("+", "")
  }
  if (!/[.eE]/.test(String(n))) return String(n)
  return trim0(x.toFixed(Math.max(0, Math.min(20, 5 - Math.floor(Math.log10(abs))))))
}

// { shown, full, hero: { value, unit, unitFirst } }; target: the unit asked for (null: a sum)
export function present(a, target) {
  const u = target || a.unit
  const full = trim0(/[eE]/.test(a.number) || a.number.length < 40 ? a.number : String(Number(a.number)))
  if (u && u.unit && u.unit.currency) {
    const abs = Math.abs(Number(a.number))
    // a bitcoin, or a fraction of a cent, says nothing in two decimals
    if (u.unit.q !== "BTC" && (abs >= 0.01 || abs === 0)) {
      const p = moneyParts(a.number, u.unit, 2)
      return { shown: moneyJoin(p), full: full + " " + u.unit.q, hero: { value: p.value, unit: p.sign, unitFirst: true } }
    }
    const v = short(a.number)
    return { shown: u.unit.q + " " + v, full: full + " " + u.unit.q, hero: { value: v, unit: u.unit.q, unitFirst: true } }
  }
  const unit = u ? u.text : a.rest
  const v = short(a.number)
  return { shown: v + (unit ? (unit === "°" ? "" : " ") + unit : ""), full: full + (unit ? " " + unit : ""), hero: { value: v, unit, unitFirst: false } }
}
