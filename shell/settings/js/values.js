// The settings' values: checking what is typed against a row, reading and changing a key
// in a config object, and the Hyprland override file. Plain JS, no Qt globals, no imports
// (tests/settings/values.test.mjs). bin/nagi-settings.mjs does the files.

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

// typed text (a command line argument, or a command's output) → { value } or { error }
function parseValue(row, text) {
  const s = String(text)
  if (row.type === "toggle") {
    if (s === "on" || s === "true") return { value: true }
    if (s === "off" || s === "false") return { value: false }
    return { error: "'" + s + "' is not on or off" }
  }
  if (row.type === "select") {
    const o = row.options.find(o => String(o.value) === s)
    if (o) return { value: o.value }
    return { error: "'" + s + "' is not one of " + row.options.map(o => String(o.value)).join(", ") }
  }
  if (row.type === "slider") {
    const n = s.trim() === "" ? NaN : Number(s)
    if (!isFinite(n)) return { error: "'" + s + "' is not a number" }
    if (n < row.min || n > row.max) return { error: s + " is outside " + row.min + " to " + row.max }
    // `fine` (53b): the least a drag sets; the keys and the wheel go by `step`
    const step = row.fine || row.step
    const steps = (n - row.min) / step
    if (Math.abs(steps - Math.round(steps)) > 1e-6) return { error: s + " is not a step of " + step + " from " + row.min }
    return { value: n }
  }
  if (row.type === "text" || row.type === "folder") {
    if (/[\u0000-\u001f]/.test(s)) return { error: "control characters aren't allowed" }
    if (s === "" && row.allowEmpty !== true) return { error: "can't be empty" }
    if (typeof row.maxLength === "number" && s.length > row.maxLength) return { error: "longer than " + row.maxLength }
    if (s !== "" && typeof row.pattern === "string" && !new RegExp("^(?:" + row.pattern + ")$").test(s))
      return { error: "'" + s + "' doesn't match " + row.pattern }
    return { value: s }
  }
  return { error: "a " + row.type + " row holds no value" }
}

// a value as `nagi settings get` prints it and a `set` command receives it
function formatValue(row, v) {
  if (v === undefined || v === null) return ""
  if (typeof v === "boolean" && (!row || row.type === "toggle")) return v ? "on" : "off"
  return typeof v === "object" ? JSON.stringify(v) : String(v)
}

// the value at path, or undefined
function getPath(obj, path) {
  let v = obj
  for (const k of path) {
    if (!isObject(v) || !Object.prototype.hasOwnProperty.call(v, k)) return undefined
    v = v[k]
  }
  return v
}

// a copy of obj with path set; everything else kept, key order too → { object } or { error }
function setPath(obj, path, value) {
  const out = Object.assign({}, obj)
  const k = path[0]
  if (path.length === 1) {
    out[k] = value
    return { object: out }
  }
  const has = Object.prototype.hasOwnProperty.call(out, k)
  if (has && !isObject(out[k])) return { error: "'" + k + "' holds a value, not an object: fix the file first" }
  const inner = setPath(has ? out[k] : {}, path.slice(1), value)
  if (inner.error) return inner
  out[k] = inner.object
  return { object: out }
}

// a copy of obj without path; objects that this empties go too → { object, changed }
function unsetPath(obj, path) {
  if (getPath(obj, path) === undefined) return { object: obj, changed: false }
  const out = Object.assign({}, obj)
  const k = path[0]
  if (path.length === 1) delete out[k]
  else {
    out[k] = unsetPath(out[k], path.slice(1)).object
    if (Object.keys(out[k]).length === 0) delete out[k]
  }
  return { object: out, changed: true }
}

// ── Hyprland ────────────────────────────────────────────────────────────

function luaString(s) {
  return "\"" + String(s).replace(/[\\"\u0000-\u001f\u007f]/g, c =>
    c === "\\" || c === "\"" ? "\\" + c : "\\" + ("00" + c.charCodeAt(0)).slice(-3)) + "\""
}

// Hyprland options that reject "": the rows' "Default" leaves them unset
var HYPR_UNSET_WHEN_EMPTY = ["input.accel_profile"]

function luaValue(v, indent, path) {
  if (typeof v === "boolean") return String(v)
  if (typeof v === "number" && isFinite(v)) return String(v)
  if (typeof v === "string") return v === "" && HYPR_UNSET_WHEN_EMPTY.indexOf(path) >= 0 ? null : luaString(v)
  if (!isObject(v)) return null
  const inner = indent + "  "
  const lines = []
  for (const k of Object.keys(v)) {
    const x = luaValue(v[k], inner, path ? path + "." + k : k)
    if (x !== null) lines.push(inner + "[" + luaString(k) + "] = " + x + ",")
  }
  return lines.length ? "{\n" + lines.join("\n") + "\n" + indent + "}" : null
}

// the workspaces' custom labels (settings.json workspaces, style "custom") as Hyprland's
// default names → the Lua lines, "" with none
function workspaceRules(workspaces) {
  if (!isObject(workspaces) || workspaces.style !== "custom" || !isObject(workspaces.labels)) return ""
  return Object.keys(workspaces.labels)
    .filter(id => /^[1-9][0-9]*$/.test(id))
    .sort((a, b) => a - b)
    .map(id => [id, typeof workspaces.labels[id] === "string" ? workspaces.labels[id].trim() : ""])
    .filter(e => e[1] !== "")
    .map(e => "hl.workspace_rule({ workspace = " + luaString(e[0]) + ", default_name = " + luaString(e[1]) + " })\n")
    .join("")
}

// the main workspaces of settings.json's `displays` (task 41b): a whole id 1–99, each once, in
// the order given; anything else is left out
function primaryWorkspaces(displays) {
  const list = isObject(displays) && Array.isArray(displays.primaryWorkspaces) ? displays.primaryWorkspaces : []
  return list.filter((id, i) => Number.isInteger(id) && id >= 1 && id <= 99 && list.indexOf(id) === i)
}

// the workspaces there are, in order: settings.json `workspaces.ids` (whole ids 1–99, set by
// `nagi workspace add | remove`); without it 1–10 and the higher ones `displays` names
function workspaceIds(workspaces, displays) {
  const valid = list => list.map(Number).filter((id, i, all) => Number.isInteger(id) && id >= 1 && id <= 99 && all.indexOf(id) === i)
    .sort((a, b) => a - b)
  const own = isObject(workspaces) && Array.isArray(workspaces.ids) ? valid(workspaces.ids) : []
  if (own.length) return own
  const named = isObject(displays) && isObject(displays.workspaceMonitors) ? Object.keys(displays.workspaceMonitors) : []
  return valid([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].concat(primaryWorkspaces(displays), named))
}

// where each workspace goes (task 47c): "main", "second" (the other monitor, whichever it is)
// or a monitor's selector. Unset: settings.json `displays.primaryWorkspaces` are "main", the
// rest "second"; `displays.workspaceMonitors` { "<id>": "main" | "second" | { monitor:
// "desc:…" or a port, port, model } } says otherwise → { "<id>": "main" | "second" | selector }
function workspaceChoices(displays, workspaces) {
  const out = {}
  const main = primaryWorkspaces(displays)
  const own = isObject(displays) && isObject(displays.workspaceMonitors) ? displays.workspaceMonitors : {}
  for (const id of workspaceIds(workspaces, displays)) {
    const v = own[id]
    out[id] = v === "main" || v === "second" ? v
      : isObject(v) && typeof v.monitor === "string" && v.monitor.trim() !== "" ? v.monitor.trim()
      : main.indexOf(id) >= 0 ? "main" : "second"
  }
  return out
}

// the main display (settings.json `displays.primary`: "desc:<make model serial>", or a port for
// an output without a description) and each workspace's choice → the Lua lines: the global
// default/hypr/displays.lua reads and a persistent rule per main or fixed workspace (the
// second monitor's rules are made there, which knows which one that is); "" with neither a
// main display nor a fixed workspace ("main" and "second" mean nothing without a main one).
// `removed`: the ones of 1–10 and of the main ones that were taken out
function displayRules(displays, workspaces) {
  const primary = isObject(displays) && typeof displays.primary === "string" ? displays.primary.trim() : ""
  const choices = workspaceChoices(displays, workspaces)
  const ids = Object.keys(choices).map(Number).sort((a, b) => a - b)
  const main = primary === "" ? [] : ids.filter(id => choices[id] === "main")
  const second = primary === "" ? [] : ids.filter(id => choices[id] === "second")
  const own = ids.filter(id => choices[id] !== "main" && choices[id] !== "second")
  if (primary === "" && own.length === 0) return ""
  const removed = workspaceIds(null, displays).filter(id => ids.indexOf(id) < 0)
  const monitors = own.length === 0 ? ""
    : ", monitors = { " + own.map(id => "[" + id + "] = " + luaString(choices[id])).join(", ") + " }"
  return "nagi_display = { primary = " + luaString(primary) + ", workspaces = { " + main.join(", ") + " }"
    + ", second = { " + second.join(", ") + " }" + monitors
    + (removed.length === 0 ? "" : ", removed = { " + removed.join(", ") + " }") + " }\n"
    + main.concat(own).sort((a, b) => a - b).map(id => "hl.workspace_rule({ workspace = " + luaString(String(id))
      + ", monitor = " + luaString(choices[id] === "main" ? primary : choices[id]) + ", persistent = true })\n").join("")
}

// hypr.json (and settings.json's workspaces and displays) → the text of <config>/hypr/settings.lua
function hyprLua(obj, workspaces, displays) {
  const table = luaValue(isObject(obj) ? obj : {}, "", "")
  const rules = workspaceRules(workspaces) + displayRules(displays, workspaces)
  return "-- Written by `nagi settings` from ../hypr.json and ../settings.json (workspaces, displays):\n"
    + "-- don't edit, it is replaced.\n"
    + (table === null ? (rules ? "" : "-- No overrides.\n") : "hl.config(" + table + ")\n")
    + rules
}

// `hyprctl getoption <name> -j` ({ option, int|float|str|bool…, set }) → the value a row of
// that type holds, or undefined (an option Hyprland doesn't know, a type rows can't hold)
function hyprValue(row, reply) {
  if (!isObject(reply)) return undefined
  let v
  if (typeof reply.bool === "boolean") v = reply.bool
  else if (typeof reply.int === "number") v = reply.int
  else if (typeof reply.float === "number") v = Math.round(reply.float * 1e6) / 1e6
  else if (typeof reply.str === "string") v = reply.str === "[[EMPTY]]" ? "" : reply.str
  else return undefined
  if (row && row.type === "toggle") return typeof v === "string" ? v === "true" || v === "1" : !!v
  if (row && row.type === "slider" && typeof v === "boolean") return v ? 1 : 0
  return v
}

// the Hyprland option a hypr key names: hypr.input.touchpad.natural_scroll →
// input:touchpad:natural_scroll
function hyprOption(path) {
  return path.join(":")
}

// ── idle ────────────────────────────────────────────────────────────────

// the merged settings and the time just written ("light" | "dark", appearance.auto) → why it can't be, or "".
// The other one may be wrong by hand: it is not held against this one. (js/themeauto.js has the rule)
function autoTimeError(settings, which) {
  const auto = getPath(settings, ["appearance", "auto"])
  if (!isObject(auto) || (which !== "light" && which !== "dark")) return ""
  if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(auto[which])) return "write a time as HH:MM, from 00:00 to 23:59"
  return auto.light === auto.dark ? "light and dark can't start at the same time" : ""
}

var IDLE_STAGES = ["dim", "lock", "screenOff", "suspend"]
var IDLE_NAMES = { dim: "dim", lock: "lock", screenOff: "screen off", suspend: "suspend" }

// settings (merged: defaults + user) → why its idle times are out of order, or "". In each
// set (ac, battery) the stages that are on (not 0) come in this order: dim, lock, screen
// off, suspend; two at the same second are allowed
function idleOrderError(settings) {
  const idle = isObject(settings) && isObject(settings.idle) ? settings.idle : {}
  for (const set of ["ac", "battery"]) {
    const times = isObject(idle[set]) ? idle[set] : {}
    let last = null
    for (const stage of IDLE_STAGES) {
      const t = times[stage]
      if (typeof t !== "number" || t <= 0) continue
      if (last && t < last.t)
        return (set === "ac" ? "on power" : "on battery") + ": " + IDLE_NAMES[stage] + " (" + t + " s) would come before "
          + IDLE_NAMES[last.stage] + " (" + last.t + " s); the order is dim, lock, screen off, suspend"
      last = { stage: stage, t: t }
    }
  }
  return ""
}
