// `nagi theme apps [--json] [--reset]` and `apps status [--json|--line]`: the toolkits (GTK
// 3 and 4, Qt) in Nagi's colors, and NOTHING else: an app keeps its own theme
// (docs/agents/theme.md). One source: the theme in use, over its base and with its accent, as
// the shell has it (nagi-theme-user.mjs); light or dark, its `scheme`. `nagi theme set` and
// `accent set` write them again (refreshApps) where they were applied, nowhere else. Each gets a generated file beside its config and ONE line (or value) in the user's own file that
// brings it in; <config>/theme.json `apps.edits` records exactly what was added or changed, so
// --reset puts the user's files back byte for byte. Files are written through links (a config
// kept in a dotfiles repo stays a link, and shows the line as a change there).
// Env (tests): the ones of nagi-theme-lib.mjs, and NAGI_THEME_FILE (the tokens).
import fs from "node:fs"
import path from "node:path"
import { xdgConfig, xdgData, fail, print, run, read, target, writeFile, readState, writeState, refuseRealInNested, realInNested } from "./nagi-theme-lib.mjs"
import { rules, load, activeTheme } from "./nagi-theme-user.mjs"

export const HEADER = "gerado por nagi theme apps — não edite"
// both come with the package adw-gtk-theme
const GTK_THEME = { dark: "adw-gtk3-dark", light: "adw-gtk3" }
const GTK_SCHEME = { dark: "prefer-dark", light: "prefer-light" }

// ── the palette ─────────────────────────────────────────────────────────

function tokens() {
  const file = process.env.NAGI_THEME_FILE
  if (!file) return (load(activeTheme()) || load(rules.DEFAULT)).tokens
  try { return JSON.parse(fs.readFileSync(file, "utf8")) } catch (e) { return fail("can't read the tokens: " + file) }
}

function palette() {
  const t = tokens()
  const get = (group, key) => {
    const v = t[group] && t[group][key]
    if (typeof v !== "string" || !rules.HEX.test(v)) fail("the theme has no " + group + "." + key)
    // #aarrggbb: the toolkits' files take solid colors, so what it looks like on the background
    if (v.length === 9) {
      const under = key === "bg" ? v : get("color", "bg")
      return rules.mix(under, v, parseInt(v.slice(1, 3), 16) / 255).toLowerCase()
    }
    return v.toLowerCase()
  }
  const c = { scheme: t.scheme === "light" ? "light" : "dark" }
  for (const k of ["bg", "bgAlt", "surface", "surfaceAlt", "border", "fg", "fgMuted", "fgSubtle", "off", "offMuted", "offDim",
    "active", "activeFg", "danger", "dangerFg", "warning", "charging", "scrim"]) c[k] = get("color", k)
  for (const k of ["blue", "magenta"]) c[k] = get("ansi", k)
  return c
}

// ── the generated files ─────────────────────────────────────────────────

// libadwaita's named colors (adw-gtk3 reads the same names). The accent is the theme's active
// color; destructive and error are its danger
function gtkColors(c) {
  const out = {}
  const pair = (name, bg, fg) => { out[name + "_bg_color"] = bg; out[name + "_fg_color"] = fg }
  for (const [name, color, fg] of [["accent", c.active, c.activeFg], ["destructive", c.danger, c.dangerFg], ["error", c.danger, c.dangerFg],
    ["warning", c.warning, c.dangerFg], ["success", c.charging, c.dangerFg]]) {
    out[name + "_color"] = color
    pair(name, color, fg)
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

// ── the user's files ────────────────────────────────────────────────────
// Each step says how to see it is there, how to put it in and how to take it out. `edits`
// is the record: { id, file, insert, created } or { id, file, from, to } or { id, before, to }.
// `ours(edit)`: the user's file still has what was put there, by this theme or by another, so
// a new theme may write it again; `add(edit)` then keeps in the record what was the user's.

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
    ours: () => has(read(file) || ""),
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

// one key of an ini group, every other byte as it was. `values`: all it may be, theme by theme
function iniStep(id, file, group, key, value, values = [value]) {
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
  // the line a record put there
  const written = edit => !edit ? null : edit.to !== undefined ? edit.to : (edit.insert || "").split("\n").find(l => l.startsWith(key + "=")) || null
  return {
    id, file,
    present: () => find(read(file) || "").line === to,
    ours(edit) {
      const { line } = find(read(file) || "")
      return line !== null && (edit ? line === written(edit) : values.some(v => line === key + "=" + v))
    },
    add(edit) {
      const before = read(file)
      const text = before || ""
      const f = find(text)
      if (f.line !== null) {
        writeFile(file, text.slice(0, f.at) + to + text.slice(f.at + f.line.length))
        // over our own line: the record keeps the user's
        if (edit && f.line === written(edit))
          return edit.from !== undefined ? { ...edit, to } : { ...edit, insert: edit.insert.replace(f.line, () => to) }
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
      if (text === null || !edit || find(text).line === null || find(text).line !== written(edit)) return
      let out = text
      if (edit.from !== undefined) { const f = find(text); out = text.slice(0, f.at) + edit.from + text.slice(f.at + f.line.length) }
      else if (text.includes(edit.insert)) out = cut(text, edit.insert, text.indexOf(edit.insert))
      if (edit.created && out.trim() === "") fs.rmSync(file, { force: true })
      else writeFile(file, out)
    },
  }
}

function gsettingsStep(id, key, value, values) {
  const get = () => { const r = run("gsettings", ["get", "org.gnome.desktop.interface", key]); return r.code === 0 ? r.out.replace(/^'|'$/g, "") : null }
  const set = v => run("gsettings", ["set", "org.gnome.desktop.interface", key, v])
  // a record from before 53a has no `to`: it was always the dark one
  const written = edit => edit.to !== undefined ? edit.to : values[0]
  return {
    id, file: "",
    // no gsettings: nothing to do, not something missing
    present: () => { const v = get(); return v === null || v === value },
    ours(edit) { const v = get(); return v !== null && (edit ? v === written(edit) : values.includes(v)) },
    add(edit) {
      const now = get()
      set(value)
      return { id, before: edit && now === written(edit) ? edit.before : now, to: value }
    },
    remove(edit) { if (edit && typeof edit.before === "string" && get() === written(edit)) set(edit.before) },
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
          iniStep("gtk3.theme", cfg(dir, "settings.ini"), "Settings", "gtk-theme-name", GTK_THEME[c.scheme], Object.values(GTK_THEME)),
          gsettingsStep("gtk3.gsettings", "gtk-theme", GTK_THEME[c.scheme], Object.values(GTK_THEME)),
        ] : [gsettingsStep("gtk4.scheme", "color-scheme", GTK_SCHEME[c.scheme], Object.values(GTK_SCHEME))]),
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
  return { state: "applied", note: "" }
}

const WORDS = { applied: "applied", off: "not applied", outdated: "outdated", incomplete: "incomplete", blocked: "blocked", unavailable: "not installed" }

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

// ── Vicinae, taken out ──────────────────────────────────────────────────
// Until 47a it had a theme of Nagi's: two generated files and "nagi-theme.json" in the `imports` of its
// settings.json. All go, on `apps` and on `apps --reset`. A settings.json that is a link (a
// dotfiles repo) isn't written: the entry to take out is named.

const VICINAE_IMPORT = "nagi-theme.json"

// → { changed: the files changed, byHand: the settings.json left with the entry or "" }
function retireVicinae(edits) {
  const edit = edits.get("vicinae.import")
  edits.delete("vicinae.import")
  const changed = []
  for (const file of [path.join(xdgData, "vicinae/themes/nagi.toml"), cfg("vicinae", VICINAE_IMPORT)]) {
    if (!ours(read(file))) continue
    fs.rmSync(file, { force: true })
    changed.push(file)
  }
  // nothing of ours was there: an import of that name is the user's
  if (!changed.length && !edit) return { changed, byHand: "" }
  const file = cfg("vicinae/settings.json")
  const text = read(file)
  const quoted = "\"" + VICINAE_IMPORT + "\""
  const t = text === null ? null : topLevel(text)
  const has = t && t.keys.imports !== undefined && t.blank.slice(t.keys.imports, t.blank.indexOf("]", t.keys.imports) + 1).includes(quoted)
  let byHand = ""
  if (has && target(file) !== file) byHand = file
  else if (has) {
    if (edit && edit.created && text === edit.insert) fs.rmSync(file, { force: true })
    else if (edit && edit.insert && text.includes(edit.insert)) writeFile(file, text.replace(edit.insert, ""))
    // Vicinae rewrote the file (its settings window): our entry out of the array
    else writeFile(file, text.replace(new RegExp("\\s*" + quoted.replace(/\./g, "\\.") + "\\s*,?"), ""))
    changed.push(file)
  }
  for (const dir of [cfg("vicinae"), path.join(xdgData, "vicinae/themes")]) try { fs.rmdirSync(dir) } catch (e) { /* the user's files are there */ }
  return { changed, byHand }
}

// both, as lines for the report: [[label, text]]
function retireAll(edits) {
  const lines = []
  const ghostty = retireGhostty(edits)
  if (ghostty.length) lines.push(["Ghostty", retired(ghostty)])
  const v = retireVicinae(edits)
  if (v.changed.length) lines.push(["Vicinae", retired(v.changed)])
  if (v.byHand) lines.push(["Vicinae", "left for you: take \"" + VICINAE_IMPORT + "\" out of \"imports\" in " + v.byHand + linked(v.byHand)])
  return lines
}

const retired = changed => "taken out (apps keep their own theme); changed " + changed.join(", ")

// ── apply and reset ─────────────────────────────────────────────────────

const linked = file => { const to = target(file); return to === file ? "" : " (a link to " + to + ")" }

function applyAll(list, json) {
  const state = readState()
  const edits = new Map(((state.apps && state.apps.edits) || []).map(e => [e.id, e]))
  const recorded = edits.size
  const lines = retireAll(edits)
  if (lines.length || edits.size !== recorded) {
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
        edits.set(s.id, s.add(edits.get(s.id)))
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

// After `nagi theme set` or `accent set`: the new colors in what was applied and is still as we
// left it. Never applied, reset, or a line the user took out or changed: left alone. Says nothing
// but what failed, and never fails the switch
export function refreshApps() {
  const state = readState()
  if (!state.apps || realInNested()) return
  const edits = new Map((state.apps.edits || []).map(e => [e.id, e]))
  try {
    for (const t of targets(palette())) {
      if (!t.present() || !t.files.every(([file]) => ours(read(file)))) continue
      for (const [file, content] of t.files) if (read(file) !== content) writeFile(file, content)
      for (const s of t.steps) {
        if (s.present() || !s.ours(edits.get(s.id))) continue
        edits.set(s.id, s.add(edits.get(s.id)))
        state.apps = { edits: [...edits.values()] }
        writeState(state)
      }
    }
  } catch (e) { console.error("nagi: theme: the apps' colors: " + e.message + " (nagi theme apps)") }
}

function resetAll(list, json) {
  const state = readState()
  const edits = new Map(((state.apps && state.apps.edits) || []).map(e => [e.id, e]))
  const gone = retireAll(edits)
  for (const t of list) {
    for (const s of [...t.steps].reverse()) {
      const edit = edits.get(s.id)
      // without a record, only the line that names Nagi's file is surely ours
      if (edit || /import|include/.test(s.id)) s.remove(edit)
    }
    for (const [file] of t.files) if (ours(read(file))) fs.rmSync(file, { force: true })
  }
  // folders that held nothing but ours
  for (const dir of [cfg("qt6ct/colors"), cfg("qt6ct"), cfg("gtk-3.0"), cfg("gtk-4.0")])
    try { fs.rmdirSync(dir) } catch (e) { /* not empty, or not there */ }
  delete state.apps
  writeState(state)
  if (json) return print({ targets: report(list) })
  console.log("nagi: Nagi's colors taken out of the apps (they take it when started again)")
  for (const [k, v] of gone) console.log("  " + k.padEnd(9) + v)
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
