// Floating or tiling per app (task 56a): the choices file (<config>/app-modes.json), what a
// choice does from each state, and the Hyprland rules it becomes. Read by the shell
// (services/AppModes.qml) and by bin/nagi-app-mode.mjs. Plain JS, no Qt globals, no imports.
//
//   { "apps":    { "<desktop id>": "float" | "tile" | { "mode", "size": "1000x700", "classes": [] } },
//     "classes": { "<window class>": "float" | "tile" } }      windows with no .desktop
// No entry: auto (the app, Hyprland or Nagi's own rules decide).

var MODES = ["float", "tile"]
// Nagi's own windows: never offered, never chosen
var OWN = ["nagi-settings", "org.nagi.terminal", "nagi-camera"]
var TUI_FLOAT = "org.nagi.tui.float."
// floating, in logical pixels: never under this, and this much of the monitor left free
var MIN_WIDTH = 360
var MIN_HEIGHT = 240
var MARGIN_WIDTH = 80
var MARGIN_HEIGHT = 120

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

function has(o, k) {
  return Object.prototype.hasOwnProperty.call(o, k)
}

// a class or an id that may go into a rule: not empty, no control characters
function usable(s) {
  return typeof s === "string" && s !== "" && !/[\x00-\x1f\x7f]/.test(s)
}

function isOwn(name) {
  return OWN.indexOf(String(name).toLowerCase()) >= 0
}

function parseSize(s) {
  const m = /^([1-9][0-9]{1,4})x([1-9][0-9]{1,4})$/.exec(typeof s === "string" ? s : "")
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null
}

// lower-cased, without repeats, the first spelling kept
function unique(list) {
  const seen = {}
  const out = []
  for (const c of list) {
    if (!usable(c)) continue
    const k = "=" + c.toLowerCase()
    if (seen[k]) continue
    seen[k] = true
    out.push(c)
  }
  return out
}

function entry(raw, name, problems) {
  const o = typeof raw === "string" ? { mode: raw } : raw
  if (!isObject(o) || MODES.indexOf(o.mode) < 0) {
    if (!(isObject(o) && o.mode === "auto") && !(raw === "auto"))
      problems.push("'" + name + "': unknown mode (float or tile)")
    return null
  }
  let size = ""
  if (o.size !== undefined) {
    if (parseSize(o.size)) size = o.size
    else problems.push("'" + name + "': size is written 1000x700 (ignored)")
  }
  return { mode: o.mode, size: size, classes: Array.isArray(o.classes) ? unique(o.classes) : [] }
}

// the file's text ("" none) → { apps, classes, problems, broken }
function parse(text) {
  const out = { apps: {}, classes: {}, problems: [], broken: false }
  if (String(text).trim() === "") return out
  let v
  try {
    v = JSON.parse(text)
  } catch (e) {
    v = null
  }
  if (!isObject(v) || (v.apps !== undefined && !isObject(v.apps)) || (v.classes !== undefined && !isObject(v.classes))) {
    out.broken = true
    out.problems.push("not valid JSON of the form { \"apps\": {}, \"classes\": {} }")
    return out
  }
  for (const group of ["apps", "classes"]) {
    for (const name of Object.keys(v[group] || {})) {
      if (!usable(name) || name === "__proto__") continue
      const e = entry(v[group][name], name, out.problems)
      if (e) out[group][name] = e
    }
  }
  return out
}

// the file's text back: the short form where there is only a mode
function serialize(data) {
  const short = e => e.size === "" && e.classes.length === 0 ? e.mode
    : Object.assign({ mode: e.mode }, e.size !== "" ? { size: e.size } : {}, e.classes.length > 0 ? { classes: e.classes } : {})
  const out = {}
  for (const group of ["apps", "classes"]) {
    const names = Object.keys(data[group]).sort()
    if (names.length === 0) continue
    out[group] = {}
    for (const n of names) out[group][n] = short(data[group][n])
  }
  return JSON.stringify(out, null, 2) + "\n"
}

// ── the choice ──────────────────────────────────────────────────────────

// how the app opens with no choice: Nagi's floating terminal programs float, the rest tile
function normal(startupClass) {
  return String(startupClass || "").indexOf(TUI_FLOAT) === 0 ? "float" : "tile"
}

function effective(e, startupClass) {
  return e ? e.mode : normal(startupClass)
}

// what the launcher's action does: { target (float | tile | auto), title, notice }
function toggle(e, startupClass) {
  const want = effective(e, startupClass) === "float" ? "tile" : "float"
  return {
    target: want === normal(startupClass) ? "auto" : want,
    title: want === "float" ? "Always Float" : "Always Tile",
    notice: want === "float" ? "Opens floating" : "Opens tiled"
  }
}

// an app the choice can be made for: not a program in the terminal (its window is the
// terminal's, and the rule would take every terminal), not one of Nagi's own windows
function offered(id, terminal, startupClass) {
  return !terminal && usable(id) && !isOwn(id) && !isOwn(startupClass || "")
}

// ── the rules ───────────────────────────────────────────────────────────

function luaString(text) {
  return JSON.stringify(String(text)).replace(/(\\\\)|\\u([0-9a-f]{4})/gi, (m, slash, code) => slash || "\\u{" + code + "}")
}

// a whole class, whatever its capitals: every ASCII sign escaped (RE2)
function classRegex(classes) {
  return "(?i)^(" + classes.map(c => c.replace(/[^A-Za-z0-9_\u0080-\uffff]/g, "\\$&")).join("|") + ")$"
}

// `float = false` in every match: it is asked before the rules act, so a window Hyprland
// floats by itself (a dialog with a parent, a fixed size) is not touched
function rules(e, classes) {
  const match = "match = { class = " + luaString(classRegex(classes)) + ", float = false }"
  if (e.mode === "tile") return ["rule({ " + match + ", tile = true })"]
  const s = parseSize(e.size)
  const fit = (want, margin, monitor) => "min(" + want + "," + monitor + "-" + margin + ")"
  const width = s ? fit(s.width, MARGIN_WIDTH, "monitor_w") : "max(" + fit("window_w", MARGIN_WIDTH, "monitor_w") + "," + MIN_WIDTH + ")"
  const height = s ? fit(s.height, MARGIN_HEIGHT, "monitor_h") : "max(" + fit("window_h", MARGIN_HEIGHT, "monitor_h") + "," + MIN_HEIGHT + ")"
  const out = ["rule({ " + match + ", float = true, center = true, size = { "
    + luaString(width) + ", " + luaString(height) + " } })"]
  // a rule of its own: the one above stops matching once the window floats. A size given
  // in the file wins over the one remembered
  if (!s) out.push("rule({ match = { class = " + luaString(classRegex(classes)) + " }, persistent_size = true })")
  return out
}

// Run again in the same Hyprland (`hyprctl eval`), the file turns its earlier rules off and
// registers the new ones: no reload, which would redraw every window. The rules have no name:
// a named one is reused by Hyprland with its older effects
var HEAD = "for _, old in ipairs(nagi_app_rules or {}) do old:set_enabled(false) end\n"
  + "nagi_app_rules = {}\n"
  + "local function rule(spec) nagi_app_rules[#nagi_app_rules + 1] = hl.window_rule(spec) end\n"

// list: [{ mode, size, classes }] in the order they are registered (the last one wins)
function lua(list, source) {
  const lines = []
  for (const e of list) {
    const classes = unique(e.classes)
    if (classes.length > 0) lines.push.apply(lines, rules(e, classes))
  }
  return "-- Written by `nagi app mode` from " + String(source).replace(/[\x00-\x1f]/g, "?") + ". Don't edit: change that\n"
    + "-- file, then `nagi app modes apply`.\n" + HEAD + lines.map(l => l + "\n").join("")
}
