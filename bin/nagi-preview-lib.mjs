// What `nagi theme preview` and `nagi applet preview` draw with: a theme's values as CSS, the small
// pieces of the shell (text, icons, meters, switches, the bar, a panel's frame), its fonts and
// pictures, and the file written. The values are the resolved theme's (the shell's own rules,
// shell/js/themes.js), the drawing is its own, not QML: a change to how one of these looks in the
// shell is made here too. All text goes through escape().
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { spawn, spawnSync } from "node:child_process"
import { root, fail, print, run, readJson } from "./nagi-theme-lib.mjs"
import { rules, isRepo, isUser, load, fromFile, withAccent } from "./nagi-theme-user.mjs"
import { parse, weight, advance, subset } from "./nagi-theme-font.mjs"

export const MOST = 6
// a font that can't be cut down (CFF, variable) goes in whole up to this size
const FONT_MOST = 4 * 1024 * 1024
export const SCREEN = { width: 1280, height: 720, scale: 1.5 }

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

export function resolve(spec) {
  const looksLikePath = spec.includes("/") || spec.endsWith(".json") || spec === "."
  if (!looksLikePath && (isRepo(spec) || isUser(spec))) return load(spec)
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
export function color(value) {
  if (typeof value !== "string" || !rules.HEX.test(value)) return "#ff00ff"
  if (value.length === 7) return value
  const [a, r, g, b] = [1, 3, 5, 7].map(i => parseInt(value.substr(i, 2), 16))
  return `rgba(${r},${g},${b},${+(a / 255).toFixed(3)})`
}
export const alpha = (hex, a) => {
  const full = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#" + String(hex).slice(-6)
  const [r, g, b] = [1, 3, 5].map(i => parseInt(full.substr(i, 2), 16) || 0)
  return `rgba(${r},${g},${b},${+a.toFixed(3)})`
}

const UNITLESS = new Set(["opacity", "font-weight", "line-height", "flex", "z-index"])
const css = style => Object.entries(style).filter(([, v]) => v !== undefined && v !== "")
  .map(([k, v]) => k + ":" + (typeof v === "number" && !UNITLESS.has(k) ? +v.toFixed(2) + "px" : v)).join(";")
export const el = (style, inner = "", cls = "") => `<div${cls ? ` class="${cls}"` : ""} style="${escape(css(style))}">${inner}</div>`
export const span = (style, inner) => `<span style="${escape(css(style))}">${inner}</span>`

// ── one theme's pieces ──────────────────────────────────────────────────

export function brush(theme, assets) {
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
  const icon = (name, size = n("size", "icon"), tone = c.fg, stroke = n("size", "iconStroke"), path = assets.icons[name] || "") =>
    `<svg width="${+size}" height="${+size}" viewBox="0 0 24 24" fill="none" stroke="${tone}" stroke-width="${+stroke}" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="${escape(path)}"/></svg>`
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
  // `chipBefore`: what comes first on the right; `more`: what comes last on the left and in the center
  function topbar(open = "", chipBefore = "", more = {}) {
    const chip = (label, on) => el({ width: n("size", "chip"), height: n("size", "chip"), display: "flex", "align-items": "center", "justify-content": "center", background: on ? c.active : "transparent", "border-radius": n("radius", "chip") },
      text(label, { font: "display", tone: on ? c.activeFg : c.fgSubtle }))
    const applet = (id, inner) => row(inner, n("bar", "iconGap"), { height: n("size", "chip"), background: open === id ? c.surfaceAlt : "transparent", "border-radius": n("radius", "chip"), margin: `0 ${-n("space", "xs")}px`, padding: `0 ${n("space", "xs")}px` })
    const num = v => text(v, { font: "display" })
    const gap = n("bar", "gap")
    return el({ position: "absolute", left: 0, top: 0, width: SCREEN.width, height: n("size", "bar"), background: c.bgAlt },
      row(symbol(n("size", "symbol"), c.fg) + bar1() + chip("一", true) + (more.left || ""), gap, { position: "absolute", left: n("bar", "edge"), top: 0, height: "100%" })
      + row(num("Wed 16 Dec  19:37") + bar1() + num("US") + icon("eye") + (more.center ? bar1() + more.center : ""), gap, { position: "absolute", left: 0, right: 0, top: 0, height: "100%", "justify-content": "center", "white-space": "pre" })
      + row(chipBefore + applet("audio", icon("volume") + num("64")) + applet("battery", num("82%") + battery(0.82, c.fg)) + icon("bluetooth") + (open === "network" ? applet("network", icon("wifi")) : icon("wifi")) + icon("bell"), gap, { position: "absolute", right: n("bar", "edge"), top: 0, height: "100%" })
      + el({ position: "absolute", left: 0, bottom: 0, width: "100%", height: n("size", "barBorder"), background: c.barLine }))
  }

  // ── applet panels ──
  const panelWidth = n("applet", "width"), padX = n("applet", "paddingX")
  const inner = panelWidth - 2 * padX
  function panel(x, title, kanji, body, footer, on, width = panelWidth) {
    return surface({ left: x, top: n("size", "bar") + n("panel", "gap"), width, padding: `${n("applet", "paddingTop")}px ${padX}px ${n("applet", "paddingBottom")}px` },
      column(
        row(row(text(title, { size: n("applet", "titleSize"), weight: weights("textMediumWeight") }) + text(kanji, { font: "display", size: n("applet", "kanjiSize"), tone: c.fgSubtle }), n("space", "xs"), { "align-items": "flex-start" }) + spacer + (on === undefined ? "" : toggle(on)), n("applet", "headerGap"))
        + column(body, 0)
        + (footer ? row(spacer + text(footer, { size: n("applet", "linkSize"), tone: c.fgSubtle, style: { "text-decoration": "underline" } })) : ""),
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
  return { tokens, c, hex, n, layout, fonts, weights, text, value, symbol, icon, battery, border, surface, row, column, spacer, stamp, divider, bar1,
    meter, toggle, picture, wallpaper, topbar, panelWidth, padX, inner, panel, sectionLabel, headline, item }
}

// ── pictures and fonts ──────────────────────────────────────────────────

function pictureFile(theme, name, kind) {
  if (typeof name !== "string" || !name) return ""
  // the shell takes only Nagi's for the login screen; a draft of one may show the picture it brings
  if (kind === "greeter" && theme.dir && /\.(png|jpe?g|webp)$/i.test(name)) name = path.join(theme.dir, name)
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

export function assetsFor() {
  const icons = readJson(path.join(root, "shell/icons/icons.json"))
  const blocksFile = bundledFiles("departure mono")[0]
  const pictures = new Map()
  const faces = new Map() // file → { alias }
  const notes = new Set()
  const buffers = new Map() // file → its bytes, of the fonts measured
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
        const same = data && [...pictures.values()].find(p => p?.data === data)
        pictures.set(file, same || (data ? { cls: "wp" + pictures.size, data } : null))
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
      // a role's widths and its room under the baseline, as parts of the font size
      const first = role => {
        const file = roles[role].files[0]
        if (file && !buffers.has(file)) buffers.set(file, fs.readFileSync(file))
        return buffers.get(file) || Buffer.alloc(0)
      }
      const width = (role, str) => [...String(str)].reduce((sum, ch) => sum + advance(first(role), ch, 0.55), 0)
      const descent = role => {
        const tables = parse(first(role))?.tables
        return tables ? -tables.get("hhea").readInt16BE(6) / tables.get("head").readUInt16BE(18) : 0.25
      }
      return { stack, width, descent }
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
      for (const e of ["emblem", "emblem-light"]) out.push(`.${e}{background:url(data:image/svg+xml;base64,${fs.readFileSync(path.join(root, "branding", e + ".svg")).toString("base64")}) center/contain no-repeat}`)
      for (const p of new Set(pictures.values())) if (p) out.push(`.${p.cls}{background:url(${p.data}) center/cover}`)
      return out.join("\n")
    },
  }
}

// ── the file ────────────────────────────────────────────────────────────

// the page's head: no network and no script, whatever is in the body
export const html = (title, body, assets, css) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">
<title>${escape(title)}</title><style>
${assets.css(body + " …")}
${css}
</style></head><body>${body}</body></html>
`

// write it (`out` empty: a folder of its own in /tmp), say where, open it
export function deliver(text, out, open, name, fail) {
  if (!out) out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "nagi-preview-")), "preview.html")
  try {
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.writeFileSync(out, text)
  } catch (e) {
    fail("preview: can't write " + out + ": " + e.message)
  }
  print(out)
  if (open) spawn("xdg-open", [out], { detached: true, stdio: "ignore" }).on("error", () => console.error("nagi: " + name + ": preview: can't open it (no xdg-open)")).unref()
}
