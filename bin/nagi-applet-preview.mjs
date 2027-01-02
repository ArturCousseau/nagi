// `nagi applet preview <draft.json>… [--theme <id>]… [--out <file.html>] [--open]`: one HTML file,
// with no network, that draws what an applet would look like, before any of its code exists: the
// bar with the applet in its place and its panel open under it. An approximation: the values are
// the theme's, the drawing is its own (nagi-preview-lib.mjs), not the applet's QML.
// The draft only describes (kit/applets.md, "Draft and preview"): nothing in it is run, no applet
// is made, no config changes. Its text is data: always escaped.
// Env (tests): NAGI_PATH (the repo), NAGI_CONFIG_DIR.
import fs from "node:fs"
import path from "node:path"
import { rules, activeTheme, load } from "./nagi-theme-user.mjs"
import { MOST, SCREEN, escape, resolve, el, brush, assetsFor, html, deliver } from "./nagi-preview-lib.mjs"

const USAGE = "usage: nagi applet preview <draft.json>… [--theme <id>]… [--out <file.html>] [--open]"
const DRAFT_MOST = 256 * 1024
// the part of the screen a drawing shows, in logical px, at its real size
const WIDTH = 420

function fail(m) {
  console.error("nagi: applet: " + m)
  process.exit(1)
}

// ── the draft ───────────────────────────────────────────────────────────

const SECTIONS = ["left", "center", "right"]
const TONES = ["off", "active", "warning", "danger"]
const VARIANTS = ["normal", "primary", "destructive", "warning"]

// every piece and the kind of each of its fields. A row is of the first of ROWS whose key it has
export const PIECES = {
  draft: { name: "text", icons: "drawings", bar: "object", panel: "object" },
  bar: { icon: "icon", text: "text", tone: TONES, section: SECTIONS },
  panel: { title: "text", kanji: "text", status: "text", switch: "boolean", sections: "list", action: "text", footer: "text" },
  section: { label: "text", divider: "boolean", rows: "list" },
  button: { text: "text", variant: VARIANTS },
}
export const ROWS = {
  value: { value: "value", unit: "text", meter: "level", caption: "text", settable: "boolean", tone: TONES },
  text: { text: "text", meta: "text", below: "text", meter: "level", icon: "icon", chosen: "boolean", tone: TONES, switch: "boolean", icons: "icons", button: "button" },
  note: { note: "text", error: "boolean" },
  buttons: { buttons: "list" },
  meter: { meter: "level", settable: "boolean", tone: TONES },
}

// A drawing of the draft's own: SVG path data and nothing else. → what is wrong with it, "" with nothing
const PATH_MOST = 4000
const TAKES = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }
export function pathProblem(d) {
  if (typeof d !== "string") return `${show(d)} is not a text with a drawing ("M5 12 H19")`
  if (d.length > PATH_MOST) return `too long: ${d.length} characters, ${PATH_MOST} at most`
  if (!/^[MmLlHhVvCcSsQqTtAaZz0-9eE+\-.,\s]*$/.test(d)) return `${show(d)} is not a drawing: only a path's commands and numbers`
  const parts = d.trim().split(/(?=[MmLlHhVvCcSsQqTtAaZz])/)
  if (!/^[Mm]/.test(parts[0])) return `${show(d)} is not a drawing: a path begins with M`
  for (const part of parts) {
    const takes = TAKES[part[0].toLowerCase()]
    const number = /^[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d{1,2})?)/, flag = /^[\s,]*([01])/
    let rest = part.slice(1), count = 0
    while (rest.replace(/^[\s,]+/, "") !== "") {
      // an arc's 4th and 5th are flags, which may touch what follows
      const got = rest.match(takes === 7 && [3, 4].includes(count % 7) ? flag : number)
      if (!got || Math.abs(got[1]) > 10000) return `${show(part.trim())} is not a command with its numbers`
      rest = rest.slice(got[0].length)
      count++
    }
    if (takes ? !count || count % takes : count) return `${show(part.trim())}: ${part[0]} takes ${takes || "no"} number${takes === 1 ? "" : "s"}`
  }
  return ""
}

const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v)
const show = v => { const s = JSON.stringify(v) ?? String(v); return s.length > 60 ? s.slice(0, 57) + "…" : s }

// a draft → only what can be drawn, each field of its kind; what can't goes to `warnings`
export function readDraft(raw, icons, warnings) {
  const say = (at, m) => warnings.push((at ? at + ": " : "") + m)
  // the draft's own drawings first: every other piece may name them
  const own = new Map()
  const known = name => own.has(name) || Object.hasOwn(icons, name) && !name.startsWith("_") && typeof icons[name] === "string"
  const kinds = {
    text: v => typeof v === "string" ? v : undefined,
    boolean: v => typeof v === "boolean" ? v : undefined,
    object: v => isObject(v) ? v : undefined,
    list: v => Array.isArray(v) ? v : undefined,
    value: v => typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : undefined,
  }
  const names = { text: "a text", boolean: "true or false", object: "an object", list: "a list", value: "a text or a number" }
  function field(v, kind, at) {
    if (Array.isArray(kind)) {
      if (kind.includes(v)) return v
      return void say(at, `${show(v)} is not "${kind.join('", "')}"`)
    }
    if (kind === "level") {
      if (typeof v !== "number" || !Number.isFinite(v)) return void say(at, `${show(v)} is not a number from 0 to 1`)
      if (v < 0 || v > 1) say(at, `${v} is not from 0 to 1`)
      return Math.max(0, Math.min(1, v))
    }
    if (kind === "icon") {
      if (typeof v !== "string") return void say(at, `${show(v)} is not an icon's name`)
      if (!known(v)) return void say(at, `no icon ${show(v)} (the names are in shell/icons/icons.json)`)
      return v
    }
    if (kind === "drawings") {
      if (!isObject(v)) return void say(at, `${show(v)} is not an object of drawings`)
      for (const [name, d] of Object.entries(v)) {
        const problem = pathProblem(d)
        if (problem) say(`${at}.${name}`, problem)
        else own.set(name, d)
      }
      return own
    }
    if (kind === "icons") {
      if (!Array.isArray(v)) return void say(at, `${show(v)} is not a list of icons`)
      return v.map((name, i) => field(name, "icon", `${at}[${i}]`)).filter(name => name !== undefined)
    }
    if (kind === "button") {
      const button = typeof v === "string" ? { text: v } : isObject(v) ? piece(v, PIECES.button, at, "a button") : null
      if (button?.text) return button
      return void say(at, `${show(v)} is not a button (a text, or { "text", "variant" })`)
    }
    const got = kinds[kind](v)
    if (got === undefined) say(at, `${show(v)} is not ${names[kind]}`)
    return got
  }
  function piece(v, fields, at, what) {
    const out = {}
    for (const key of Object.keys(v)) {
      const where = at ? at + "." + key : key
      if (!Object.hasOwn(fields, key)) say(where, `unknown: ${what} has ${Object.keys(fields).join(", ")}`)
      else {
        const got = field(v[key], fields[key], where)
        if (got !== undefined) out[key] = got
      }
    }
    return out
  }
  const list = (v, at, each) => (v || []).map((one, i) => {
    if (isObject(one)) return each(one, `${at}[${i}]`, i)
    return void say(`${at}[${i}]`, `${show(one)} is not an object`)
  }).filter(Boolean)
  function row(v, at) {
    const kind = Object.keys(ROWS).find(k => Object.hasOwn(v, k))
    if (!kind) return void say(at, `unknown piece ${show(v)}: a row has one of ${Object.keys(ROWS).join(", ")}`)
    const made = piece(v, ROWS[kind], at, `a "${kind}" row`)
    if (made[kind] === undefined) return
    if (kind === "buttons") made.buttons = made.buttons.map((b, i) => field(b, "button", `${at}.buttons[${i}]`)).filter(Boolean)
    return { kind, ...made }
  }

  const draft = piece(Object.hasOwn(raw, "icons") ? { icons: raw.icons, ...raw } : raw, PIECES.draft, "", "a draft")
  if (!draft.icons) draft.icons = own
  if (!draft.bar) {
    if (!Object.hasOwn(raw, "bar")) say("bar", "missing: an applet always shows something on the bar")
    draft.bar = {}
  } else {
    draft.bar = piece(draft.bar, PIECES.bar, "bar", "the bar")
    if (!Object.hasOwn(raw.bar, "icon") && !Object.hasOwn(raw.bar, "text")) say("bar", "empty: give it an icon, a text or both")
  }
  if (draft.panel) {
    draft.panel = piece(draft.panel, PIECES.panel, "panel", "the panel")
    draft.panel.sections = list(draft.panel.sections, "panel.sections", (s, at) => {
      const made = piece(s, PIECES.section, at, "a section")
      made.rows = list(made.rows, at + ".rows", row)
      return made
    })
  }
  return draft
}

function open(file, icons) {
  let text
  try {
    if (fs.statSync(file).size > DRAFT_MOST) fail(`preview: ${file} is too large for a draft`)
    text = fs.readFileSync(file, "utf8")
  } catch (e) {
    fail(e.code === "ENOENT" ? "preview: no file " + file : e.code === "EISDIR" ? `preview: ${file} is a folder: give the draft's .json file` : `preview: can't read ${file}: ${e.message}`)
  }
  let raw
  try { raw = JSON.parse(text) } catch (e) { fail(`preview: ${file} is not valid JSON: ${e.message}`) }
  if (!isObject(raw)) fail(`preview: ${file} is not a draft: it holds ${Array.isArray(raw) ? "a list" : show(raw)}, not an object`)
  const warnings = []
  const draft = readDraft(raw, icons, warnings)
  return { file, name: draft.name || path.basename(file).replace(/\.json$/i, ""), draft, warnings }
}

// ── the drawing ─────────────────────────────────────────────────────────

function drawing({ draft }, theme, assets) {
  const b = brush(theme, assets)
  const { c, hex, n, layout, fonts, weights, row, column, spacer, stamp, divider, meter, toggle, panelWidth, padX, inner } = b
  const icon = (name, size, tone) => b.icon(name, size, tone, undefined, draft.icons.get(name))
  // as tall as its font makes it, as in the shell
  const text = (str, o = {}) => b.text(str, { ...o, style: { "line-height": "normal", ...o.style } })
  const cut = { overflow: "hidden", "text-overflow": "ellipsis", "min-width": 0 }
  const tone = (name, rest) => ({ off: c.off, active: c.activeText, warning: c.warning, danger: c.dangerText })[name] || rest
  const fill = name => ({ off: hex.offDim, active: hex.active, warning: hex.warning, danger: hex.danger })[name] || hex.fg
  const a = key => n("applet", key)
  const display = { font: "display" }
  const widthOf = (str, size, role = "text") => fonts.width(role, str) * size

  // ── on the bar ──
  const { bar } = draft
  const place = bar.section || "right"
  const face = (bar.icon ? icon(bar.icon, n("size", "icon"), tone(bar.tone, c.fg)) : "") + (bar.text ? text(bar.text, { ...display, tone: tone(bar.tone, c.fg) }) : "")
  const faceWidth = (bar.icon ? n("size", "icon") : 0) + (bar.icon && bar.text ? n("bar", "iconGap") : 0) + (bar.text ? widthOf(bar.text, n("size", "text"), "display") : 0)
  const chip = face && row(face, n("bar", "iconGap"), { height: n("size", "chip"), flex: "none", margin: `0 ${-n("space", "sm")}px`, padding: `0 ${n("space", "sm")}px`,
    background: draft.panel ? c.surfaceAlt : "transparent", "border-radius": n("radius", "chip") })
  const shown = place === "right" ? b.topbar("", chip && chip + text("‹", { ...display, tone: c.fgSubtle }) + b.bar1()) : b.topbar("", "", { [place]: chip })

  // ── the panel's rows ──
  let values = 0
  function value(r, label) {
    const second = values++ > 0
    // the section's label is the caption of its first number, unless the row has its own
    const caption = r.caption || label
    const size = layout.headline !== "stacked" ? a("valueSize") : second ? a("headlineSmallSize") : a("headlineSize")
    const unitSize = layout.headline !== "stacked" ? a("unitSize") : second ? a("headlineSmallSize") : a("headlineUnitSize")
    const look = { fill: fill(r.tone), settable: r.settable === true }
    if (layout.headline === "stacked") {
      const big = (str, px) => b.value(str, px, c.valueTop, c.valueBottom, 0.25, { "line-height": "normal", flex: "none" })
      const head = row(big(r.value, size) + (r.unit ? big(r.unit, unitSize) : "") + (caption ? el({ width: a("iconGap"), flex: "none" }) + spacer + text(caption, { size: a("secondarySize"), tone: c.off, style: cut }) : ""), 0, { "align-items": "baseline" })
      // the meter hangs from the number's baseline
      return r.meter === undefined ? head : column(head + el({ "margin-top": a("valueGap") - fonts.descent("display") * size }, meter(r.meter, inner, { ...look, target: second ? a("blockSize") : a("headlineBlockSize") })))
    }
    // the meter starts after the room "100" takes, whatever the number; the unit goes into the gap
    const column100 = widthOf("100", size, "display")
    const unitWidth = r.unit ? widthOf(r.unit, unitSize, "display") : 0
    const number = row(text(r.value, { ...display, size }) + (r.unit ? text(r.unit, { ...display, size: unitSize }) : ""), 0, { "align-items": "baseline", flex: "none", ...(r.meter === undefined ? {} : { width: column100, "white-space": "nowrap" }) })
    const line = row(number + (r.meter === undefined ? "" : meter(r.meter, inner - column100 - unitWidth - a("valueGap"), { ...look, target: a("blockSize") })), a("valueGap"))
    return r.caption ? column(line + text(r.caption, { size: a("secondarySize"), tone: c.fgSubtle, style: cut }), n("space", "xs")) : line
  }
  function button({ text: name, variant = "normal" }) {
    const edge = { normal: c.off, primary: c.fg, destructive: c.danger, warning: c.warning }[variant]
    return el({ height: n("button", "height"), flex: "none", "box-sizing": "border-box", padding: `0 ${n("button", "paddingX")}px`, display: "flex", "align-items": "center", "border-radius": n("radius", "chip"),
      background: variant === "primary" ? c.fg : "transparent", "box-shadow": `inset 0 0 0 ${n("button", "border")}px ${edge}` },
    text(name, { size: n("size", "textSmall"), tone: { normal: c.fg, primary: c.bg, destructive: c.dangerText, warning: c.warning }[variant] }))
  }
  function item(r) {
    const two = r.below !== undefined || r.meter !== undefined
    const name = row(text(r.text, { size: a("itemSize"), tone: tone(r.tone, r.chosen && layout.focus === "square" ? c.fgStrong : c.item), style: cut }) + (r.chosen ? stamp() : ""), a("markGap"), { "min-width": 0 })
    const trail = (r.icons || []).map(i => icon(i, n("size", "icon"), c.fgSubtle)).join("") + (r.switch === undefined ? "" : toggle(r.switch, a("switchSmallWidth"), a("switchSmallHeight"))) + (r.button ? button(r.button) : "")
    const lead = r.icon ? icon(r.icon, n("size", "icon"), tone(r.tone, c.fgSubtle)) : ""
    // the room the meter has: what the icon, the meta and the controls leave
    const taken = (lead ? n("size", "icon") + a("iconGap") : 0) + (r.meta ? widthOf(r.meta, a("metaSize")) + a("iconGap") : 0) + (r.icons?.length ? r.icons.length * (n("size", "icon") + a("iconGap")) : 0)
      + (r.switch === undefined ? 0 : a("switchSmallWidth") + a("iconGap")) + (r.button ? widthOf(r.button.text, n("size", "textSmall")) + 2 * n("button", "paddingX") + a("iconGap") : 0)
    const body = column(name
      + (r.below === undefined ? "" : text(r.below, { size: a("metaSize"), tone: c.off, style: cut }))
      + (r.meter === undefined ? "" : meter(r.meter, Math.max(0, inner - taken), { settable: false })), 0, { flex: "1 1 0", "min-width": 0 })
    // beside two lines, the small text stands in the middle of the first one
    const drop = two && !r.button ? { "margin-top": 0.72 * (a("itemSize") - a("metaSize")) } : {}
    return row(lead + body + (r.meta ? text(r.meta, { size: a("metaSize"), tone: c.off, style: { flex: "none", ...drop } }) : "") + (trail && row(trail, a("iconGap"), { flex: "none" })), a("iconGap"),
      { "align-items": two && !r.button ? "flex-start" : "center" })
  }
  const draw = {
    value, text: item,
    note: r => text(r.note, { size: a("secondarySize"), tone: r.error ? c.warning : c.fgSubtle, style: { "white-space": "normal", "overflow-wrap": "break-word" } }),
    buttons: r => row(r.buttons.map(button).join(""), n("button", "gap"), { "flex-wrap": "wrap" }),
    meter: r => meter(r.meter, inner, { settable: r.settable === true, fill: fill(r.tone) }),
  }

  function panel(p) {
    const label = str => text(str, { size: a("labelSize"), tone: c.off, style: { ...cut, flex: "none", "margin-bottom": a("itemGap") } })
    const sections = p.sections.map((s, i) => {
      const first = s.rows[0]
      const inHeadline = s.label && layout.headline === "stacked" && first?.kind === "value" && !first.caption
      const line = i > 0 && s.divider !== false || s.divider === true
      return (line ? el({ padding: `${a("sectionGap")}px 0`, flex: "none" }, divider(padX)) : i > 0 ? el({ height: a("sectionGap"), flex: "none" }) : "")
        + (s.label && !inHeadline ? label(s.label) : "")
        + column(s.rows.map((r, j) => draw[r.kind](r, j === 0 && inHeadline ? s.label : "")).join(""), a("itemGap"))
    }).join("")
    const link = (str, size) => text(str, { size, tone: c.fgSubtle, style: { ...cut, "text-decoration": "underline" } })
    const title = row(text(p.title || "", { size: a("titleSize"), weight: weights("textMediumWeight"), style: cut })
      + (p.kanji ? text(p.kanji, { ...display, size: a("kanjiSize"), tone: c.fgSubtle, style: { flex: "none" } }) : ""), n("space", "xs") / 2, { "align-items": "flex-start", "min-width": 0 })
    const zones = [
      row(title + spacer + (p.status ? text(p.status, { size: a("metaSize"), tone: c.fgSubtle, style: { flex: "none" } }) : "") + (p.switch === undefined ? "" : toggle(p.switch)), a("headerGap")),
      sections && column(sections),
      p.action || p.footer ? row((p.action ? link(p.action, a("actionSize")) : "") + spacer + (p.footer ? link(p.footer, a("linkSize")) : ""), n("space", "md")) : "",
    ]
    return column(zones.filter(Boolean).join(""), a("zoneGap"))
  }

  // where PanelHost puts it: under the applet, slid back inside the screen; centred for the center's
  const edge = n("space", "lg"), last = SCREEN.width - panelWidth - edge
  const afterIt = n("bar", "edge") + 8 * n("bar", "gap") + 4 * n("size", "icon") + 2 * n("bar", "iconGap") + 22 + widthOf("6482%‹", n("size", "text"), "display") + 2 * n("size", "dividerWidth")
  const left = place === "center" ? (SCREEN.width - panelWidth) / 2
    : Math.max(edge, Math.min(last, place === "left" ? n("bar", "edge") + n("size", "symbol") + n("size", "chip") + 3 * n("bar", "gap") + n("size", "dividerWidth") - n("space", "sm")
      : SCREEN.width - afterIt - faceWidth - n("space", "sm")))
  const from = place === "center" ? (SCREEN.width - WIDTH) / 2 : place === "left" ? 0 : SCREEN.width - WIDTH
  const wall = b.picture(b.tokens.wallpaper)
  const top = n("size", "bar")
  return el({ position: "relative", width: WIDTH, "box-sizing": "border-box", overflow: "hidden", "background-color": c.bg, "min-height": top + 2 * edge, "padding-top": top, "padding-bottom": draft.panel ? edge : 0 },
    (wall ? el({ position: "absolute", left: -from, top: 0, width: SCREEN.width, height: SCREEN.height }, "", wall) : "")
    + el({ position: "absolute", left: -from, top: 0, width: SCREEN.width, height: top }, shown)
    + (draft.panel ? b.surface({ position: "relative", "margin-top": n("panel", "gap"), "margin-left": left - from, width: panelWidth, overflow: "hidden", padding: `${a("paddingTop")}px ${padX}px ${a("paddingBottom")}px` }, panel(draft.panel)) : ""), "scene")
}

// ── the page ────────────────────────────────────────────────────────────

const NOTES = [
  "An approximation drawn from the draft and the theme's values, not the applet's own code: nothing here runs, and nothing was made or changed.",
  "Text is laid out by the browser: widths and baselines differ by a few pixels. Glows and Departure Mono's pixel edges are approximations.",
  "Only the part of the bar near the applet is shown, with made-up neighbors. Hover, scrolling and animations are not drawn.",
]

export function page(drafts, themes) {
  const assets = assetsFor()
  const sections = themes.flatMap(theme => drafts.map(d => {
    const picker = { ...assets, picture: (name, kind) => assets.picture(theme, name, kind) }
    const warnings = [...d.warnings, ...theme.problems.map(p => "theme: " + p)]
    const accent = theme.accents?.length > 1 ? " · accent " + theme.accent : ""
    return `<section><h2>${escape(d.name)}</h2><p class="meta">${escape(theme.tokens.name || theme.id)} · ${escape(theme.id + accent)}</p>`
      + (warnings.length ? `<ul class="warnings">${warnings.map(w => `<li>${escape(w)}</li>`).join("")}</ul>` : "")
      + drawing(d, theme, picker) + "</section>"
  })).join("\n")
  // the variations side by side, a line for each theme; one draft: as many themes as fit
  const columns = drafts.length > 1 ? `repeat(${drafts.length},max-content)` : `repeat(auto-fit,${WIDTH + 24}px)`
  const notes = [...assets.notes, ...(assets.missing.size ? ["Values the theme lacks, drawn as 0: " + [...assets.missing].join(", ")] : []), ...NOTES]
  const body = `<h1>Nagi applet preview</h1><p class="meta">An approximation to choose by, not a screenshot.</p><main style="grid-template-columns:${columns}">${sections}</main><footer><ul>${notes.map(t => `<li>${escape(t)}</li>`).join("")}</ul></footer>`
  return html("Nagi applet preview", body, assets, `body{margin:0;padding:24px;background:#77777f;color:#111;font:14px/1.4 system-ui,sans-serif}
h1{margin:0;font-size:20px}h2{margin:0;font-size:18px;overflow-wrap:anywhere}
main{display:grid;gap:24px;margin-top:16px;overflow-x:auto;align-items:start}
section{background:#f2f2f4;padding:12px;width:${WIDTH}px}
.scene{text-align:left;font-size:13px;line-height:1.3}
.meta{margin:4px 0 12px;color:#444;font-size:12px}h1+.meta{color:#111}
.warnings{margin:8px 0;padding:8px 8px 8px 24px;background:#ffe9a8;font-size:12px;overflow-wrap:anywhere}
footer{margin-top:16px;background:#f2f2f4;padding:8px 12px;font-size:12px}`)
}

function preview(args) {
  const files = [], asked = []
  let out = "", show = false
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--open") show = true
    else if (args[i] === "--out" && args[i + 1]) out = path.resolve(args[++i])
    else if (args[i] === "--theme" && args[i + 1]) asked.push(args[++i])
    else if (args[i].startsWith("-")) fail(USAGE)
    else files.push(args[i])
  }
  if (!files.length) fail(USAGE)
  const themes = asked.length ? asked.map(resolve) : [load(activeTheme()) || load(rules.DEFAULT)]
  const count = files.length * themes.length
  if (count > MOST) fail(`preview: ${MOST} drawings at most (${files.length} × ${themes.length} is ${count})`)
  if (out && !/\.html?$/i.test(out)) fail("preview: --out takes a .html file")
  const icons = assetsFor().icons
  const drafts = files.map(f => open(path.resolve(f), icons))
  deliver(page(drafts, themes), out, show, "applet", fail)
  for (const d of drafts) for (const w of d.warnings) console.error(`nagi: applet: ${path.basename(d.file)}: ${w}`)
  for (const t of themes) for (const p of t.problems) console.error(`nagi: theme: ${t.id}: ${p}`)
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname)) preview(process.argv.slice(2))
