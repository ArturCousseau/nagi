// `nagi theme preview <theme | folder | file.json>… [--out <file.html>] [--open]`: one HTML file,
// with no network, that draws each theme's desktop side by side to choose by. An approximation:
// the values are the resolved theme's (the shell's own rules, shell/js/themes.js), the drawing
// is its own. Nothing is installed or written but the file. Text that comes from a theme (its
// name, a font, a path) is data: always escaped.
//   called by nagi-theme.mjs
// Env (tests): NAGI_PATH (the repo), NAGI_CONFIG_DIR.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { spawn, spawnSync } from "node:child_process"
import { root, fail, print, run, readJson } from "./nagi-theme-lib.mjs"
import { rules, RENAMED, isRepo, isUser, load, fromFile, withAccent } from "./nagi-theme-user.mjs"
import { parse, weight, advance, subset } from "./nagi-theme-font.mjs"

const USAGE = "usage: nagi theme preview <theme|folder|file.json>… [--out <file.html>] [--open]"
const MOST = 6
// a font that can't be cut down (CFF, variable) goes in whole up to this size
const FONT_MOST = 4 * 1024 * 1024
const SCREEN = { width: 1280, height: 720, scale: 1.5 }

// the arrangements the pieces draw, the first of each the one an unknown value gets (Theme.qml)
export const LAYOUTS = {
  headline: ["inline", "stacked"], meter: ["fixed", "full"], divider: ["space", "line"], connection: ["row", "headline"],
  focus: ["marker", "square"], feedback: ["plain", "akane"], dialog: ["plain", "akane"], lock: ["plain", "akane"],
  switcher: ["plain", "akane"], dock: ["plain", "akane"], capture: ["plain", "akane"], greeter: ["plain", "akane"],
  launcher: ["plain", "akane"], settings: ["plain", "akane"],
}

const BUNDLED = {
  "shippori mincho": ["shippori-mincho/ShipporiMincho-Medium.ttf", "shippori-mincho/ShipporiMincho-Bold.ttf"],
  "zen kaku gothic new": ["zen-kaku-gothic-new/ZenKakuGothicNew-Regular.ttf", "zen-kaku-gothic-new/ZenKakuGothicNew-Medium.ttf"],
  "departure mono": ["departure-mono/DepartureMono-Regular.otf"],
  "jetbrains mono": ["jetbrains-mono/JetBrainsMono-Regular.ttf"],
}
const bundledFiles = family => (BUNDLED[family.toLowerCase()] || []).map(f => path.join(root, "shell/fonts", f))

export const escape = text => String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

// ── the theme asked for ─────────────────────────────────────────────────

function resolve(spec) {
  const id = RENAMED[spec] || spec
  const looksLikePath = spec.includes("/") || spec.endsWith(".json") || spec === "."
  if (!looksLikePath && (isRepo(id) || isUser(id))) return load(id)
  let file = path.resolve(spec)
  let stat = null
  try { stat = fs.statSync(file) } catch (e) { fail("preview: no theme, folder or file \"" + spec + "\" (nagi theme list)") }
  if (stat.isDirectory()) file = path.join(file, "theme.json")
  if (!fs.existsSync(file)) fail("preview: no theme.json in " + spec)
  const dir = path.dirname(file)
  const name = path.basename(dir)
  // one of Nagi's, given by its folder: itself, not a draft over another
  if (isRepo(name) && fs.realpathSync(dir) === fs.realpathSync(path.join(root, "themes", name))) return load(name)
  const theme = fromFile(name, dir, file)
  if (theme.broken) fail("preview: " + file + ": " + theme.problems.join("; "))
  return withAccent(theme)
}

// ── values ──────────────────────────────────────────────────────────────

// Qt writes #aarrggbb; CSS wants rgba. Not a color: magenta, as the shell
function color(value) {
  if (typeof value !== "string" || !rules.HEX.test(value)) return "#ff00ff"
  if (value.length === 7) return value
  const [a, r, g, b] = [1, 3, 5, 7].map(i => parseInt(value.substr(i, 2), 16))
  return `rgba(${r},${g},${b},${+(a / 255).toFixed(3)})`
}
const alpha = (hex, a) => {
  const full = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#" + String(hex).slice(-6)
  const [r, g, b] = [1, 3, 5].map(i => parseInt(full.substr(i, 2), 16) || 0)
  return `rgba(${r},${g},${b},${+a.toFixed(3)})`
}

const UNITLESS = new Set(["opacity", "font-weight", "line-height", "flex", "z-index"])
const css = style => Object.entries(style).filter(([, v]) => v !== undefined && v !== "")
  .map(([k, v]) => k + ":" + (typeof v === "number" && !UNITLESS.has(k) ? +v.toFixed(2) + "px" : v)).join(";")
const el = (style, inner = "", cls = "") => `<div${cls ? ` class="${cls}"` : ""} style="${escape(css(style))}">${inner}</div>`
const span = (style, inner) => `<span style="${escape(css(style))}">${inner}</span>`

// ── one theme's pieces ──────────────────────────────────────────────────

function painter(theme, assets) {
  const tokens = theme.tokens
  const c = {}
  for (const k in tokens.color) c[k] = color(tokens.color[k])
  const hex = tokens.color
  // a number of the theme; a missing one shows as 0 and is said in the footer
  const n = (group, key) => {
    const v = tokens[group]?.[key]
    if (typeof v === "number" && Number.isFinite(v)) return v
    assets.missing.add(group + "." + key)
    return 0
  }
  const layout = {}
  for (const k in LAYOUTS) layout[k] = LAYOUTS[k].includes(tokens.layout?.[k]) ? tokens.layout[k] : LAYOUTS[k][0]
  const fonts = assets.fonts(theme)
  const weights = k => n("font", k)

  // text in one of the four roles
  const text = (value, { font = "text", size = n("size", "text"), tone = c.fg, weight = font === "display" ? weights("displayWeight") : weights("textWeight"), style = {} } = {}) =>
    span({ "font-family": fonts.stack[font], "font-size": size, "font-weight": weight, color: tone, "white-space": "nowrap", "line-height": 1.3, ...style }, escape(value))
  // a big number with the theme's gradient
  const value = (str, size, top = c.valueTop, bottom = c.valueBottom, stop = 0.25, extra = {}) =>
    text(str, { font: "display", size, weight: weights("displayBoldWeight"), tone: top, style: {
      ...(top === bottom ? {} : { background: `linear-gradient(90deg,${top} ${stop * 100}%,${bottom})`, "-webkit-background-clip": "text", "background-clip": "text", color: "transparent" }),
      "line-height": 1.15, ...extra } })

  const symbol = (size, tone) => `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" stroke="${tone}" stroke-width="4" stroke-linecap="square"><path d="M13 54 L19 14 H43 V46 L49 52 H56 V45"/><path d="M25 38 H37"/></svg>`
  const icon = (name, size = n("size", "icon"), tone = c.fg, stroke = n("size", "iconStroke")) =>
    `<svg width="${+size}" height="${+size}" viewBox="0 0 24 24" fill="none" stroke="${tone}" stroke-width="${+stroke}" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="${escape(assets.icons[name] || "")}"/></svg>`
  const battery = (level, tone) => `<svg width="22" height="12" viewBox="0 0 26 14" style="flex:none"><rect x="0.75" y="0.75" width="21.5" height="12.5" rx="3.5" fill="none" stroke="${tone}" stroke-width="1.3"/><rect x="3" y="3" width="${17 * level}" height="8" rx="1.6" fill="${tone}"/><rect x="23.5" y="4.5" width="1.8" height="5" rx="0.9" fill="${tone}"/></svg>`

  const border = (tone = c.line) => `inset 0 0 0 ${n("border", "surface")}px ${tone}`
  const surface = (style, inner, tone, more = "") => el({ position: "absolute", background: c.bgAlt, "border-radius": n("radius", "panel"), "box-sizing": "border-box", "box-shadow": border(tone) + more, ...style }, inner)
  const row = (inner, gap = 0, style = {}) => el({ display: "flex", "align-items": "center", gap, ...style }, inner)
  const column = (inner, gap = 0, style = {}) => el({ display: "flex", "flex-direction": "column", gap, ...style }, inner)
  const spacer = el({ flex: 1 })

  const stamp = (size = n("applet", "markSize")) => el({ width: size, height: size, flex: "none", background: c.active, "border-radius": n("radius", "chip"),
    "box-shadow": n("applet", "markGlow") ? `0 0 ${n("applet", "markGlow")}px ${alpha(hex.active, n("applet", "markGlowOpacity"))}` : "" })
  const divider = (inset = 0) => el({ height: n("size", "dividerWidth"), flex: "none", background: c.line, margin: layout.divider === "line" ? `0 ${-inset}px` : "0" })
  const bar1 = () => el({ width: n("size", "dividerWidth"), height: n("size", "dividerHeight"), background: c.line, flex: "none" })

  // a level: blocks (Departure Mono, at a multiple of 11 physical px), a line or a slider
  function meter(level, room, { target = 0, count = 14, fill = hex.fg, settable = true, span: wide = 0 } = {}) {
    const size = Math.max(11, Math.round((target || n("size", "monoTarget")) * SCREEN.scale / 11) * 11) / SCREEN.scale
    const step = size * assets.blockAdvance
    let blocks = count
    if (layout.meter === "full" || room < count * step) blocks = Math.max(1, Math.floor((room || count * step) / step + 0.001))
    if (tokens.meter.style === "blocks") {
      if (wide) blocks = Math.ceil(wide / step - 0.001)
      const shown = level >= 1 ? blocks : Math.max(level > 0 ? 1 : 0, Math.min(blocks - 1, Math.round(level * blocks)))
      const glyphs = span({ color: color(fill) }, "▓".repeat(shown)) + span({ color: c.border }, "░".repeat(blocks - shown))
      return el({ "font-family": fonts.stack.blocks, "font-size": size, "line-height": 1.25, "white-space": "nowrap", overflow: "hidden", width: wide || blocks * step }, glyphs)
    }
    const width = wide || (layout.meter === "full" && room ? room : blocks * step)
    const height = n("meter", "height")
    const knob = tokens.meter.style === "slider" && settable ? n("meter", "knob") : 0
    return el({ position: "relative", width, height: Math.max(height, knob), flex: "none" },
      el({ position: "absolute", left: 0, top: (Math.max(height, knob) - height) / 2, width, height, background: c.border, "border-radius": n("meter", "radius") })
      + el({ position: "absolute", left: 0, top: (Math.max(height, knob) - height) / 2, width: knob / 2 + level * (width - knob), height, background: color(fill), "border-radius": n("meter", "radius") })
      + (knob ? el({ position: "absolute", left: level * (width - knob), top: 0, width: knob, height: knob, background: c.fg, "border-radius": n("meter", "knobRadius") }) : ""))
  }

  function toggle(on, w = n("applet", "switchWidth"), h = n("applet", "switchHeight")) {
    const line = n("size", "dividerWidth"), knob = h - 2 * line
    return el({ position: "relative", width: w, height: h, flex: "none", "box-shadow": `inset 0 0 0 ${line}px ${on ? c.fgSubtle : c.border}`, "border-radius": n("radius", "chip") },
      el({ position: "absolute", top: line, left: on ? w - line - knob : line, width: knob, height: knob, background: on ? c.active : c.offMuted, "border-radius": n("radius", "chip"),
        "box-shadow": on && n("applet", "switchGlow") ? `0 0 ${n("applet", "switchGlow")}px ${alpha(hex.active, n("applet", "switchGlowOpacity"))}` : "" }))
  }

  const picture = (name, kind = "") => assets.picture(name, kind)
  function wallpaper(inner, { dim = 0 } = {}) {
    const cls = picture(tokens.wallpaper)
    return el({ position: "relative", width: SCREEN.width, height: SCREEN.height, overflow: "hidden", "background-color": c.bg },
      (cls ? el({ position: "absolute", inset: 0 }, "", cls) : "") + inner
      + (dim ? el({ position: "absolute", inset: 0, background: c.scrim, opacity: dim }) : ""))
  }

  // ── the bar ──
  function topbar(open = "") {
    const chip = (label, on) => el({ width: n("size", "chip"), height: n("size", "chip"), display: "flex", "align-items": "center", "justify-content": "center", background: on ? c.active : "transparent", "border-radius": n("radius", "chip") },
      text(label, { font: "display", tone: on ? c.activeFg : c.fgSubtle }))
    const applet = (id, inner) => row(inner, n("bar", "iconGap"), { height: n("size", "chip"), background: open === id ? c.surfaceAlt : "transparent", "border-radius": n("radius", "chip"), margin: `0 ${-n("space", "xs")}px`, padding: `0 ${n("space", "xs")}px` })
    const num = v => text(v, { font: "display" })
    const gap = n("bar", "gap")
    return el({ position: "absolute", left: 0, top: 0, width: SCREEN.width, height: n("size", "bar"), background: c.bgAlt },
      row(symbol(n("size", "symbol"), c.fg) + bar1() + chip("一", true), gap, { position: "absolute", left: n("bar", "edge"), top: 0, height: "100%" })
      + row(num("Wed 16 Dec  19:37") + bar1() + num("US") + icon("eye"), gap, { position: "absolute", left: 0, right: 0, top: 0, height: "100%", "justify-content": "center", "white-space": "pre" })
      + row(applet("audio", icon("volume") + num("64")) + applet("battery", num("82%") + battery(0.82, c.fg)) + icon("bluetooth") + icon("wifi") + icon("bell"), gap, { position: "absolute", right: n("bar", "edge"), top: 0, height: "100%" })
      + el({ position: "absolute", left: 0, bottom: 0, width: "100%", height: n("size", "barBorder"), background: c.barLine }))
  }

  // ── applet panels ──
  const panelWidth = n("applet", "width"), padX = n("applet", "paddingX")
  const inner = panelWidth - 2 * padX
  function panel(x, title, kanji, body, footer, on) {
    return surface({ left: x, top: n("size", "bar") + n("panel", "gap"), width: panelWidth, padding: `${n("applet", "paddingTop")}px ${padX}px ${n("applet", "paddingBottom")}px` },
      column(
        row(row(text(title, { size: n("applet", "titleSize"), weight: weights("textMediumWeight") }) + text(kanji, { font: "display", size: n("applet", "kanjiSize"), tone: c.fgSubtle }), n("space", "xs"), { "align-items": "flex-start" }) + spacer + (on === undefined ? "" : toggle(on)), n("applet", "headerGap"))
        + column(body, 0)
        + row(spacer + text(footer, { size: n("applet", "linkSize"), tone: c.fgSubtle, style: { "text-decoration": "underline" } })),
        n("applet", "zoneGap")))
  }
  const sectionLabel = label => text(label, { size: n("applet", "labelSize"), tone: c.off })
  function headline(number, unit, level, caption, settable) {
    if (layout.headline === "stacked") {
      const size = n("applet", "headlineSize")
      return column(row(value(number, size) + (unit ? value(unit, n("applet", "headlineUnitSize")) : "") + spacer + text(caption, { size: n("applet", "secondarySize"), tone: c.off }), 0, { "align-items": "baseline" })
        + meter(level, inner, { target: n("applet", "headlineBlockSize"), settable }), n("applet", "valueGap") - n("space", "sm"))
    }
    const size = n("applet", "valueSize")
    const column1 = size * 1.6 + (unit ? n("applet", "unitSize") : 0)
    return row(row(text(number, { font: "display", size, style: { "line-height": 1.15 } }) + (unit ? text(unit, { font: "display", size: n("applet", "unitSize") }) : ""), 0, { width: column1, "align-items": "baseline", flex: "none" })
      + meter(level, inner - column1 - n("applet", "valueGap"), { target: n("applet", "blockSize"), settable }), n("applet", "valueGap"))
  }
  const item = (name, chosen) => row(text(name, { size: n("applet", "itemSize"), tone: chosen && layout.focus === "square" ? c.fgStrong : c.item }) + (chosen ? stamp() : ""), n("applet", "markGap"))
  function audio(x) {
    const stacked = layout.headline === "stacked"
    return panel(x, "Audio", "音",
      column((stacked ? "" : sectionLabel("output")) + headline("64", "", 0.64, "output", true) + item("Speakers", true) + item("Headphones", false), n("applet", "itemGap")),
      "Sound settings", true)
  }
  function power(x) {
    const stacked = layout.headline === "stacked"
    return panel(x, "Battery", "電",
      column(headline("82", "%", 0.82, "3 h 40 min left", false) + (stacked ? "" : text("3 h 40 min left", { size: n("applet", "secondarySize"), tone: c.fgSubtle })), n("applet", "itemGap"))
      + el({ height: n("applet", "sectionGap") }) + divider(padX) + el({ height: n("applet", "sectionGap") })
      + column(sectionLabel("power profile") + row(item("Saver", false) + spacer + item("Balanced", true) + spacer + item("Performance", false)), n("applet", "itemGap")),
      "Power settings")
  }

  // ── notification ──
  function toast(x, y) {
    const akane = layout.feedback === "akane"
    const action = a => text(a, { size: n("notification", "actionSize"), tone: c.fg, style: { "text-decoration": "underline" } })
    return surface({ left: x, top: y, width: n("notification", "width"), padding: n("notification", "padding") },
      column(
        row(el({ width: n("notification", "iconSize"), height: n("notification", "iconSize"), background: c.surface, "border-radius": akane ? n("notification", "iconRadius") : 0, display: "flex", "align-items": "center", "justify-content": "center" }, icon("bell", n("notification", "iconGlyph"), c.fgSubtle))
          + text("Messages", { size: n("notification", "metaSize"), tone: c.fgSubtle }) + (akane ? text("now", { font: "display", size: n("notification", "metaSize"), tone: c.fgSubtle }) : "") + spacer
          + (akane ? "" : text("now", { size: n("notification", "metaSize"), tone: c.fgSubtle })) + icon("close", n("notification", "closeSize"), c.fgMuted), n("notification", "iconGap"))
        + text("Meet at the shore", { size: n("notification", "titleSize"), weight: weights("textMediumWeight"), tone: akane ? c.fgStrong : c.fg })
        + text("The tide is out at seven. Bring the camera.", { size: n("notification", "bodySize"), tone: c.fgMuted, style: { "white-space": "normal" } })
        + row(action("Reply") + action("Mark as read"), n("notification", "actionGap")),
        n("notification", "rowGap"))
      + el({ position: "absolute", left: 0, bottom: 0, width: "62%", height: n("notification", "progressHeight"), background: c.fg }))
  }

  // ── OSD ──
  const dockHeight = n("dock", "paddingTop") + n("dock", "iconSize") + n("dock", "indicatorGap") + n("dock", "focusHeight") + n("dock", "paddingBottom")
  function osd() {
    const width = n("osd", "width"), height = n("osd", "height"), pad = n("osd", "padding")
    const place = { left: (SCREEN.width - width) / 2, top: SCREEN.height - n("dock", "marginBottom") - dockHeight - n("osd", "marginBottom") - height, width, height }
    if (layout.feedback === "akane") {
      const frame = height - 2 * pad, col = width - frame - 3 * pad
      return surface(place, row(
        el({ width: frame, height: frame, flex: "none", background: c.bg, "box-shadow": `inset 0 0 0 ${n("osd", "markBorder")}px ${c.active}`, display: "flex", "align-items": "center", "justify-content": "center" }, icon("volume", n("osd", "frameIcon"), c.fgStrong))
        + column(row(text("Volume", { size: n("osd", "labelSize"), tone: c.fgSubtle }) + spacer + value("64", n("osd", "labelSize")))
          + meter(0.64, col, { target: 22, settable: false, span: col }), n("osd", "rowGap") - n("space", "xs"), { width: col, height: frame, "justify-content": "space-between" }),
        pad, { padding: pad }))
    }
    return surface(place, row(icon("volume") + meter(0.64, 0, { settable: false }) + text("64", { font: "display", size: n("osd", "valueSize") }), n("space", "md"), { height: "100%", "justify-content": "center" }))
  }

  // ── dock ──
  function dock() {
    const size = n("dock", "iconSize"), akane = layout.dock === "akane"
    const app = (tone, glyph, mark) => column(
      el({ width: size, height: size, background: tone, "border-radius": size / 4, display: "flex", "align-items": "center", "justify-content": "center" }, icon(glyph, size / 2, c.bg, 1.8))
      + row(mark === "focus" ? el({ width: n("dock", "focusWidth"), height: n("dock", "focusHeight"), background: c.active, "box-shadow": n("dock", "focusGlow") ? `0 0 ${n("dock", "focusGlow")}px ${alpha(hex.active, n("dock", "focusGlowOpacity"))}` : "" })
        : mark === "open" ? el({ width: n("dock", "dashWidth"), height: n("dock", "dashHeight"), background: c.fg }) : "", n("dock", "dashGap"), { height: n("dock", "focusHeight"), "justify-content": "center" }),
      n("dock", "indicatorGap"))
    const line = el({ width: n("dock", "dividerWidth"), flex: "none", "align-self": akane ? "stretch" : "flex-start", height: akane ? "auto" : n("dock", "dividerHeight"),
      margin: akane ? `${-n("dock", "paddingTop")}px 0 ${-n("dock", "paddingBottom")}px` : `${(size - n("dock", "dividerHeight")) / 2}px 0 0`, background: akane ? c.line : c.border })
    return el({ position: "absolute", left: 0, width: SCREEN.width, bottom: n("dock", "marginBottom"), display: "flex", "justify-content": "center" },
      el({ display: "flex", gap: n("dock", "gap"), "align-items": "flex-start", background: c.bgAlt, "border-radius": n("dock", "radius"), "box-shadow": `inset 0 0 0 ${n("dock", "border")}px ${akane ? c.line : c.surfaceAlt}`, padding: `${n("dock", "paddingTop")}px ${n("dock", "paddingX")}px ${n("dock", "paddingBottom")}px` },
        app(c.tintCyan, "terminal", "focus") + app(c.tintBlue, "globe", "open") + app(c.tintOrange, "file", "") + line + app(c.tintGreen, "folder", "") + app(c.tintNeutral, "trash", "")))
  }

  // ── windows: Hyprland's frame round an illustration of a file manager ──
  function windows() {
    const gapOut = n("window", "gapsOut"), gapIn = n("window", "gapsIn"), line = n("window", "border"), blur = n("window", "blur")
    const top = n("size", "bar") + gapOut, width = 540
    const frame = (y, height, focused, body) => el({ position: "absolute", left: gapOut, top: y, width, height, "box-sizing": "border-box", overflow: "hidden",
      border: `${line}px solid ${focused ? c.active : c.border}`, "border-radius": n("window", "radius"), opacity: n("window", focused ? "opacity" : "inactiveOpacity"),
      "backdrop-filter": blur ? `blur(${blur * 2}px)` : "", background: c.bgAlt }, body)
    const file = (name, chosen) => row(icon("file", n("size", "icon"), chosen ? c.activeFg : c.fgSubtle) + text(name, { tone: chosen ? c.activeFg : c.fg }), n("space", "md"), { padding: `${n("space", "sm")}px ${n("space", "md")}px`, background: chosen ? c.active : "transparent" })
    const height = SCREEN.height - top - gapOut, first = Math.round((height - 2 * gapIn) * 0.62)
    return frame(top, first, true,
      row(icon("arrow-left", n("size", "icon"), c.fgSubtle) + text("Pictures", { weight: weights("textMediumWeight") }) + spacer + icon("magnify", n("size", "icon"), c.fgSubtle), n("space", "md"), { padding: n("space", "md"), background: c.surface })
      + column(file("shore.jpg", false) + file("tide-table.pdf", true) + file("notes.md", false) + file("waves.png", false), 0, { padding: n("space", "sm"), background: c.bg, height: "100%" }))
      + frame(top + first + 2 * gapIn, height - first - 2 * gapIn, false,
        el({ padding: n("space", "md"), background: c.bg, height: "100%" },
          column(["~ $ nagi theme list", "nagi-shizuka *", "nagi-akane", "~ $"].map(l => text(l, { font: "monoSmall", size: n("size", "monoSmall"), tone: c.fgMuted })).join(""), n("space", "xs"))))
  }

  // ── launcher ──
  function launcher() {
    const w = n("launcher", "width"), h = n("launcher", "height"), padL = n("launcher", "paddingX"), akane = layout.launcher === "akane"
    const note = akane ? c.off : c.fgSubtle, line = el({ height: n("launcher", "border"), flex: "none", background: c.line })
    const key = k => el({ height: n("launcher", "keyHeight"), "min-width": n("launcher", "keyHeight"), "box-sizing": "border-box", padding: `0 ${n("launcher", "keyPaddingX")}px`, display: "flex", "align-items": "center", "justify-content": "center",
      ...(akane ? { background: `linear-gradient(${c.keyTop},${c.keyBottom})`, "border-top": `1px solid ${c.sheen}` } : { border: `${n("launcher", "border")}px solid ${c.border}` }) }, text(k, { size: n("launcher", "keySize"), tone: c.item }))
    const tile = (tone, glyph) => el({ width: n("launcher", "tileSize"), height: n("launcher", "tileSize"), flex: "none", background: tone, "border-radius": n("launcher", "tileRadius"), display: "flex", "align-items": "center", "justify-content": "center" }, icon(glyph, n("launcher", "glyphSize"), c.bg, n("settings", "tileStroke")))
    const entry = (tone, glyph, title, sub, keys, selected) => row(tile(tone, glyph) + el({ width: n("launcher", "iconGap") })
      + text(title, { size: n("launcher", "titleSize"), tone: selected ? c.fgStrong : c.item }) + el({ width: n("launcher", "titleGap") })
      + (selected && layout.focus === "square" ? stamp() + el({ width: n("launcher", "titleGap") }) : "")
      + text(sub, { size: n("launcher", "subtitleSize"), tone: note }) + spacer + text("Command", { size: n("launcher", "accessorySize"), tone: note })
      + (keys ? el({ width: n("launcher", "accessoryGap") }) + row(keys.map(key).join(""), n("launcher", "keySpacing")) : ""),
    0, { height: n("launcher", "rowHeight"), flex: "none", margin: `0 ${n("launcher", "bandInset")}px`, padding: `0 ${padL - n("launcher", "bandInset")}px`,
      background: selected && layout.focus !== "square" ? c.surfaceAlt : "transparent", "border-radius": n("radius", "chip") })
    const mark = el({ width: n("launcher", "markSize"), height: n("launcher", "markSize"), flex: "none", background: c.active, "border-radius": n("launcher", "markRadius"), display: "flex", "align-items": "center", "justify-content": "center" },
      text("凪", { font: "display", size: n("launcher", "markGlyph"), tone: c.activeFg }))
    return surface({ left: (SCREEN.width - w) / 2, top: SCREEN.height * n("launcher", "topFraction"), width: w, height: h }, column(
      row(mark + el({ width: n("launcher", "cursorWidth"), height: n("launcher", "cursorHeight"), background: c.fg }) + text("Search apps and commands…", { size: n("launcher", "searchSize"), tone: c.off }), n("launcher", "searchGap"), { height: n("launcher", "searchHeight"), flex: "none", padding: `0 ${padL}px` })
      + line
      + column(el({ padding: `${n("launcher", "sectionTop")}px ${padL}px ${n("launcher", "sectionBottom")}px` }, text("Commands", { size: n("launcher", "sectionSize"), tone: note }))
        + entry(c.tintNeutral, "info", "About Nagi", "Nagi", null, true) + entry(c.tintOrange, "apps", "Applications", "", ["Super", "A"]) + entry(c.tintOrange, "image", "Change Wallpaper", "Nagi")
        + entry(c.tintCyan, "clipboard", "Clipboard History", "Clipboard", ["Super", "V"]) + entry(c.tintBlue, "download", "Downloads", "Files", ["Super", "D"]) + entry(c.tintYellow, "smile", "Emoji", "")
        + entry(c.tintBlue, "file", "Files", "Search") + entry(c.tintPurple, "moon", "Suspend", "Nagi") + entry(c.tintGreen, "lock", "Lock", "Nagi"), 0, { flex: 1, overflow: "hidden" })
      + line
      + row(el({ width: n("launcher", "footerTile"), height: n("launcher", "footerTile"), flex: "none", background: c.tintNeutral, "border-radius": n("launcher", "footerTileRadius"), display: "flex", "align-items": "center", "justify-content": "center" }, text("凪", { font: "display", size: n("launcher", "footerGlyph"), tone: c.bg })) + text("Nagi", { size: n("launcher", "footerTextSize"), tone: c.fgSubtle }) + spacer + text("Run Command", { size: n("launcher", "footerTextSize"), tone: c.fgMuted }) + key("↵")
        + el({ width: 1, height: n("launcher", "dividerHeight"), background: c.border, margin: `0 ${n("launcher", "footerKeyGap")}px` }) + text("Actions", { size: n("launcher", "footerTextSize"), tone: c.fgMuted }) + key("Ctrl") + key("K"),
      n("launcher", "footerIconGap"), { height: n("launcher", "footerHeight"), flex: "none", padding: `0 ${n("launcher", "footerPaddingRight")}px 0 ${n("launcher", "footerPaddingLeft")}px` }),
      0, { height: "100%" }), c.border)
  }

  // ── power menu and a confirmation ──
  function dialogs() {
    const akane = layout.dialog === "akane", lined = layout.divider === "line" && layout.focus === "square"
    const pad = n("power", "padding")
    const tiles = [["lock", "Lock"], ["moon", "Suspend"], ["logout", "Log out"], ["refresh", "Restart"], ["power", "Shut down"]]
    const tile = ([glyph, label], i) => {
      const chosen = i === 4, tone = chosen ? (lined ? c.fgStrong : c.fg) : c.fgMuted
      return column(icon(glyph, n("power", "iconSize"), tone) + row(text(label, { size: n("size", "textSmall"), tone }) + (lined && chosen ? stamp() : ""), n("applet", "markGap")),
        lined ? n("space", "lg") : n("space", "md"), { width: n("power", "tileWidth"), height: n("power", "tileHeight"), "align-items": "center", "justify-content": "center", background: chosen && !lined ? c.surfaceAlt : "transparent", "box-shadow": lined && i < 4 ? `inset ${-n("size", "dividerWidth")}px 0 0 ${c.line}` : "" })
    }
    const padX1 = akane ? n("dialog", "paddingX") : n("panel", "padding"), padY = akane ? n("dialog", "paddingY") : n("panel", "padding")
    const titleSize = akane ? n("dialog", "titleSize") : n("size", "text")
    const height = akane ? n("dialog", "buttonHeight") : n("button", "height")
    const button = (label, danger, focused) => el({ height, padding: `0 ${akane ? n("dialog", "buttonPaddingX") : n("button", "paddingX")}px`, display: "flex", "align-items": "center",
      border: `${n("button", "border")}px solid ${danger ? c.danger : c.off}`, outline: focused ? `${n("button", "border")}px solid ${akane ? c.fgStrong : c.fgSubtle}` : "", "outline-offset": n("button", "focusGap"), "border-radius": n("radius", "chip") },
      text(label, { size: akane ? n("dialog", "buttonSize") : n("size", "textSmall"), tone: danger ? c.dangerText : c.fg }))
    const width = n("dialog", "width"), bodySize = akane ? n("dialog", "bodySize") : n("size", "text")
    const count = akane
      ? row(text("Shuts down by itself in", { size: bodySize, tone: c.fgMuted }) + value("10", n("dialog", "countSize")) + text("seconds.", { size: bodySize, tone: c.fgMuted }), n("dialog", "countGap"), { "align-items": "baseline" })
      : text("Shuts down by itself in 10 seconds.", { size: bodySize, tone: c.fgMuted })
    const dialog = surface({ left: (SCREEN.width - width) / 2, top: 120, width, padding: `${padY}px ${padX1}px` }, column(
      row(text("Shut down the computer?", { size: titleSize, weight: weights("textMediumWeight") }) + text("止", { font: "display", size: akane ? n("dialog", "kanjiSize") : n("panel", "kanjiSize"), tone: c.fgSubtle }), n("space", "xs"), { "align-items": "flex-start" })
      + column(count + meter(1, width - 2 * padX1, { target: akane ? n("dialog", "meterSize") : 0, settable: false }), akane ? n("dialog", "bodyGap") : n("space", "md"))
      + row(spacer + button("Cancel", false, true) + button("Shut down now", true, false), akane ? n("dialog", "buttonGap") : n("button", "gap")),
      akane ? n("dialog", "zoneGap") : n("space", "md")))
    const menu = el({ position: "absolute", left: 0, width: SCREEN.width, top: 440, display: "flex", "justify-content": "center" },
      el({ display: "flex", gap: lined ? 0 : n("power", "gap"), padding: pad, background: c.bgAlt, "box-shadow": border(), "border-radius": n("radius", "panel") }, tiles.map(tile).join("")))
    return wallpaper(topbar() + el({ position: "absolute", inset: 0, background: c.scrim, opacity: n("dialog", "scrimOpacity") }) + dialog + menu)
  }

  // ── a page of Settings ──
  function settings() {
    const akane = layout.settings === "akane", margin = n("settings", "screenMargin")
    const width = Math.min(n("settings", "width"), SCREEN.width - 2 * margin), height = SCREEN.height - n("size", "bar") - 2 * margin
    const sidebar = n("settings", "sidebarWidth"), side = n("settings", "sidebarPaddingX")
    const tile = (tone, glyph) => el({ width: n("settings", "tileSize"), height: n("settings", "tileSize"), flex: "none", background: tone, "border-radius": n("settings", "tileRadius"), display: "flex", "align-items": "center", "justify-content": "center" }, icon(glyph, n("settings", "tileGlyph"), c.bg, n("settings", "tileStroke")))
    const entry = (tone, glyph, label, current) => row(tile(tone, glyph) + text(label, { size: n("settings", "itemSize"), tone: akane ? (current ? c.fgStrong : c.fgMuted) : c.fg })
      + (current ? (akane ? "" : spacer) + stamp() : ""), n("settings", "itemIconGap"), { height: n("settings", "itemHeight"), padding: `0 ${n("settings", "itemPaddingX")}px`, background: current && !akane ? c.surfaceAlt : "transparent" })
    const group = label => el({ padding: `${n("settings", "groupTop")}px ${n("settings", "itemPaddingX")}px ${n("settings", "groupBottom")}px` }, text(label, { size: n("settings", "groupSize"), tone: akane ? c.off : c.fgSubtle }))
    const search = row(icon("magnify", n("settings", "searchIcon"), c.off) + text("Search settings…", { size: n("settings", "itemSize"), tone: c.off }), n("settings", "searchGap"),
      { height: n("settings", "searchHeight"), padding: `0 ${n("settings", "searchPaddingX")}px`, ...(akane ? { "border-bottom": `1px solid ${c.border}` } : { background: c.surfaceAlt }) })
    const nav = column(search + group("System") + entry(c.tintNeutral, "sliders", "General") + entry(c.tintOrange, "palette", "Appearance", true) + entry(c.tintBlue, "keyboard", "Shortcuts") + entry(c.tintCyan, "monitor", "Displays")
      + entry(c.tintBlue, "wifi", "Network") + entry(c.tintBlue, "bluetooth", "Bluetooth") + entry(c.tintPurple, "volume", "Sound") + entry(c.tintGreen, "power", "Power"), n("settings", "itemGap"),
      { width: sidebar, "box-sizing": "border-box", flex: "none", padding: `${n("settings", "sidebarPaddingY")}px ${side}px`, background: c.bg, "box-shadow": akane ? `inset -1px 0 0 ${c.line}` : "" })
    const rowOf = (label, detail, control) => row(column(text(label, { size: n("settings", "rowSize"), tone: c.label }) + (detail ? text(detail, { size: n("settings", "detailSize"), tone: akane ? c.off : c.fgSubtle }) : ""), n("settings", "detailGap")) + spacer + control, 0, { "min-height": n("settings", "rowHeight") })
    const select = v => row(text(v, { size: n("settings", "controlSize"), tone: c.item }) + icon("chevron-down", n("settings", "chevronSize"), c.item, n("settings", "chevronStroke")), n("settings", "chevronGap"))
    const accents = theme.accents.length
      ? row(theme.accents.map(a => row(el({ width: n("settings", "checkSize"), height: n("settings", "checkSize"), background: color(a.active) }) + text(a.name, { size: n("settings", "segmentSize"), tone: c.fg }) + (a.id === theme.accent ? stamp() : ""), n("settings", "segmentMarkGap"))).join(""), n("settings", "keysGap"))
      : row(el({ width: n("settings", "checkSize"), height: n("settings", "checkSize"), background: c.active }) + text("one color", { size: n("settings", "controlSize"), tone: c.fgSubtle }), n("settings", "segmentMarkGap"))
    const section = label => column(el({ height: n("settings", "sectionGap") / 2 }) + el({ height: 1, background: c.barLine }) + el({ height: n("settings", "sectionGap") / 2 }) + text(label, { size: n("settings", "sectionTitleSize"), tone: akane ? c.off : c.fgSubtle }) + el({ height: n("settings", "sectionTitleGap") }))
    const button = label => el({ height: n("settings", "buttonHeight"), padding: `0 ${n("settings", "buttonPaddingX")}px`, display: "flex", "align-items": "center", border: `1px solid ${c.border}` }, text(label, { size: n("settings", "buttonSize"), tone: c.fg }))
    const page = column(
      row(row(text("Appearance", { size: n("settings", "titleSize"), weight: weights("textMediumWeight"), tone: c.fgStrong }) + text("装", { font: "display", size: n("settings", "kanjiSize"), tone: c.fgSubtle }), n("space", "xs"), { "align-items": "flex-start" }) + spacer
        + text("nagi settings open appearance", { font: "monoSmall", size: n("size", "monoSmall"), tone: c.offMuted }), 0, { height: n("settings", "titleHeight") })
      + el({ height: n("settings", "titleGap") })
      + text("Theme", { size: n("settings", "sectionTitleSize"), tone: akane ? c.off : c.fgSubtle })
      + column(rowOf("Theme", "The colors and arrangement of the shell", select(tokens.name)) + rowOf("Accent", "", accents) + rowOf("Surface borders", "A thin line round panels and dialogs", toggle(true, n("settings", "switchWidth"), n("settings", "switchHeight"))), n("settings", "rowSpacing"))
      + section("Sound")
      + column(rowOf("Output volume", "", row(meter(0.64, n("settings", "levelMeterWidth"), { target: n("settings", "levelBlockSize") }) + text("64", { font: "display", size: n("settings", "levelNumberSize") }), n("settings", "sliderValueGap"))) + rowOf("Wallpaper", "", button("Choose…")), n("settings", "rowSpacing")),
      0, { flex: 1, "box-sizing": "border-box", padding: `${n("settings", "contentPaddingY")}px ${n("settings", "contentPaddingX")}px`, background: c.bgAlt, "max-width": width - sidebar })
    return wallpaper(topbar() + el({ position: "absolute", left: (SCREEN.width - width) / 2, top: n("size", "bar") + margin, width, height, display: "flex", overflow: "hidden", "box-sizing": "border-box",
      border: `${n("window", "border")}px solid ${c.active}`, "border-radius": n("window", "radius") }, nav + page))
  }

  // ── lock screen ──
  function lock() {
    const akane = layout.lock === "akane", x = n("lock", "marginX"), timeSize = n("lock", "timeSize")
    const cls = akane && tokens.lock.wallpaper ? picture(tokens.lock.wallpaper, "lock") : ""
    const veil = Math.min(1, Math.max(0, n("lock", "veil")))
    const behind = cls ? el({ position: "absolute", inset: 0 }, "", cls) + (veil ? el({ position: "absolute", inset: 0, background: c.bg, opacity: veil }) : "") : ""
    const time = akane
      ? value("19:37", timeSize, c.valueBigTop, c.valueBigBottom, n("lock", "timeStop"), { "letter-spacing": n("lock", "timeSpacing") })
      : text("19:37", { font: "display", size: timeSize, style: { "line-height": 1.15 } })
    const field = el({ width: n("lock", "fieldWidth"), height: n("lock", "fieldHeight"), "box-sizing": "border-box", display: "flex", "align-items": "center", gap: n("space", "xs"), padding: `0 ${n("lock", "fieldPadding")}px`,
      border: `${n("lock", "fieldBorder")}px solid ${akane ? c.border : c.fg}`, background: akane && n("lock", "fieldFill") ? alpha(hex.bgAlt, n("lock", "fieldFill")) : "transparent" },
      el({ width: n("lock", "cursorWidth"), height: n("lock", "cursorHeight"), background: c.fg }) + text("Enter password", { size: n("lock", "hintSize"), tone: c.off })
      + (akane ? spacer + text("Enter to unlock", { size: n("lock", "hintSize"), tone: c.off }) : ""))
    const hint = akane ? "" : row(el({ width: n("lock", "keySize"), height: n("lock", "keySize"), display: "flex", "align-items": "center", "justify-content": "center", border: `${n("lock", "keyBorder")}px solid ${c.border}` }, text("↵", { size: n("size", "textSmall"), tone: c.off })) + text("unlock", { size: n("size", "textSmall"), tone: c.off }), n("space", "xs"), { "margin-top": n("space", "md") })
    const group = column(time
      + el({ "margin-top": n("lock", "dateGap") - timeSize * 0.15 }, text("Wed 16 Dec", { size: n("lock", "dateSize"), tone: akane ? c.fgStrong : c.fgMuted }))
      + row((akane ? "" : icon("user", n("size", "icon"), c.fgSubtle)) + text("user", { size: n("lock", "userSize"), tone: c.fgSubtle }), n("space", "xs"), { "margin-top": n("lock", "userGap"), "margin-bottom": n("lock", "fieldGap") })
      + field + hint, 0, { position: "absolute", left: x, top: (SCREEN.height - timeSize * 1.15 - 160) / 2 + n("lock", "offsetY"), "align-items": "flex-start" })
    const brand = el({ position: "absolute", ...(akane ? { right: n("lock", "markRight"), top: n("lock", "markTop") } : { left: n("lock", "cornerMargin"), bottom: n("lock", "cornerMargin") - n("lock", "markSize") / 2 }) },
      text("凪", { font: "display", size: n("lock", "markSize"), tone: akane ? c.fg : c.fgSubtle }))
    const status = row(battery(0.82, c.fg) + text("82%", { font: "display", tone: c.fgMuted }) + el({ width: n("space", "lg") }) + icon("wifi", n("size", "icon"), c.fgMuted) + el({ width: n("space", "lg") }) + text("us", { font: "display", tone: c.fgMuted }), n("space", "xs"),
      { position: "absolute", ...(akane ? { left: x, bottom: n("lock", "statusBottom") } : { right: n("lock", "cornerMargin"), bottom: n("lock", "cornerMargin") - 8 }) })
    return el({ position: "relative", width: SCREEN.width, height: SCREEN.height, overflow: "hidden", background: c.bg }, behind + group + brand + status)
  }

  const notificationX = SCREEN.width - n("notification", "gap") - n("notification", "width")
  const audioX = SCREEN.width - n("notification", "gap") - panelWidth
  return {
    desktop: () => wallpaper(windows() + topbar("audio") + audio(audioX) + power(audioX - panelWidth - n("space", "md")) + toast(notificationX, 400) + osd() + dock()),
    launcher: () => wallpaper(topbar() + dock() + launcher()),
    dialogs, settings, lock, layout,
  }
}

// ── pictures and fonts ──────────────────────────────────────────────────

function pictureFile(theme, name, kind) {
  if (typeof name !== "string" || !name) return ""
  if (!name.includes("/")) return path.join(root, "default/wallpapers", kind, name, "1920x1080.png")
  // a picture of the theme's folder, and only of it: this file may be sent to someone
  try {
    const real = fs.realpathSync(name)
    return theme.dir && real.startsWith(fs.realpathSync(theme.dir) + path.sep) ? real : ""
  } catch (e) { return "" }
}

const MAGIC = [["89504e47", "image/png"], ["ffd8ff", "image/jpeg"], ["52494646", "image/webp"]]
function dataPicture(file) {
  let buf
  try { buf = fs.readFileSync(file) } catch (e) { return "" }
  const type = MAGIC.find(([m]) => buf.toString("hex", 0, m.length / 2) === m)
  if (!type) return ""
  // smaller, when ImageMagick is there
  const small = spawnSync("magick", [type[1].slice(6) + ":-", "-resize", "960x540^", "-strip", "-quality", "82", "jpg:-"], { input: buf, maxBuffer: 16 * 1024 * 1024 })
  if (small.status === 0 && small.stdout.length && small.stdout.length < buf.length) return "data:image/jpeg;base64," + small.stdout.toString("base64")
  return "data:" + type[1] + ";base64," + buf.toString("base64")
}

// the files of an installed family, as fontconfig knows them
function installedFiles(family) {
  const r = run("fc-list", [family.replace(/[\\:,-]/g, "\\$&"), "file"])
  return r.code === 0 ? r.out.split("\n").map(l => l.replace(/:\s*$/, "").trim()).filter(f => /\.(ttf|otf)$/i.test(f)).sort() : []
}

// the four roles of a theme → the files each is drawn with
function roleFiles(theme) {
  const out = {}
  for (const role of rules.ROLES) {
    const family = String(theme.tokens.font[role] || "")
    const asked = theme.fonts?.[role]
    let files = bundledFiles(family)
    if (asked?.files && !files.length) {
      const home = fs.realpathSync(theme.dir) + path.sep
      files = asked.files.map(f => { try { return fs.realpathSync(path.join(theme.dir, f)) } catch (e) { return "" } }).filter(f => f.startsWith(home) && fs.statSync(f).isFile())
    }
    if (!files.length) files = installedFiles(family)
    // no more than a role can use: a family may have dozens
    if (files.length > 4) {
      const plain = files.filter(f => !/italic|oblique|condensed|expanded/i.test(path.basename(f)))
      files = (plain.length ? plain : files).filter(f => /regular|medium|bold|[-_](400|500|700)|variable|\[/i.test(path.basename(f))).concat(plain, files).filter((f, i, all) => all.indexOf(f) === i).slice(0, 4)
    }
    out[role] = { family, files }
  }
  return out
}

function assetsFor() {
  const icons = readJson(path.join(root, "shell/icons/icons.json"))
  const blocksFile = bundledFiles("departure mono")[0]
  const pictures = new Map()
  const faces = new Map() // file → { alias }
  const notes = new Set()
  const missing = new Set()
  const alias = file => {
    if (!faces.has(file)) faces.set(file, "f" + faces.size)
    return faces.get(file)
  }
  const families = new Map() // a list of files → alias of one family with those weights
  const family = files => {
    const key = files.join("\n")
    if (!families.has(key)) families.set(key, "nf" + families.size)
    return families.get(key)
  }
  return {
    icons, notes, missing,
    blockAdvance: advance(fs.readFileSync(blocksFile), "░", 0.64),
    picture(theme, name, kind) {
      const file = pictureFile(theme, name, kind)
      if (!file) return ""
      if (!pictures.has(file)) {
        const data = dataPicture(file)
        if (!data) notes.add("A wallpaper couldn't be read: " + name)
        pictures.set(file, data ? { cls: "wp" + pictures.size, data } : null)
      }
      return pictures.get(file)?.cls || ""
    },
    fonts(theme) {
      const roles = roleFiles(theme)
      // the shell's fallback for a glyph the font hasn't: Nagi's own, always there
      const fallback = `"${family(bundledFiles("zen kaku gothic new"))}","${family(bundledFiles("shippori mincho"))}"`
      const stack = {}
      for (const role of rules.ROLES) {
        const { family: name, files } = roles[role]
        const first = files.length ? `"${family(files)}"` : `"${name.replace(/[^\p{L}\p{N} ._-]/gu, "")}"`
        if (!files.length) notes.add(`font.${role} "${name}": no file of it was found; the browser uses its own, if it has one`)
        stack[role] = `${first},${fallback},${role === "display" ? "serif" : role === "text" ? "sans-serif" : "monospace"}`
      }
      stack.blocks = `"${family([blocksFile])}",monospace`
      return { stack }
    },
    css(used) {
      const out = []
      for (const [key, name] of families) {
        for (const file of key.split("\n")) {
          let buf
          try { buf = fs.readFileSync(file) } catch (e) { continue }
          if (!parse(buf)) { notes.add("Not a font a browser reads: " + path.basename(file)); continue }
          let data = subset(buf, used)
          if (!data && buf.length <= FONT_MOST) data = buf
          if (!data) { notes.add(path.basename(file) + " is too large to put in the file and can't be cut down: the browser uses another font for it"); continue }
          out.push(`@font-face{font-family:"${name}";font-weight:${+weight(buf)};src:url(data:font/${data.readUInt32BE(0) === 0x4f54544f ? "otf" : "ttf"};base64,${data.toString("base64")})}`)
        }
      }
      for (const p of pictures.values()) if (p) out.push(`.${p.cls}{background:url(${p.data}) center/cover}`)
      return out.join("\n")
    },
  }
}

// ── the page ────────────────────────────────────────────────────────────

const PAIRS = [["fg", "bg"], ["fg", "surface"], ["fgMuted", "bgAlt"], ["fgSubtle", "bgAlt"], ["fgStrong", "bg"], ["item", "bgAlt"], ["label", "bgAlt"],
  ["off", "bgAlt"], ["activeText", "bgAlt"], ["activeFg", "active"], ["dangerText", "bgAlt"], ["dangerFg", "danger"], ["warning", "bgAlt"]]
const LEAST = name => ["off"].includes(name) ? 0 : ["activeText", "activeFg", "dangerText", "dangerFg", "warning"].includes(name) ? 3 : 4.5

function palette(theme) {
  const c = theme.tokens.color
  const names = Object.keys(c).filter(k => rules.HEX.test(c[k])).sort()
  const swatches = names.map(k => `<li><i style="background:${color(c[k])}"></i><b>${escape(k)}</b><code>${escape(c[k])}</code></li>`).join("")
  const rows = PAIRS.filter(([a, b]) => rules.HEX.test(c[a]) && rules.HEX.test(c[b])).map(([a, b]) => {
    const ratio = rules.contrast(c[a], c[b]), least = LEAST(a)
    return `<tr><td><span class="pair" style="color:${color(c[a])};background:${color(c[b])}">Aa 凪 09</span></td><td>${a} on ${b}</td><td>${(Math.floor(ratio * 10) / 10).toFixed(1)}:1</td><td>${ratio < least ? `<strong>under ${least}</strong>` : least ? "ok" : "quiet"}</td></tr>`
  }).join("")
  return `<h3>Contrast</h3><table>${rows}</table><h3>Colors</h3><ul class="swatches">${swatches}</ul>`
}

const NOT_DRAWN = [
  "Text is laid out by the browser: widths and baselines differ by a few pixels.",
  "App icons are placeholders (yours come from the icon theme); the windows are an illustration (each app keeps its own theme; GTK and Qt take these colors).",
  "Not drawn: Alt+Tab, Super+Tab, screen capture, recording, the password request, the greeter (it uses Nagi's base theme), animations.",
  "Glows, blur and Departure Mono's pixel edges are approximations.",
  "The wallpaper is the theme's: one you chose yourself stays on your desktop. Your user.lua wins over the theme's window values.",
]

const stage = (title, body) => `<figure><svg viewBox="0 0 ${SCREEN.width} ${SCREEN.height}" role="img" aria-label="${title}"><foreignObject width="${SCREEN.width}" height="${SCREEN.height}"><div xmlns="http://www.w3.org/1999/xhtml" class="screen">${body}</div></foreignObject></svg><figcaption>${title}</figcaption></figure>`

// what reads badly or isn't used: `nagi theme check`'s, and an arrangement nothing draws
function problemsOf(theme) {
  const unknown = Object.entries(theme.tokens.layout || {}).filter(([k, v]) => !LAYOUTS[k]?.includes(v))
    .map(([k, v]) => LAYOUTS[k] ? `layout.${k} "${v}" is not "${LAYOUTS[k].join('" or "')}": "${LAYOUTS[k][0]}" is used` : `layout.${k} is not an arrangement`)
  return [...theme.problems, ...unknown, ...rules.warnings(theme.tokens)]
}

export function page(themes) {
  const assets = assetsFor()
  const columns = themes.map(theme => {
    const picker = { ...assets, picture: (name, kind) => assets.picture(theme, name, kind) }
    const p = painter(theme, picker)
    const t = theme.tokens
    const warnings = problemsOf(theme)
    const arrangement = Object.entries(p.layout).map(([k, v]) => k + " " + v).join(" · ")
    return `<section><h2>${escape(t.name)}</h2><p class="meta">${escape(theme.id)}${theme.user ? " · over " + escape(theme.base) : ""} · ${escape(t.scheme || "dark")} · ${escape(t.font.display)} / ${escape(t.font.text)} · meter ${escape(t.meter.style)}</p>`
      + (warnings.length ? `<ul class="warnings">${warnings.map(w => `<li>${escape(w)}</li>`).join("")}</ul>` : "")
      + stage("Desktop", p.desktop()) + stage("Launcher", p.launcher())
      + `<div class="small">${stage("Power menu and confirmation", p.dialogs())}${stage("Settings", p.settings())}${stage("Lock screen", p.lock())}</div>`
      + palette(theme) + `<p class="meta">${escape(arrangement)}</p></section>`
  }).join("\n")
  const notes = [...assets.notes, ...(assets.missing.size ? ["Values the theme lacks, drawn as 0: " + [...assets.missing].join(", ")] : []), ...NOT_DRAWN]
  const body = `<h1>Nagi theme preview</h1><p class="meta">An approximation to choose by, not a screenshot.</p><main style="grid-template-columns:repeat(${themes.length},minmax(${themes.length > 1 ? 520 : 0}px,1fr))">${columns}</main><footer><ul>${notes.map(n => `<li>${escape(n)}</li>`).join("")}</ul></footer>`
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">
<title>Nagi theme preview</title><style>
${assets.css(body + " …")}
body{margin:0;padding:24px;background:#77777f;color:#111;font:14px/1.4 system-ui,sans-serif}
h1{margin:0;font-size:20px}h2{margin:16px 0 0;font-size:18px}h3{font-size:14px;margin:16px 0 8px}
main{display:grid;gap:24px;overflow-x:auto;${themes.length === 1 ? "max-width:1280px" : ""}}
section{background:#f2f2f4;padding:12px;min-width:0}
figure{margin:12px 0 0}svg{max-width:none}figure>svg{display:block;width:100%;height:auto}figcaption{font-size:12px;color:#444}
.screen{width:${SCREEN.width}px;height:${SCREEN.height}px;overflow:hidden;text-align:left;font-size:13px;line-height:1.3}
.small{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
.meta{margin:4px 0;color:#444;font-size:12px}
.warnings{margin:8px 0;padding:8px 8px 8px 24px;background:#ffe9a8}
table{border-collapse:collapse;font-size:12px}td{padding:2px 10px 2px 0}.pair{display:inline-block;padding:2px 8px}
.swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;padding:0;margin:0;list-style:none;font-size:11px}
.swatches li{display:grid;grid-template-columns:28px 1fr;column-gap:6px}.swatches i{grid-row:span 2;width:28px;height:28px;box-shadow:0 0 0 1px #0003}
footer{margin-top:16px;background:#f2f2f4;padding:8px 12px;font-size:12px}
</style></head><body>${body}</body></html>
`
}

export function preview(args) {
  const specs = []
  let out = "", open = false
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--open") open = true
    else if (args[i] === "--out" && args[i + 1]) out = path.resolve(args[++i])
    else if (args[i].startsWith("-")) fail(USAGE)
    else specs.push(args[i])
  }
  if (!specs.length) fail(USAGE)
  if (specs.length > MOST) fail("preview: " + MOST + " themes at most")
  if (out && !/\.html?$/i.test(out)) fail("preview: --out takes a .html file")
  const themes = specs.map(resolve)
  if (!out) out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "nagi-preview-")), "preview.html")
  try {
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.writeFileSync(out, page(themes))
  } catch (e) {
    fail("preview: can't write " + out + ": " + e.message)
  }
  for (const t of themes) for (const w of problemsOf(t)) console.error("nagi: theme: " + t.id + ": " + w)
  print(out)
  if (open) spawn("xdg-open", [out], { detached: true, stdio: "ignore" }).on("error", () => console.error("nagi: theme: preview: can't open it (no xdg-open)")).unref()
}
