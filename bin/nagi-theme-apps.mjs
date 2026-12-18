// `nagi theme apps [--json] [--reset]` and `apps status [--json|--line]`: the toolkits (GTK
// 3 and 4, Qt) and Vicinae in Nagi's colors, and NOTHING else: an app keeps its own theme
// (docs/agents/theme.md). One source: themes/<name>/theme.json (what Theme reads). Each gets a generated file beside its config and ONE line (or value) in the user's own file that
// brings it in; <config>/theme.json `apps.edits` records exactly what was added or changed, so
// --reset puts the user's files back byte for byte. Files are written through links (a config
// kept in a dotfiles repo stays a link, and shows the line as a change there).
// Env (tests): the ones of nagi-theme-lib.mjs, and NAGI_THEME_FILE (the tokens).
import fs from "node:fs"
import path from "node:path"
import { root, xdgConfig, xdgData, fail, print, run, read, target, writeFile, readState, writeState, refuseRealInNested } from "./nagi-theme-lib.mjs"

export const HEADER = "gerado por nagi theme apps — não edite"
const GTK_THEME = "adw-gtk3-dark"

// ── the palette ─────────────────────────────────────────────────────────

const themeFile = () => process.env.NAGI_THEME_FILE || path.join(root, "themes/nagi-shizuka/theme.json")

function palette() {
  let t
  try { t = JSON.parse(fs.readFileSync(themeFile(), "utf8")) } catch (e) { fail("can't read the tokens: " + themeFile()) }
  const get = (group, key) => {
    const v = t[group] && t[group][key]
    if (!/^#[0-9a-fA-F]{6}$/.test(v || "")) fail("the theme has no " + group + "." + key)
    return v.toLowerCase()
  }
  const c = {}
  for (const k of ["bg", "bgAlt", "surface", "surfaceAlt", "border", "fg", "fgMuted", "fgSubtle", "off", "offMuted", "offDim",
    "active", "activeFg", "warning", "charging", "scrim"]) c[k] = get("color", k)
  for (const k of ["blue", "magenta", "cyan"]) c[k] = get("ansi", k)
  return c
}

// ── the generated files ─────────────────────────────────────────────────

// libadwaita's named colors (adw-gtk3 reads the same names). The accent is the stamp red,
// Nagi's only "active" color, so destructive and error are the same red.
function gtkColors(c) {
  const out = {}
  const pair = (name, bg, fg) => { out[name + "_bg_color"] = bg; out[name + "_fg_color"] = fg }
  for (const [name, color] of [["accent", c.active], ["destructive", c.active], ["error", c.active], ["warning", c.warning], ["success", c.charging]]) {
    out[name + "_color"] = color
    pair(name, color, c.activeFg)
  }
  pair("window", c.bgAlt, c.fg)
  pair("view", c.bg, c.fg)
  pair("headerbar", c.bgAlt, c.fg)
  pair("sidebar", c.bgAlt, c.fg)
  pair("secondary_sidebar", c.bgAlt, c.fg)
  pair("card", c.surface, c.fg)
  pair("dialog", c.surface, c.fg)
  pair("popover", c.surface, c.fg)
  pair("thumbnail", c.surface, c.fg)
  pair("overview", c.bg, c.fg)
  out.headerbar_border_color = c.border
  out.headerbar_backdrop_color = c.bgAlt
  out.sidebar_backdrop_color = c.bgAlt
  out.sidebar_border_color = c.border
  out.secondary_sidebar_backdrop_color = c.bgAlt
  out.secondary_sidebar_border_color = c.border
  return out
}

function gtkCss(c, version) {
  const colors = gtkColors(c)
  // GTK 3 (adw-gtk3) also has the old names
  if (version === 3) Object.assign(colors, {
    theme_bg_color: c.bgAlt, theme_fg_color: c.fg, theme_base_color: c.bg, theme_text_color: c.fg,
    theme_selected_bg_color: c.active, theme_selected_fg_color: c.activeFg, borders: c.border,
  })
  let css = "/* " + HEADER + " */\n" + Object.entries(colors).map(([k, v]) => "@define-color " + k + " " + v + ";").join("\n") + "\n"
  // libadwaita draws from CSS variables
  if (version === 4) css += "\n:root {\n" + Object.entries(gtkColors(c)).map(([k, v]) => "  --" + k.replace(/_/g, "-") + ": " + v + ";").join("\n") + "\n}\n"
  return css
}

// QPalette's roles in order: WindowText, Button, Light, Midlight, Dark, Mid, Text, BrightText,
// ButtonText, Base, Window, Shadow, Highlight, HighlightedText, Link, LinkVisited,
// AlternateBase, NoRole, ToolTipBase, ToolTipText, PlaceholderText
function qtScheme(c) {
  const roles = text => [text, c.surface, c.surfaceAlt, c.border, c.bg, c.bgAlt, text, c.fg, text, c.bg, c.bgAlt, c.scrim,
    c.active, c.activeFg, c.blue, c.magenta, c.bgAlt, c.fg, c.surface, c.fg, c.off]
  const line = (name, text) => name + "=" + roles(text).map(v => "#ff" + v.slice(1)).join(", ")
  return "; " + HEADER + "\n[ColorScheme]\n" + line("active_colors", c.fg) + "\n" + line("disabled_colors", c.offMuted) + "\n" + line("inactive_colors", c.fg) + "\n"
}

// Vicinae's theme file, version 1 (`vicinae theme template`); what is left out is derived
function vicinaeTheme(c) {
  const q = v => "\"" + v + "\""
  const table = (name, keys) => "\n[" + name + "]\n" + Object.entries(keys).map(([k, v]) => k + " = " + q(v)).join("\n") + "\n"
  return "# " + HEADER + "\n\n[meta]\nversion = 1\nname = \"Nagi\"\ndescription = \"Nagi's own colors\"\nvariant = \"dark\"\ninherits = \"vicinae-dark\"\n" +
    table("colors.core", { accent: c.active, accent_foreground: c.activeFg, background: c.bgAlt, foreground: c.fg, secondary_background: c.bg, border: c.border }) +
    table("colors.accents", { blue: c.blue, green: c.charging, magenta: c.magenta, orange: c.warning, red: c.active, yellow: c.warning, cyan: c.cyan, purple: c.magenta }) +
    table("colors.text", { muted: c.fgSubtle, placeholder: c.off }) +
    table("colors.input", { border: c.border, border_focus: c.active }) +
    table("colors.list.item.hover", { background: c.surface }) +
    table("colors.list.item.selection", { background: c.surfaceAlt, secondary_background: c.surface }) +
    table("colors.grid.item", { background: c.surface })
}

const vicinaeImport = () => "// " + HEADER + "\n{\n  \"theme\": {\n    \"light\": { \"name\": \"nagi\" },\n    \"dark\": { \"name\": \"nagi\" }\n  }\n}\n"

// ── the user's files ────────────────────────────────────────────────────
// Each step says how to see it is there, how to put it in and how to take it out. `edits`
// is the record: { id, file, insert, created } or { id, file, from, to } or { id, before }.

// takes `insert` out; the line break it brought is kept when the user wrote after it
function cut(text, insert, at) {
  const rest = text.slice(at + insert.length)
  return text.slice(0, at) + (insert.startsWith("\n") && rest && !rest.startsWith("\n") ? "\n" : "") + rest
}

// a line at the top (CSS: @import goes first, and the user's own rules still win) or the end
function lineStep(id, file, line, at) {
  const has = text => text.split("\n").some(l => l.trim() === line)
  return {
    id, file,
    present: () => has(read(file) || ""),
    add() {
      const before = read(file)
      const text = before || ""
      const insert = at === "top" ? line + "\n" : (text && !text.endsWith("\n") ? "\n" : "") + line + "\n"
      writeFile(file, at === "top" ? insert + text : text + insert)
      return { id, file, insert, created: before === null }
    },
    remove(edit) {
      const text = read(file)
      if (text === null) return
      let out = text
      if (edit && edit.insert && text.includes(edit.insert))
        out = cut(text, edit.insert, at === "top" ? text.indexOf(edit.insert) : text.lastIndexOf(edit.insert))
      else out = text.split("\n").filter(l => l.trim() !== line).join("\n")
      if (edit && edit.created && out.trim() === "") fs.rmSync(file, { force: true })
      else if (out !== text) writeFile(file, out)
    },
  }
}

// one key of an ini group, every other byte as it was
function iniStep(id, file, group, key, value) {
  const find = text => {
    let inGroup = false, header = null, at = 0
    for (const line of text.split("\n")) {
      const g = line.match(/^\[(.+)\]\s*$/)
      if (g) {
        inGroup = g[1] === group
        if (inGroup) header = { at, line }
      } else if (inGroup && line.startsWith(key + "=")) return { header, at, line }
      at += line.length + 1
    }
    return { header, at: -1, line: null }
  }
  const to = key + "=" + value
  return {
    id, file,
    present: () => find(read(file) || "").line === to,
    add() {
      const before = read(file)
      const text = before || ""
      const f = find(text)
      if (f.line !== null) {
        writeFile(file, text.slice(0, f.at) + to + text.slice(f.at + f.line.length))
        return { id, file, from: f.line, to }
      }
      let pos = text.length, insert = (text && !text.endsWith("\n") ? "\n" : "") + "[" + group + "]\n" + to + "\n"
      if (f.header) {
        pos = f.header.at + f.header.line.length
        const newline = text[pos] === "\n"
        if (newline) pos++
        insert = newline ? to + "\n" : "\n" + to
      }
      writeFile(file, text.slice(0, pos) + insert + text.slice(pos))
      return { id, file, insert, created: before === null }
    },
    remove(edit) {
      const text = read(file)
      // changed since by the user: theirs now
      if (text === null || !edit || find(text).line !== to) return
      let out = text
      if (edit.from !== undefined) { const f = find(text); out = text.slice(0, f.at) + edit.from + text.slice(f.at + f.line.length) }
      else if (text.includes(edit.insert)) out = cut(text, edit.insert, text.indexOf(edit.insert))
      if (edit.created && out.trim() === "") fs.rmSync(file, { force: true })
      else writeFile(file, out)
    },
  }
}

function gsettingsStep(id, key, value) {
  const get = () => { const r = run("gsettings", ["get", "org.gnome.desktop.interface", key]); return r.code === 0 ? r.out.replace(/^'|'$/g, "") : null }
  const set = v => run("gsettings", ["set", "org.gnome.desktop.interface", key, v])
  return {
    id, file: "",
    // no gsettings: nothing to do, not something missing
    present: () => { const v = get(); return v === null || v === value },
    add() { const before = get(); set(value); return { id, before } },
    remove(edit) { if (edit && edit.before && get() === value) set(edit.before) },
  }
}

// JSONC with the comments blanked (same length, so positions hold)
const blankComments = text => text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str || m.replace(/[^\n]/g, " "))

// the top level of a JSONC object: where its "{" is, and its keys → where each value starts
function topLevel(text) {
  const s = blankComments(text)
  const keys = {}
  let depth = 0, open = -1
  const re = /"((?:\\.|[^"\\])*)"(\s*:\s*)?|[{}[\]]/g
  for (let m; (m = re.exec(s));) {
    if (m[0] === "{" || m[0] === "[") { if (depth === 0 && open < 0 && m[0] === "{") open = m.index; depth++ }
    else if (m[0] === "}" || m[0] === "]") depth--
    else if (depth === 1 && m[2] !== undefined) keys[m[1]] = m.index + m[0].length
  }
  return { open, keys, blank: s }
}

// "nagi-theme.json" in Vicinae's `imports`
function importStep(id, file, name) {
  const quoted = "\"" + name + "\""
  const has = text => { const t = topLevel(text); return t.keys.imports !== undefined && blankComments(text).slice(t.keys.imports, text.indexOf("]", t.keys.imports) + 1).includes(quoted) }
  return {
    id, file,
    present: () => has(read(file) || ""),
    add() {
      const before = read(file)
      if (before === null) {
        const insert = "{\n  \"imports\": [" + quoted + "]\n}\n"
        writeFile(file, insert)
        return { id, file, insert, created: true }
      }
      const t = topLevel(before)
      if (t.open < 0) throw new Error("not a JSON object")
      let pos, insert
      if (t.keys.imports !== undefined) {
        pos = t.keys.imports + 1
        const empty = t.blank.slice(pos).trimStart().startsWith("]")
        insert = quoted + (empty ? "" : ", ")
      } else {
        pos = t.open + 1
        const empty = t.blank.slice(pos).trimStart().startsWith("}")
        insert = "\n  \"imports\": [" + quoted + "]" + (empty ? "\n" : ",")
      }
      writeFile(file, before.slice(0, pos) + insert + before.slice(pos))
      return { id, file, insert }
    },
    remove(edit) {
      const text = read(file)
      if (text === null) return
      if (edit && edit.created && text === edit.insert) return fs.rmSync(file, { force: true })
      if (edit && edit.insert && text.includes(edit.insert)) return writeFile(file, text.replace(edit.insert, ""))
      // Vicinae rewrote the file (its settings window): take our entry out of the array
      if (has(text)) writeFile(file, text.replace(new RegExp("\\s*" + quoted.replace(/\./g, "\\.") + "\\s*,?"), ""))
    },
  }
}

// ── the targets ─────────────────────────────────────────────────────────

const cfg = (...p) => path.join(xdgConfig, ...p)

function inPath(cmd) {
  return String(process.env.PATH || "").split(":").some(d => d && fs.existsSync(path.join(d, cmd)))
}

function targets(c) {
  const gtk = version => {
    const dir = "gtk-" + version + ".0"
    return {
      id: "gtk" + version, label: "GTK " + version,
      present: () => true,
      files: [[cfg(dir, "nagi.css"), gtkCss(c, version)]],
      steps: [
        lineStep("gtk" + version + ".import", cfg(dir, "gtk.css"), "@import url(\"nagi.css\"); /* nagi theme apps */", "top"),
        ...(version === 3 ? [
          iniStep("gtk3.theme", cfg(dir, "settings.ini"), "Settings", "gtk-theme-name", GTK_THEME),
          gsettingsStep("gtk3.gsettings", "gtk-theme", GTK_THEME),
        ] : [gsettingsStep("gtk4.scheme", "color-scheme", "prefer-dark")]),
      ],
      hint: "apps take it when started again",
    }
  }
  const qtColors = cfg("qt6ct/colors/nagi.conf")
  return [
    gtk(3), gtk(4),
    {
      id: "qt", label: "Qt",
      present: () => inPath("qt6ct") || fs.existsSync(cfg("qt6ct")),
      files: [[qtColors, qtScheme(c)]],
      steps: [
        iniStep("qt.path", cfg("qt6ct/qt6ct.conf"), "Appearance", "color_scheme_path", qtColors),
        iniStep("qt.custom", cfg("qt6ct/qt6ct.conf"), "Appearance", "custom_palette", "true"),
      ],
      hint: "apps take it when started again",
    },
    {
      id: "vicinae", label: "Vicinae",
      present: () => inPath("vicinae") || fs.existsSync(cfg("vicinae")),
      files: [[path.join(xdgData, "vicinae/themes/nagi.toml"), vicinaeTheme(c)], [cfg("vicinae/nagi-theme.json"), vicinaeImport()]],
      steps: [importStep("vicinae.import", cfg("vicinae/settings.json"), "nagi-theme.json")],
      // the main file wins over what it imports
      overridden: () => topLevel(read(cfg("vicinae/settings.json")) || "").keys.theme !== undefined
        ? "settings.json has its own \"theme\", which wins: `vicinae theme set nagi`" : "",
      hint: "restart it if it doesn't change by itself",
    },
  ]
}

const ours = text => text !== null && text.split("\n", 1)[0].includes(HEADER)

function stateOf(t) {
  if (!t.present()) return { state: "unavailable", note: "not installed" }
  const now = t.files.map(([file]) => read(file))
  const blocked = t.files.find((f, i) => now[i] !== null && !ours(now[i]))
  if (blocked) return { state: "blocked", note: blocked[0] + " is not Nagi's: move it away first" }
  if (now.every(v => v === null)) return { state: "off", note: "" }
  if (t.files.some(([, content], i) => now[i] !== content)) return { state: "outdated", note: "the tokens changed or a file is gone" }
  const missing = t.steps.filter(s => !s.present())
  if (missing.length) return { state: "incomplete", note: "not brought in: " + [...new Set(missing.map(s => s.file || "gsettings"))].join(", ") }
  const over = t.overridden ? t.overridden() : ""
  return over ? { state: "overridden", note: over } : { state: "applied", note: "" }
}

const WORDS = { applied: "applied", off: "not applied", outdated: "outdated", incomplete: "incomplete", overridden: "overridden", blocked: "blocked", unavailable: "not installed" }

function report(list) {
  return list.map(t => ({ id: t.id, label: t.label, ...stateOf(t), files: t.files.map(f => f[0]) }))
}

// ── Ghostty, taken out ──────────────────────────────────────────────────
// 40b gave Ghostty a theme: a generated file and one line in its config. Both go, on `apps`
// and on `apps --reset`; with 40b's record the config is back byte for byte.

const GHOSTTY_LINE = "config-file = ?nagi-theme"

// → the user's files it changed; the record leaves `edits`
function retireGhostty(edits) {
  const edit = edits.get("ghostty.include")
  edits.delete("ghostty.include")
  const theme = cfg("ghostty/nagi-theme")
  const text = read(theme)
  // a nagi-theme of the user's own, never recorded: their file and their line
  if (text !== null && !ours(text) && !edit) return []
  const changed = []
  for (const file of [cfg("ghostty/config"), cfg("ghostty/config.ghostty")]) {
    const step = lineStep("ghostty.include", file, GHOSTTY_LINE, "end")
    if (!step.present()) continue
    step.remove(edit && edit.file === file ? edit : undefined)
    changed.push(file + linked(file))
  }
  if (ours(text)) {
    fs.rmSync(theme, { force: true })
    changed.push(theme)
  }
  if (changed.length) try { fs.rmdirSync(cfg("ghostty")) } catch (e) { /* the user's files are there */ }
  return changed
}

const retired = changed => "taken out (apps keep their own theme); changed " + changed.join(", ")

// ── apply and reset ─────────────────────────────────────────────────────

const linked = file => { const to = target(file); return to === file ? "" : " (a link to " + to + ")" }

function applyAll(list, json) {
  const state = readState()
  const edits = new Map(((state.apps && state.apps.edits) || []).map(e => [e.id, e]))
  const lines = []
  const ghostty = retireGhostty(edits)
  if (ghostty.length) {
    lines.push(["Ghostty", retired(ghostty)])
    state.apps = { edits: [...edits.values()] }
    writeState(state)
  }
  for (const t of list) {
    const before = stateOf(t)
    if (before.state === "unavailable" || before.state === "blocked") { lines.push([t.label, "skipped: " + before.note]); continue }
    try {
      for (const [file, content] of t.files) if (read(file) !== content) writeFile(file, content)
      const touched = []
      for (const s of t.steps) {
        if (s.present()) continue
        // the first record is the one that knows the user's original
        const old = edits.get(s.id)
        const edit = s.add()
        edits.set(s.id, old && old.from !== undefined && edit.from !== undefined ? old : edit)
        if (s.file) touched.push(s.file + linked(s.file))
      }
      const after = stateOf(t)
      lines.push([t.label, (after.state === "applied" ? "applied" : after.note) + (touched.length ? "; changed " + [...new Set(touched)].join(", ") : "") + "; " + t.hint])
    } catch (e) {
      lines.push([t.label, "failed: " + e.message])
    }
    // kept after each target: a failure further on still leaves a record to undo
    state.apps = { edits: [...edits.values()] }
    writeState(state)
  }
  if (json) return print({ targets: report(list) })
  console.log("nagi: Nagi's colors for apps")
  for (const [k, v] of lines) console.log("  " + k.padEnd(9) + v)
}

function resetAll(list, json) {
  const state = readState()
  const edits = new Map(((state.apps && state.apps.edits) || []).map(e => [e.id, e]))
  const ghostty = retireGhostty(edits)
  for (const t of list) {
    for (const s of [...t.steps].reverse()) {
      const edit = edits.get(s.id)
      // without a record, only the line that names Nagi's file is surely ours
      if (edit || /import|include/.test(s.id)) s.remove(edit)
    }
    for (const [file] of t.files) if (ours(read(file))) fs.rmSync(file, { force: true })
  }
  // folders that held nothing but ours
  for (const dir of [cfg("qt6ct/colors"), cfg("qt6ct"), cfg("gtk-3.0"), cfg("gtk-4.0"), cfg("vicinae"), path.join(xdgData, "vicinae/themes")])
    try { fs.rmdirSync(dir) } catch (e) { /* not empty, or not there */ }
  delete state.apps
  writeState(state)
  if (json) return print({ targets: report(list) })
  console.log("nagi: Nagi's colors taken out of the apps (they take it when started again)")
  if (ghostty.length) console.log("  Ghostty  " + retired(ghostty))
}

export function apps(args) {
  const usage = "usage: nagi theme apps [--json] [--reset] | status [--json|--line]"
  const flags = args.filter(a => a.startsWith("--"))
  const words = args.filter(a => !a.startsWith("--"))
  if (flags.some(f => !["--json", "--reset", "--line"].includes(f)) || words.length > 1 || (words.length && words[0] !== "status")) fail(usage)
  const json = flags.includes("--json")
  const list = targets(palette())
  if (words[0] === "status") {
    const r = report(list)
    if (json) return print({ targets: r, applied: !!readState().apps })
    if (flags.includes("--line")) return print(r.map(t => t.label + ": " + WORDS[t.state]).join("  ·  "))
    for (const t of r) console.log(t.label.padEnd(9) + WORDS[t.state] + (t.note ? " (" + t.note + ")" : ""))
    return
  }
  if (flags.includes("--line")) fail(usage)
  refuseRealInNested()
  if (flags.includes("--reset")) resetAll(list, json)
  else applyAll(list, json)
}
