// `nagi theme preview <theme | folder | file.json>… [--out <file.html>] [--open]`: one HTML file,
// with no network, that draws each theme's desktop side by side to choose by. An approximation:
// the values are the resolved theme's, the drawing is its own (nagi-preview-lib.mjs). Nothing is
// installed or written but the file. Text that comes from a theme (its name, a font, a path) is
// data: always escaped.
//   called by nagi-theme.mjs
// Env (tests): NAGI_PATH (the repo), NAGI_CONFIG_DIR.
import path from "node:path"
import { fail } from "./nagi-theme-lib.mjs"
import { rules } from "./nagi-theme-user.mjs"
import { MOST, SCREEN, LAYOUTS, escape, resolve, color, alpha, el, brush, assetsFor, html, deliver } from "./nagi-preview-lib.mjs"

export { LAYOUTS, escape }

const USAGE = "usage: nagi theme preview <theme|folder|file.json>… [--out <file.html>] [--open]"

// ── one theme's pieces ──────────────────────────────────────────────────

function painter(theme, assets) {
  const { tokens, c, hex, n, layout, weights, text, value, symbol, icon, battery, border, surface, row, column, spacer, stamp, divider, bar1,
    meter, toggle, picture, wallpaper, topbar, panelWidth, padX, inner, panel, sectionLabel, headline, item } = brush(theme, assets)

  // ── applet panels ──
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

  // ── windows: Hyprland's frame round an illustration of a file manager and of a terminal ──
  function files() {
    const file = (name, chosen) => row(icon("file", n("size", "icon"), chosen ? c.activeFg : c.fgSubtle) + text(name, { tone: chosen ? c.activeFg : c.fg }), n("space", "md"), { padding: `${n("space", "sm")}px ${n("space", "md")}px`, background: chosen ? c.active : "transparent" })
    return row(icon("arrow-left", n("size", "icon"), c.fgSubtle) + text("Pictures", { weight: weights("textMediumWeight") }) + spacer + icon("magnify", n("size", "icon"), c.fgSubtle), n("space", "md"), { padding: n("space", "md"), background: c.surface })
      + column(file("shore.jpg", false) + file("tide-table.pdf", true) + file("notes.md", false) + file("waves.png", false), 0, { padding: n("space", "sm"), background: c.bg, height: "100%" })
  }
  const terminal = () => el({ padding: n("space", "md"), background: c.bg, height: "100%" },
    column(["~ $ nagi theme list", "nagi-shizuka *", "nagi-akane", "~ $"].map(l => text(l, { font: "monoSmall", size: n("size", "monoSmall"), tone: c.fgMuted })).join(""), n("space", "xs")))
  function windows() {
    const gapOut = n("window", "gapsOut"), gapIn = n("window", "gapsIn"), line = n("window", "border"), blur = n("window", "blur")
    const top = n("size", "bar") + gapOut, width = 540
    const frame = (y, height, focused, body) => el({ position: "absolute", left: gapOut, top: y, width, height, "box-sizing": "border-box", overflow: "hidden",
      border: `${line}px solid ${focused ? c.active : c.border}`, "border-radius": n("window", "radius"), opacity: n("window", focused ? "opacity" : "inactiveOpacity"),
      "backdrop-filter": blur ? `blur(${blur * 2}px)` : "", background: c.bgAlt }, body)
    const height = SCREEN.height - top - gapOut, first = Math.round((height - 2 * gapIn) * 0.62)
    return frame(top, first, true, files()) + frame(top + first + 2 * gapIn, height - first - 2 * gapIn, false, terminal())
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
    const tiles = [["lock", "Lock"], ["moon", "Suspend"], ["refresh", "Restart"], ["power", "Shut down"], ["logout", "Log out"]]
    const tile = ([glyph, label], i) => {
      const chosen = i === 3, tone = chosen ? (lined ? c.fgStrong : c.fg) : c.fgMuted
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
    const status = row((akane ? battery(0.82, c.fg) + text("82%", { font: "display", tone: c.fgMuted }) : text("82%", { font: "display", tone: c.fgMuted }) + el({ width: n("space", "md") }) + battery(0.82, c.fg)) + el({ width: n("space", "lg") }) + icon("wifi", n("size", "icon"), c.fgMuted) + el({ width: n("space", "lg") }) + text("us", { font: "display", tone: c.fgMuted }), n("space", "xs"),
      { position: "absolute", ...(akane ? { left: x, bottom: n("lock", "statusBottom") } : { right: n("lock", "cornerMargin"), bottom: n("lock", "cornerMargin") - 8 }) })
    return el({ position: "relative", width: SCREEN.width, height: SCREEN.height, overflow: "hidden", background: c.bg }, behind + group + brand + status)
  }

  // ── More screens (54b) ──
  const rounded = { "border-radius": n("radius", "chip") }
  const glow = on => on && n("alttab", "glow") ? `0 0 ${n("alttab", "glow")}px ${alpha(hex.active, n("alttab", "glowOpacity") / 2)},inset 0 0 ${n("alttab", "glow")}px ${alpha(hex.active, n("alttab", "glowOpacity") / 4)}` : ""
  const outline = (width, tone, more = "", inset = 0) => el({ position: "absolute", inset: `${inset}px`, "box-sizing": "border-box", border: `${width}px solid ${tone}`, "box-shadow": more })
  // a key and, under it, what it does (KeyHint)
  const keyBox = (k, tone, size, look) => el({ height: n("alttab", "keyHeight"), "box-sizing": "border-box", padding: `0 ${n("alttab", "keyPaddingX")}px`, display: "flex", "align-items": "center", ...look }, text(k, { size, tone }))
  const keyHint = (k, label, tone, edge) => column(keyBox(k, tone, n("size", "textSmall"), { border: `${n("alttab", "keyBorder")}px solid ${edge}` }) + text(label, { size: n("size", "textSmall"), tone }), n("space", "xs"), { "align-items": "flex-start" })
  const loose = (label, tone) => el({ height: n("alttab", "keyHeight"), display: "flex", "align-items": "center" }, text(label, { size: n("size", "textSmall"), tone }))
  const centred = (style, inner) => el({ position: "absolute", left: 0, width: SCREEN.width, display: "flex", "justify-content": "center", ...style }, inner)

  // the desktop's windows again, small: a window drawn at its own size and scaled to fit or fill
  const WINDOWS = { files: { width: 540, height: 390, name: "Files", title: "Pictures", glyph: "folder", tone: c.tintGreen, body: files },
    terminal: { width: 540, height: 230, name: "Terminal", title: "~", glyph: "terminal", tone: c.tintCyan, body: terminal } }
  function thumbnail(win, x, y, width, height, size = win) {
    return el({ position: "absolute", left: x, top: y, width, height, overflow: "hidden", background: c.bg },
      el({ width: size.width, height: size.height, overflow: "hidden", "transform-origin": "0 0", transform: `scale(${(width / size.width).toFixed(4)},${(height / size.height).toFixed(4)})` }, win.body()))
  }
  const appIcon = (win, size) => el({ width: size, height: size, flex: "none", background: win.tone, "border-radius": size / 4, display: "flex", "align-items": "center", "justify-content": "center" }, icon(win.glyph, size / 2, c.bg, 1.8))
  const tag = (inner, place = {}) => el({ background: c.bgAlt, padding: `0 ${n("alttab", "kanjiPadding")}px`, ...place }, inner)

  function altTab() {
    const akane = layout.switcher === "akane", items = [WINDOWS.terminal, WINDOWS.files, { ...WINDOWS.files, minimized: true }]
    const pad = n("alttab", "padding"), gap = n("alttab", "cellGap"), inset = n("alttab", "cellInset")
    const room = SCREEN.width - 2 * (n("alttab", "screenMargin") + pad)
    const width = Math.max(1, Math.min(n("alttab", "cellWidth"), (room - (items.length - 1) * gap) / items.length))
    const height = n("alttab", "cellWidth") ? width * n("alttab", "cellHeight") / n("alttab", "cellWidth") : 0
    const cell = (win, i) => {
      const selected = i === 1, w = Math.max(1, width - 2 * inset), h = Math.max(1, height - 2 * inset)
      const k = Math.min(w / win.width, h / win.height)
      const at = n("alttab", "kanjiInset")
      return el({ width, flex: "none" },
        el({ position: "relative", width, height },
          el({ position: "absolute", inset: `${inset}px`, opacity: win.minimized ? n("alttab", "minimizedOpacity") : 1 }, thumbnail(win, (w - win.width * k) / 2, (h - win.height * k) / 2, win.width * k, win.height * k))
          + (selected ? outline(n("alttab", "border"), c.active, glow(true)) : n("alttab", "frame") ? outline(n("alttab", "frame"), c.line, "", inset - n("alttab", "frame")) : "")
          + tag(text(i === 2 ? "二" : "一", { font: "display", tone: c.fgSubtle }), { position: "absolute", top: at, ...(akane ? { left: at } : { right: at }) })
          + (win.minimized ? centred({ width: "100%", bottom: at }, tag(text("minimized", { size: n("size", "textSmall"), tone: c.off }))) : ""))
        + row(appIcon(win, n("alttab", "iconSize")) + text(win.name, { size: n("alttab", "labelSize"), tone: akane ? (selected ? c.fgStrong : c.item) : selected ? c.fg : c.fgSubtle })
          + (akane && selected ? stamp() : "") + text(win.title, { size: n("alttab", "labelSize"), tone: c.off }), n("alttab", "labelSpacing"), { height: n("alttab", "labelHeight"), "margin-top": n("alttab", "labelGap"), overflow: "hidden" }))
    }
    const cardHeight = height + n("alttab", "labelGap") + n("alttab", "labelHeight") + 2 * pad, top = (SCREEN.height - cardHeight) / 2
    return wallpaper(windows() + topbar() + dock() + el({ position: "absolute", inset: 0, background: c.scrim, opacity: n("alttab", "scrimOpacity") })
      + centred({ top }, el({ display: "flex", gap, height: cardHeight, "box-sizing": "border-box", padding: pad, background: c.bgAlt, "border-radius": n("radius", "panel"), "box-shadow": akane ? border() : "" }, items.map(cell).join("")))
      + centred({ top: top + cardHeight + n("alttab", "hintsGap"), gap: n("alttab", "hintGap") },
        [["alt tab", "next"], ["shift", "back"], ["q", "close"]].map(([k, t]) => keyHint(k, t, c.scrimHint, c.scrimBorder)).join("") + loose("release alt to switch", c.scrimHint)))
  }

  function overview() {
    // where Hyprland would put two windows side by side, over the dock
    const out = n("window", "gapsOut"), between = n("window", "gapsIn"), up = n("size", "bar") + out
    const tall = SCREEN.height - up - out - dockHeight - 2 * n("dock", "marginBottom"), half = (SCREEN.width - 2 * out - 2 * between) / 2
    const placed = [{ win: WINDOWS.files, x: out, y: up, width: half, height: tall }, { win: WINDOWS.terminal, x: out + half + 2 * between, y: up, width: half, height: tall }]
    const wide = [{ win: WINDOWS.terminal, x: out, y: up, width: SCREEN.width - 2 * out, height: tall }]
    const drawn = (list, k, x = 0, y = 0) => list.map(p => thumbnail(p.win, x + p.x * k, y + p.y * k, p.width * k, p.height * k, p)).join("")
    const strip = n("overview", "stripInset"), cw = n("overview", "stripCellWidth"), ch = n("overview", "stripCellHeight"), innerW = Math.max(1, cw - 2 * strip), innerH = Math.max(1, ch - 2 * strip)
    const small = Math.min(innerW / SCREEN.width, innerH / SCREEN.height)
    const kanjiHeight = n("size", "text") * 1.3
    const workspace = ([name, list], i) => column(
      el({ position: "relative", width: cw, height: ch }, el({ position: "absolute", inset: `${strip}px`, overflow: "hidden" }, drawn(list, small, (innerW - SCREEN.width * small) / 2, (innerH - SCREEN.height * small) / 2)) + outline(n("overview", "stripBorder"), i ? c.border : c.active, glow(!i)))
      + el({ background: i ? "transparent" : c.active, padding: `0 ${n("overview", "stampPaddingX")}px`, height: kanjiHeight }, text(name, { font: "display", tone: i ? c.fgSubtle : c.activeFg })), n("overview", "stripLabelGap"), { "align-items": "center" })
    const hintsHeight = n("alttab", "keyHeight") + n("space", "xs") + n("size", "textSmall") * 1.3
    const hintsTop = SCREEN.height - n("overview", "marginBottom") - hintsHeight
    const areaTop = n("overview", "marginTop") + ch + n("overview", "stripLabelGap") + kanjiHeight + n("overview", "sectionGap")
    const areaHeight = Math.max(1, hintsTop - n("overview", "hintsGap") - areaTop), areaWidth = Math.max(1, SCREEN.width - 2 * n("overview", "marginX"))
    const k = Math.min(1, areaWidth / SCREEN.width, areaHeight / SCREEN.height)
    const cell = (p, i) => el({ position: "absolute", left: p.x * k, top: p.y * k, width: p.width * k, height: p.height * k },
      thumbnail(p.win, 0, 0, p.width * k, p.height * k, p)
      + (i ? n("alttab", "frame") ? outline(n("alttab", "frame"), c.line) : "" : outline(n("alttab", "border"), c.active, glow(true)))
      + row(appIcon(p.win, n("alttab", "iconSize")) + text(p.win.name, { size: n("alttab", "labelSize"), tone: i ? c.fg : c.fgStrong }) + text(p.win.title, { size: n("alttab", "labelSize"), tone: c.off }), n("alttab", "labelSpacing") / 2,
        { position: "absolute", left: n("overview", "labelInset"), bottom: n("overview", "labelInset"), height: n("alttab", "labelHeight"), padding: n("alttab", "kanjiPadding"), background: c.bgAlt }))
    return wallpaper(windows() + topbar() + dock() + el({ position: "absolute", inset: 0, background: c.backdrop, opacity: n("overview", "scrimOpacity") })
      + centred({ top: n("overview", "marginTop"), gap: n("overview", "stripGap") }, [["一", placed], ["二", wide], ["三", []]].map(workspace).join(""))
      + el({ position: "absolute", left: (SCREEN.width - SCREEN.width * k) / 2, top: areaTop + (areaHeight - SCREEN.height * k) / 2, width: SCREEN.width * k, height: SCREEN.height * k, background: c.bg }, placed.map(cell).join(""))
      + centred({ top: hintsTop, gap: n("overview", "hintGap") }, loose("drag to swap or move", c.fgSubtle) + loose("drag an edge to resize", c.fgSubtle)
        + [["super shift arrows", "swap"], ["super − =", "resize"], ["1–9", "jump"], ["shift 1–9", "move"], ["q", "close window"], ["esc", "close"]].map(([key, t]) => keyHint(key, t, c.fgSubtle, c.border)).join("")))
  }

  function capture() {
    const akane = layout.capture === "akane", sel = { x: 210, y: 150, w: 520, h: 300 }
    const shade = (left, top, width, height) => el({ position: "absolute", left, top, width, height, background: c.scrim, opacity: n("capture", "dimOpacity") })
    const handle = n("capture", "handleSize"), size = `${sel.w} × ${sel.h}`, mark = n("capture", "markSize")
    const chip = (glyph, name, { selected, off, check, marked, numeric } = {}) => {
      const tone = off ? c.offMuted : selected ? (akane ? c.fgStrong : c.fg) : c.fgMuted
      return row(icon(glyph, n("size", "icon"), tone) + text(akane && !numeric ? name[0].toUpperCase() + name.slice(1) : name, { font: numeric ? "display" : "text", size: n("capture", "labelSize"), tone })
        + (check ? el({ width: mark, height: mark, "box-sizing": "border-box", ...(marked ? { background: c.active } : { border: `${n("capture", "markBorder")}px solid ${off ? c.offMuted : c.off}` }) }) : "")
        + (akane && selected ? stamp() : ""), n("capture", "chipGap"), { height: n("capture", "chipHeight"), padding: `0 ${n("capture", "chipPaddingX")}px`, background: selected && !akane ? c.surfaceAlt : "transparent", ...rounded })
    }
    const line = el({ width: n("size", "dividerWidth"), height: n("capture", "dividerHeight"), flex: "none", background: akane ? c.line : c.border })
    const bar = row(chip("region", "Region", { selected: true }) + chip("window", "Window") + chip("monitor", "Screen") + line + chip("camera", "Capture", { selected: true }) + chip("record", "Record") + line
      + chip("volume", "audio", { off: true, check: true }) + chip("mic", "mic", { off: true, check: true }) + chip("webcam", "camera", { off: true, check: true }) + line
      + chip("image", "freeze", { check: true, marked: true }) + line + chip("timer", "0 s", { numeric: true }), n("capture", "barGap"),
      { padding: `${n("capture", "barPadding")}px ${n("capture", "barPadding") + n("capture", "barInsetX")}px`, background: c.bgAlt, "border-radius": n("radius", "panel"), "box-shadow": border() })
    const hint = (k, t) => { const up = v => akane ? v[0].toUpperCase() + v.slice(1) : v
      return row(keyBox(up(k), akane ? c.item : c.fgSubtle, n("capture", "keySize"), akane ? { background: c.surface } : { background: c.bgAlt, border: `${n("alttab", "keyBorder")}px solid ${c.border}` }) + text(up(t), { size: n("capture", "hintSize"), tone: c.scrimText }), n("space", "sm")) }
    return wallpaper(windows() + topbar()
      + shade(0, 0, SCREEN.width, sel.y) + shade(0, sel.y + sel.h, SCREEN.width, SCREEN.height - sel.y - sel.h) + shade(0, sel.y, sel.x, sel.h) + shade(sel.x + sel.w, sel.y, SCREEN.width - sel.x - sel.w, sel.h)
      + el({ position: "absolute", left: sel.x, top: sel.y, width: sel.w, height: sel.h }, outline(n("capture", "border"), c.selection)
        + [[0, 0], [0, sel.w], [sel.h, 0], [sel.h, sel.w]].map(([top, left]) => el({ position: "absolute", left: left - handle / 2, top: top - handle / 2, width: handle, height: handle, background: c.selection })).join("")
        + el({ position: "absolute", left: 0, bottom: `calc(100% + ${n("capture", "sizeGap")}px)` }, akane ? value(size, n("capture", "sizeSize"), c.scrimValueTop, c.scrimValueBottom)
          : el({ height: n("capture", "sizeHeight"), padding: `0 ${n("capture", "sizePaddingX")}px`, display: "flex", "align-items": "center", background: c.bgAlt, ...rounded }, text(size, { font: "display", size: n("capture", "sizeSize") }))))
      + centred({ bottom: n("capture", "barMargin") }, column(bar + row(hint("↵", "capture") + hint("space", "switch mode") + hint("esc", "cancel"), n("capture", "hintGap")), n("capture", "hintsGap"), { "align-items": "center" })))
  }

  const button = (name, { kind = "", height = n("button", "height"), padding = n("button", "paddingX"), size = n("size", "textSmall") } = {}) =>
    el({ height, "box-sizing": "border-box", padding: `0 ${padding}px`, display: "flex", "align-items": "center", border: `${n("button", "border")}px solid ${kind === "danger" ? c.danger : kind === "primary" ? c.fg : c.off}`, background: kind === "primary" ? c.fg : "transparent", ...rounded },
      text(name, { size, tone: kind === "danger" ? c.dangerText : kind === "primary" ? c.bg : c.fg }))

  function recording() {
    const width = n("recording", "panelWidth"), stacked = layout.headline === "stacked", time = "01:27"
    const chip = row(el({ width: n("recording", "markSize"), height: n("recording", "markSize"), background: c.danger, ...rounded }) + text(time, { font: "display" }), n("recording", "chipGap"), { height: n("size", "chip"), padding: `0 ${n("recording", "chipPaddingX")}px`, background: c.surfaceAlt, ...rounded })
    const size = text("19 MB", { size: n("size", "textSmall"), tone: c.fgSubtle })
    return wallpaper(windows() + topbar("", chip) + dock() + panel(SCREEN.width - n("notification", "gap") - width, "Recording", "録",
      row(stacked ? value(time, n("recording", "timeSize")) + spacer + size : text(time, { font: "display", size: n("recording", "timeSize"), style: { "line-height": 1.45 } }) + size, stacked ? 0 : n("recording", "timeGap"), { "align-items": "baseline" })
      + text("region 812 × 466 · with system audio", { size: n("size", "textSmall"), tone: c.fgMuted }) + (stacked ? el({ height: n("space", "xs") }) : "")
      + row(button("Stop and save", { kind: "danger" }) + button("Pause") + button("Discard"), n("space", "sm")), "", undefined, width))
  }

  function network() {
    const big = layout.connection === "headline", size = n("size", "icon"), slot = (name, tone = c.fgSubtle, s = size) => el({ width: n("applet", "columnWidth"), display: "flex", "justify-content": "flex-end" }, name ? icon(name, s, tone) : "")
    const entry = (name, { chosen, known, locked = true, signal = "wifi", away } = {}) => row(text(name, { size: n("applet", "itemSize"), tone: away ? c.off : chosen && layout.focus === "square" ? c.fgStrong : c.item }) + (chosen ? el({ width: n("applet", "markGap") }) + stamp() : "") + spacer
      + (known ? slot("close", c.fgSubtle, n("applet", "closeSize")) : "") + slot(locked ? "lock" : "") + slot(signal, away ? c.border : chosen ? c.fg : c.fgSubtle))
    const line = el({ height: n("applet", "sectionGap") }) + divider(padX) + el({ height: n("applet", "sectionGap") })
    const home = "Nagi Home"
    const head = big ? el({ height: n("applet", "connectionHeight"), display: "flex", "align-items": "center" }, value(home, n("applet", "connectionSize")))
      + row(text("Strong,", { size: n("applet", "secondarySize"), tone: c.fgStrong }) + text("connected", { size: n("applet", "secondarySize"), tone: c.fgMuted }), n("space", "xs"), { "margin-top": n("applet", "itemGap") / 6 })
      + row(button("Disconnect") + button("Forget"), n("applet", "connectionButtonGap"), { "margin-top": n("applet", "itemGap") }) + line : ""
    const list = (name, rows) => column(sectionLabel(name) + rows, n("applet", "itemGap"))
    return wallpaper(topbar("network") + dock() + panel(SCREEN.width - n("notification", "gap") - panelWidth, "Wi-Fi", "網", head
      + list("known", (big ? "" : entry(home, { chosen: true, known: true })) + entry("Nagi Hotspot", { known: true, away: true })) + line
      + list("available", entry("Nagi Cafe", { locked: false, signal: "wifi-2" }) + entry("Nagi Office", { signal: "wifi-2" }) + entry("Nagi Lab", { signal: "wifi-1" })), "Network settings", true))
  }

  function password() {
    const akane = layout.dialog === "akane", width = n("dialog", "width"), padX1 = akane ? n("dialog", "paddingX") : n("panel", "padding"), padY = akane ? n("dialog", "paddingY") : n("panel", "padding")
    const ring = n("button", "focusGap") + n("button", "border"), size = { height: n("dialog", "buttonHeight"), padding: n("dialog", "buttonPaddingX"), size: n("dialog", "buttonSize") }
    const person = (name, chosen) => row(icon("user", n("size", "icon"), chosen ? c.fg : c.fgSubtle) + text(name, { tone: chosen ? c.fg : c.fgSubtle })
      + (chosen ? el({ width: n("polkit", "stampSize"), height: n("polkit", "stampSize"), background: c.active, "margin-left": n("polkit", "stampGap") - n("space", "xs") }) : ""), n("space", "xs"), { height: n("button", "height") })
    const dots = Array.from({ length: 8 }, () => el({ width: n("lock", "dotSize"), height: n("lock", "dotSize"), flex: "none", background: c.fg, "border-radius": layout.lock === "akane" ? n("radius", "chip") : "50%" })).join("")
    const field = row(row(dots, n("lock", "dotGap")) + el({ width: n("lock", "cursorWidth"), height: n("lock", "cursorHeight"), background: c.fg }), n("lock", "cursorGap"),
      { height: n("lock", "fieldHeight"), "box-sizing": "border-box", padding: `0 ${n("lock", "fieldPadding")}px`, border: `${n("lock", "fieldBorder")}px solid ${c.fg}`, background: alpha(hex.bgAlt, n("lock", "fieldFill")), "border-radius": n("radius", "panel") })
    const card = el({ width, "box-sizing": "border-box", padding: `${padY}px ${padX1}px`, background: c.bgAlt, "border-radius": n("radius", "panel"), "box-shadow": border() }, column(
      row(text("Authentication required", { size: akane ? n("dialog", "titleSize") : n("size", "text"), weight: weights("textMediumWeight") }) + text("鍵", { font: "display", size: akane ? n("dialog", "kanjiSize") : n("panel", "kanjiSize"), tone: c.fgSubtle }), n("space", "xs") / 2, { "align-items": "flex-start" })
      + column(text("Authentication is needed to change the system's settings", { size: n("dialog", "bodySize"), tone: c.fgMuted, style: { "white-space": "normal" } })
        + row(person("Nagi Demo", true) + person("Demo Admin", false), n("polkit", "identityGap")) + field + el({ height: n("lock", "keySize") })
        + row(text("Details ›", { size: n("size", "textSmall"), tone: c.off }) + spacer + button("Cancel", size) + button("Authenticate", { ...size, kind: "primary" }), n("dialog", "buttonGap") + 2 * ring, { padding: `${n("dialog", "buttonsTop") + ring}px ${ring}px ${ring}px 0` }),
        akane ? n("dialog", "bodyGap") : n("space", "md")), akane ? n("dialog", "zoneGap") : n("space", "md")))
    return wallpaper(windows() + topbar() + dock() + el({ position: "absolute", inset: 0, background: c.scrim, opacity: n("dialog", "scrimOpacity") })
      + centred({ top: 0, height: SCREEN.height, "align-items": "center" }, card))
  }

  function greeter() {
    const akane = layout.greeter === "akane", g = k => n("greeter", k), margin = n("lock", "cornerMargin"), left = n("lock", "marginX")
    const cls = akane && tokens.greeter.wallpaper ? picture(tokens.greeter.wallpaper, "greeter") : ""
    const place = akane ? { left: 0, width: SCREEN.width, display: "flex", "justify-content": "center" } : { left }
    const middle = (y, height, inner) => el({ position: "absolute", ...place, top: y - height / 2, height }, row(inner, 0, { height: "100%" }))
    const fieldHeight = akane ? g("fieldHeight") : n("lock", "fieldHeight"), centre = SCREEN.height / 2, small = n("size", "textSmall")
    const field = row(el({ width: n("lock", "cursorWidth"), height: akane ? g("cursorHeight") : n("lock", "cursorHeight"), background: akane ? c.fgStrong : c.fg }) + text("Password", { size: akane ? g("hintSize") : n("size", "text"), tone: c.fgSubtle }), akane ? n("lock", "cursorGap") : n("space", "xs"),
      { width: akane ? g("fieldWidth") : n("lock", "fieldWidth"), height: fieldHeight, "box-sizing": "border-box", padding: `0 ${akane ? g("fieldPadding") : n("lock", "fieldPadding")}px`, border: `${n("lock", "fieldBorder")}px solid ${akane ? c.fieldLine : c.fgMuted}`,
        background: akane ? alpha(hex.bgAlt, n("lock", "fieldFill")) : "transparent", "border-radius": n("radius", "panel") })
    const user = (name, chosen) => akane
      ? (chosen ? row(value(name, g("userSize")) + stamp(), g("stampGap")) : text(name, { font: "display", size: g("otherSize"), tone: c.item }))
      : row(icon("user", n("size", "icon"), chosen ? c.fg : c.fgSubtle) + el({ width: g("userIconGap") }) + text(name, { size: g("userSize"), tone: chosen ? c.fg : c.fgSubtle }) + (chosen ? el({ width: g("stampSize"), height: g("stampSize"), background: c.active, "margin-left": g("stampGap") }) : ""))
    const chevron = icon("chevron-right", n("size", "icon"), akane ? c.item : c.fgSubtle)
    const session = row(text(akane ? "Session" : "session", { size: akane ? g("sessionSize") : n("size", "text"), tone: akane ? c.item : c.fgSubtle }) + text("Hyprland", { size: akane ? g("sessionSize") : n("size", "text"), tone: akane ? c.fgStrong : c.fg })
      + (akane ? icon("chevron-down", n("size", "icon"), c.item) : chevron), akane ? g("sessionGap") : g("itemGap"))
    const mark = text("凪", { font: "display", size: g("markSize") }), date = "Wed 16 Dec", band = g("timeSize") * 1.5
    // both headers stand on one baseline
    const header = akane
      ? el({ position: "absolute", left: 0, width: SCREEN.width, top: g("headerBaseline") - band, height: band, display: "flex", "align-items": "flex-end", "justify-content": "center" }, row(value("19:37", g("timeSize")) + text(date, { font: "display", size: g("dateSize"), tone: c.fgStrong }), g("itemGap"), { "align-items": "baseline", "margin-bottom": -g("timeSize") * 0.3 }))
        + el({ position: "absolute", left: margin, top: g("headerBaseline") - g("timeSize") * 0.35 - g("markSize") * 0.65 }, mark)
      : row(mark + text("19:37", { font: "display", size: g("timeSize"), tone: c.fgMuted }) + text(date, { size: small, tone: c.fgSubtle }), g("itemGap"), { position: "absolute", left: margin, top: g("headerBaseline") - g("markSize") * 1.03, "align-items": "baseline" })
    const act = name => el({ height: g("buttonHeight"), "box-sizing": "border-box", padding: `0 ${g("buttonPaddingX")}px`, display: "flex", "align-items": "center", border: `${n("button", "border")}px solid ${c.border}`, ...rounded }, text(name, { size: g("buttonSize") }))
    const emblem = el({ position: "absolute", left: SCREEN.width - g("emblemInset") - g("emblemWidth") / 2, top: (SCREEN.height - g("emblemWidth")) / 2, width: g("emblemWidth"), height: g("emblemWidth"), opacity: g("emblemOpacity"), filter: `blur(${(g("emblemBlur") / 4).toFixed(1)}px)` }, "", tokens.scheme === "light" ? "emblem-light" : "emblem")
    const keys = akane ? g("keyboardSize") : small
    return el({ position: "relative", width: SCREEN.width, height: SCREEN.height, overflow: "hidden", background: c.bg },
      (cls ? el({ position: "absolute", inset: 0 }, "", cls) : "") + (akane ? "" : emblem) + header
      + middle(centre - g("userOffset"), g("userHeight"), row(user("nagi", true) + user("guest", false), g("userGap")))
      + middle(centre, fieldHeight, field) + middle(Math.max(centre + g("sessionOffset"), centre + (fieldHeight + g("userHeight")) / 2 + n("space", "sm") + n("space", "md")), g("userHeight"), session)
      + row(text(akane ? "Keyboard" : "keyboard", { size: keys, tone: c.fgSubtle }) + text(akane ? "US" : "us", { font: akane ? "display" : "text", size: keys, tone: akane ? c.fgStrong : c.fgMuted }), akane ? n("space", "sm") : n("space", "xs"), { position: "absolute", left: margin, bottom: g("keyboardBottom") - keys * 0.65 })
      + row(["Suspend", "Restart", "Shut down"].map(act).join(""), g("buttonGap"), { position: "absolute", right: margin, bottom: g("actionsBottom") }))
  }

  const notificationX = SCREEN.width - n("notification", "gap") - n("notification", "width")
  const audioX = SCREEN.width - n("notification", "gap") - panelWidth
  return {
    desktop: () => wallpaper(windows() + topbar("audio") + audio(audioX) + power(audioX - panelWidth - n("space", "md")) + toast(notificationX, 400) + osd() + dock()),
    launcher: () => wallpaper(topbar() + dock() + launcher()),
    dialogs, settings, lock, altTab, overview, capture, recording, network, password, greeter, layout,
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
  "Not drawn: the other applet panels and pages of Settings, menus, countdowns, errors and other states, animations.",
  "Login screen: a theme of yours is drawn as if it were one of Nagi's. The real one never reads your home folder and shows the base.",
  "Glows, blur and Departure Mono's pixel edges are approximations.",
  "The wallpaper is the theme's: one you chose yourself stays on your desktop. Your user.lua wins over the theme's window values.",
]

// figure → the rows of "Every screen a theme changes" (kit/themes.md) it draws
export const SCREENS = {
  "Desktop": ["Top bar", "Applet panels", "Notifications", "OSD", "Dock", "Wallpaper", "Windows"],
  "Launcher": ["Launcher"],
  "Power menu and confirmation": ["Power menu", "Confirmations"],
  "Settings": ["Settings"],
  "Lock screen": ["Lock screen"],
  "Alt+Tab": ["Alt+Tab"],
  "Super+Tab": ["Super+Tab"],
  "Screen capture": ["Screen capture"],
  "Recording": ["Recording"],
  "Wi-Fi panel": ["Applet panels"],
  "Password request": ["Password request"],
  "Login screen": ["Login screen (greeter)"],
}

const stage = (title, body, note = "") => `<figure data-draws="${escape(SCREENS[title].join(", "))}"><svg viewBox="0 0 ${SCREEN.width} ${SCREEN.height}" role="img" aria-label="${title}"><foreignObject width="${SCREEN.width}" height="${SCREEN.height}"><div xmlns="http://www.w3.org/1999/xhtml" class="screen">${body}</div></foreignObject></svg><figcaption>${title}${note ? ". " + escape(note) : ""}</figcaption></figure>`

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
      + `<details open><summary>More screens</summary><div class="small">${stage("Alt+Tab", p.altTab())}${stage("Super+Tab", p.overview())}${stage("Screen capture", p.capture())}${stage("Recording", p.recording())}${stage("Wi-Fi panel", p.network())}${stage("Password request", p.password())}${stage("Login screen", p.greeter(), theme.user ? "With a theme of yours, the real one shows its base, " + theme.base : "")}</div></details>`
      + palette(theme) + `<p class="meta">${escape(arrangement)}</p></section>`
  }).join("\n")
  const notes = [...assets.notes, ...(assets.missing.size ? ["Values the theme lacks, drawn as 0: " + [...assets.missing].join(", ")] : []), ...NOT_DRAWN]
  const body = `<h1>Nagi theme preview</h1><p class="meta">An approximation to choose by, not a screenshot.</p><main style="grid-template-columns:repeat(${themes.length},minmax(${themes.length > 1 ? 520 : 0}px,1fr))">${columns}</main><footer><ul>${notes.map(n => `<li>${escape(n)}</li>`).join("")}</ul></footer>`
  return html("Nagi theme preview", body, assets, `body{margin:0;padding:24px;background:#77777f;color:#111;font:14px/1.4 system-ui,sans-serif}
h1{margin:0;font-size:20px}h2{margin:16px 0 0;font-size:18px}h3{font-size:14px;margin:16px 0 8px}
main{display:grid;gap:24px;overflow-x:auto;${themes.length === 1 ? "max-width:1280px" : ""}}
section{background:#f2f2f4;padding:12px;min-width:0}
figure{margin:12px 0 0}svg{max-width:none}figure>svg{display:block;width:100%;height:auto}figcaption{font-size:12px;color:#444}
.screen{width:${SCREEN.width}px;height:${SCREEN.height}px;overflow:hidden;text-align:left;font-size:13px;line-height:1.3}
.small{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
summary{margin-top:16px;font-weight:600;cursor:pointer}
.meta{margin:4px 0;color:#444;font-size:12px}
.warnings{margin:8px 0;padding:8px 8px 8px 24px;background:#ffe9a8}
table{border-collapse:collapse;font-size:12px}td{padding:2px 10px 2px 0}.pair{display:inline-block;padding:2px 8px}
.swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;padding:0;margin:0;list-style:none;font-size:11px}
.swatches li{display:grid;grid-template-columns:28px 1fr;column-gap:6px}.swatches i{grid-row:span 2;width:28px;height:28px;box-shadow:0 0 0 1px #0003}
footer{margin-top:16px;background:#f2f2f4;padding:8px 12px;font-size:12px}`)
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
  deliver(page(themes), out, open, "theme", fail)
  for (const t of themes) for (const w of problemsOf(t)) console.error("nagi: theme: " + t.id + ": " + w)
}
