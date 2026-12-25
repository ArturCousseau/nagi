// Monitor rules for `nagi monitor` (docs/agents/monitors.md): identity, validation of
// mode / scale / position, the layout (no overlap, no gap), saved profiles against the
// connected monitors, and the guards that keep changes out of the real session.
// A "profile" here is hyprmoncfg's: { name, outputs: [{ key, name, enabled, mode, width,
// height, refresh, x, y, scale, transform }], … }; other fields are kept as they are.
// Plain JS, no Qt globals, no imports (tested in Node: tests/monitors/).

var SCALE_MIN = 0.5
var SCALE_MAX = 4
var POSITION_MAX = 100000
var PREVIEW_SECONDS = 15

function clone(v) {
  return JSON.parse(JSON.stringify(v))
}

// ── identity ────────────────────────────────────────────────────────────

// make|model|serial (empty parts left out), else the port: hyprmoncfg's key
function identity(m) {
  const parts = [m.make, m.model, m.serial].map(s => String(s || "").trim().toLowerCase()).filter(s => s !== "")
  return parts.length ? parts.join("|") : String(m.name || "").toLowerCase()
}

function keyOf(o) {
  return String(o.match_key || o.key || identity(o))
}

// an output of `outputs` by port ("HDMI-A-1") or by key, or null
function findOutput(outputs, ref) {
  const r = String(ref || "").toLowerCase()
  return outputs.find(o => String(o.name || "").toLowerCase() === r)
    || outputs.find(o => keyOf(o).toLowerCase() === r)
    || null
}

// ── values ──────────────────────────────────────────────────────────────

// "1920x1080@60.05Hz" (refresh and "Hz" optional) → { width, height, refresh|0 }
function parseMode(s) {
  const m = /^(\d{2,5})x(\d{2,5})(?:@(\d{1,4}(?:\.\d+)?)(?:Hz)?)?$/i.exec(String(s || "").trim())
  return m ? { width: Number(m[1]), height: Number(m[2]), refresh: Number(m[3] || 0) } : null
}

// the mode of `available` that `wanted` names: same size, refresh within 0.5 Hz (none
// given: the highest). null when the monitor doesn't list it
function matchMode(wanted, available) {
  const w = parseMode(wanted)
  if (!w) return null
  const list = (available || []).map(parseMode)
    .filter(a => a && a.width === w.width && a.height === w.height)
    .sort((a, b) => w.refresh ? Math.abs(a.refresh - w.refresh) - Math.abs(b.refresh - w.refresh) : b.refresh - a.refresh)
  if (!list.length || (w.refresh && Math.abs(list[0].refresh - w.refresh) > 0.5)) return null
  return list[0]
}

function modeString(m) {
  return m.width + "x" + m.height + "@" + m.refresh.toFixed(2) + "Hz"
}

// Hyprland takes a scale only when it divides the mode into whole logical pixels
function scaleError(width, height, scale) {
  if (typeof scale !== "number" || !isFinite(scale)) return "scale must be a number"
  if (scale < SCALE_MIN || scale > SCALE_MAX) return "scale must be between " + SCALE_MIN + " and " + SCALE_MAX
  const whole = v => Math.abs(v - Math.round(v)) < 0.01
  if (!whole(width / scale) || !whole(height / scale))
    return "scale " + scale + " doesn't divide " + width + "x" + height + " into whole pixels"
  return ""
}

function positionError(x, y) {
  const ok = v => Number.isInteger(v) && Math.abs(v) <= POSITION_MAX
  return ok(x) && ok(y) ? "" : "position must be two whole numbers within ±" + POSITION_MAX
}

// ── layout ──────────────────────────────────────────────────────────────

// the rectangle an output covers, in logical pixels (transform 1, 3, 5, 7: sideways)
function rectOf(o) {
  const sideways = (Number(o.transform) || 0) % 2 === 1
  const w = Math.round(o.width / o.scale)
  const h = Math.round(o.height / o.scale)
  return { x: o.x, y: o.y, w: sideways ? h : w, h: sideways ? w : h }
}

function overlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

// share a stretch of an edge (a corner alone doesn't let the pointer through)
function touches(a, b) {
  const along = (p, pl, q, ql) => Math.min(p + pl, q + ql) - Math.max(p, q) > 0
  if (a.x + a.w === b.x || b.x + b.w === a.x) return along(a.y, a.h, b.y, b.h)
  if (a.y + a.h === b.y || b.y + b.h === a.y) return along(a.x, a.w, b.x, b.w)
  return false
}

// errors of a whole layout: nothing enabled, two screens on top of each other, a screen
// (or group) apart from the rest
function layoutErrors(outputs) {
  const on = outputs.filter(o => o.enabled !== false)
  if (!on.length) return ["at least one monitor must stay on"]
  const rects = on.map(rectOf)
  const errors = []
  for (let i = 0; i < on.length; i++)
    for (let j = i + 1; j < on.length; j++)
      if (overlap(rects[i], rects[j])) errors.push(on[i].name + " and " + on[j].name + " overlap")
  if (errors.length) return errors
  const seen = [0]
  for (let k = 0; k < seen.length; k++)
    for (let j = 0; j < on.length; j++)
      if (seen.indexOf(j) < 0 && touches(rects[seen[k]], rects[j])) seen.push(j)
  const apart = on.filter((o, i) => seen.indexOf(i) < 0).map(o => o.name)
  if (apart.length) errors.push("gap in the layout: " + apart.join(", ") + " doesn't touch " + on[0].name + "'s group")
  return errors
}

// ── changes ─────────────────────────────────────────────────────────────

var FIELDS = ["monitor", "mode", "x", "y", "scale", "transform", "enabled"]

// `nagi monitor apply` arguments → { changes } or { error }. Either one JSON argument
// ({ outputs: [{ monitor, mode?, x?, y?, scale?, transform?, enabled? }] }, the array or
// one object) or: <monitor> [--mode WxH[@R]] [--position XxY] [--scale S]
// [--transform 0-7] [--on|--off]
function parseArgs(args) {
  if (!args.length) return { error: "no monitor given" }
  if (/^\s*[\[{]/.test(args[0])) {
    if (args.length > 1) return { error: "the JSON form takes one argument" }
    let v
    try { v = JSON.parse(args[0]) } catch (e) { return { error: "not valid JSON: " + e.message } }
    const list = Array.isArray(v) ? v : v && Array.isArray(v.outputs) ? v.outputs : [v]
    if (!list.length) return { error: "no changes given" }
    for (const c of list) {
      if (!c || typeof c !== "object" || typeof c.monitor !== "string") return { error: "each change needs a \"monitor\"" }
      const bad = Object.keys(c).find(k => FIELDS.indexOf(k) < 0)
      if (bad) return { error: "unknown field \"" + bad + "\"" }
    }
    return { changes: list }
  }
  const c = { monitor: args[0] }
  if (c.monitor.startsWith("-")) return { error: "the monitor comes first" }
  for (let i = 1; i < args.length; i++) {
    const a = args[i]
    if (a === "--on") c.enabled = true
    else if (a === "--off") c.enabled = false
    else if (["--mode", "--position", "--scale", "--transform"].indexOf(a) >= 0) {
      const v = args[++i]
      if (v === undefined) return { error: a + " needs a value" }
      if (a === "--mode") c.mode = v
      else if (a === "--position") {
        const m = /^(-?\d+)x(-?\d+)$/.exec(v)
        if (!m) return { error: "--position is XxY, e.g. 1920x0" }
        c.x = Number(m[1])
        c.y = Number(m[2])
      } else {
        if (v.trim() === "" || !isFinite(Number(v))) return { error: a + " needs a number" }
        c[a.slice(2)] = Number(v)
      }
    } else return { error: "unknown argument " + a }
  }
  if (Object.keys(c).length === 1) return { error: "nothing to change" }
  return { changes: [c] }
}

// `profile` with `changes` applied → { profile, errors, scaleChanged }. modes: { key:
// [mode strings] }. A monitor whose size changes without a new position pushes (or pulls)
// the ones past its right and bottom edges, so neighbours stay neighbours; an explicit
// position is taken as given. The resulting layout is checked
function applyChanges(profile, changes, modes) {
  const out = clone(profile)
  const errors = []
  let scaleChanged = false
  const placed = changes.filter(c => c.x !== undefined || c.y !== undefined)
    .map(c => findOutput(out.outputs, c.monitor))
  for (const c of changes) {
    const o = findOutput(out.outputs, c.monitor)
    if (!o) {
      errors.push("no monitor \"" + c.monitor + "\"")
      continue
    }
    const before = clone(o)
    const say = m => errors.push(o.name + ": " + m)
    if (c.enabled !== undefined) {
      if (typeof c.enabled !== "boolean") say("enabled must be true or false")
      else o.enabled = c.enabled
    }
    if (c.mode !== undefined) {
      const m = matchMode(c.mode, (modes || {})[keyOf(o)])
      if (!m) say("no mode " + c.mode)
      else {
        o.mode = modeString(m)
        o.width = m.width
        o.height = m.height
        o.refresh = m.refresh
      }
    }
    if (c.scale !== undefined) {
      if (c.scale !== o.scale) scaleChanged = true
      o.scale = c.scale
    }
    if (c.scale !== undefined || c.mode !== undefined) {
      const e = scaleError(o.width, o.height, o.scale)
      if (e) say(e)
    }
    if (c.transform !== undefined) {
      if (!Number.isInteger(c.transform) || c.transform < 0 || c.transform > 7) say("transform must be 0 to 7")
      else o.transform = c.transform
    }
    if (c.x !== undefined || c.y !== undefined) {
      const x = c.x !== undefined ? c.x : o.x
      const y = c.y !== undefined ? c.y : o.y
      const e = positionError(x, y)
      if (e) say(e)
      else {
        o.x = x
        o.y = y
      }
    }
    if (!errors.length) push(out.outputs, before, o, placed)
  }
  if (!errors.length) errors.push(...layoutErrors(out.outputs))
  return { profile: out, errors: errors, scaleChanged: scaleChanged }
}

function push(outputs, before, after, placed) {
  if (before.enabled === false) return
  const a = rectOf(before)
  const b = rectOf(after)
  const dw = (after.enabled === false ? 0 : b.w) - a.w
  const dh = (after.enabled === false ? 0 : b.h) - a.h
  for (const o of outputs) {
    if (o === after || o.enabled === false || placed.indexOf(o) >= 0) continue
    if (dw && o.x >= a.x + a.w) o.x += dw
    if (dh && o.y >= a.y + a.h) o.y += dh
  }
}

// ── profiles ────────────────────────────────────────────────────────────

var NAME = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}$/

function nameError(name) {
  return NAME.test(String(name || "")) ? "" : "a profile name is 1–64 letters, digits, spaces, . _ -, starting with a letter or digit"
}

// a profile against the connected monitors (by model + serial, never by port):
// { exact, on: keys it would light, missing: keys it knows that aren't there,
//   extra: connected keys it doesn't know }
function profileFit(profile, monitors) {
  const there = monitors.map(keyOf)
  const known = (profile.outputs || []).map(keyOf)
  const on = (profile.outputs || []).filter(o => o.enabled !== false && there.indexOf(keyOf(o)) >= 0).map(keyOf)
  const missing = known.filter(k => there.indexOf(k) < 0)
  const extra = there.filter(k => known.indexOf(k) < 0)
  return { exact: !missing.length && !extra.length, on: on, missing: missing, extra: extra }
}

// the saved profile a kept change goes into: the active one when it is for exactly these
// monitors, else the recommended one, else the first by name; none: a new name made from
// the monitors, so each set of monitors has its own
function targetProfile(profiles, monitors, active, recommended) {
  const exact = profiles.filter(p => profileFit(p, monitors).exact).map(p => p.name).sort()
  for (const n of [active, recommended])
    if (n && exact.indexOf(n) >= 0) return n
  if (exact.length) return exact[0]
  const keys = monitors.map(keyOf).sort().join(" ")
  const slug = keys.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
  return ("nagi " + slug).slice(0, 55) + "-" + hash(keys)
}

function hash(s) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h.toString(16)
}

// the live layout saved under `name`: the outputs are the live ones; the rest (workspace
// plan, exec) comes from the saved profile of that name, when there is one
function namedProfile(name, live, saved) {
  const out = clone(saved || live)
  out.name = name
  out.outputs = clone(live.outputs)
  return out
}

// ── guards ──────────────────────────────────────────────────────────────

// outside the nested session nothing that changes monitors or profiles runs without
// --real (revert only undoes, so it is free)
var NEEDS_REAL = ["apply", "keep", "profile apply", "profile save", "profile delete"]

function realError(command, nested, real) {
  if (nested || real || NEEDS_REAL.indexOf(command) < 0) return ""
  return "refusing: `nagi monitor " + command + "` changes the real session's monitors; add --real if that is what you want"
}

// the daemon's socket: { path } or { error }. Nested must name its own test daemon: the
// default path is the real session's
function socketPath(env) {
  const real = env.XDG_RUNTIME_DIR ? env.XDG_RUNTIME_DIR + "/hyprmoncfgd.sock" : ""
  const given = env.NAGI_MONITOR_SOCKET || ""
  if (env.NAGI_NESTED === "1") {
    if (!given) return { error: "nested: NAGI_MONITOR_SOCKET is not set; the real session's daemon is never used here" }
    if (given.replace(/\/+/g, "/") === real.replace(/\/+/g, "/")) return { error: "nested: NAGI_MONITOR_SOCKET is the real session's daemon" }
    return { path: given }
  }
  const path = given || real
  return path ? { path: path } : { error: "XDG_RUNTIME_DIR is not set" }
}

// nested, second net: the daemon asked must see only the nested session's outputs
function nestedError(monitors) {
  const real = monitors.map(m => String(m.name || "")).filter(n => !/^(WAYLAND-\d+|HEADLESS-\d+|FALLBACK)$/.test(n))
  return real.length ? "nested: the daemon sees real monitors (" + real.join(", ") + "); refusing" : ""
}

// ── the Displays page (shell/settings/DisplaysView.qml) ─────────────────

// `nagi monitor list --json` → the page's draft: one output per monitor, numbered in list
// order (the number the identify overlay shows), { name: port, enabled, … } as rectOf and
// layoutErrors take them. A monitor that is off keeps its last mode, else its first one
function draftOf(list) {
  return (list || []).map((m, i) => {
    let w = Number(m.width) || 0
    let h = Number(m.height) || 0
    let mode = m.mode || ""
    let refresh = Number(m.refresh) || 0
    if (!w || !h) {
      const first = parseMode((m.modes || [])[0])
      if (first) {
        w = first.width
        h = first.height
        refresh = first.refresh
        mode = (m.modes || [])[0]
      }
    }
    return {
      number: i + 1, name: m.port, key: m.key, make: m.make || "", model: m.model || "",
      enabled: m.active !== false, mode: mode, width: w || 1920, height: h || 1080, refresh: refresh,
      x: Number(m.x) || 0, y: Number(m.y) || 0, scale: Number(m.scale) || 1, transform: Number(m.transform) || 0,
      modes: (m.modes || []).length ? m.modes : mode ? [mode] : [], scales: m.scales || []
    }
  })
}

// "internal · eDP-1", "VG270 · DP-1", "HEADLESS-2"
function displayLabel(o) {
  if (/^(eDP|LVDS|DSI)-/i.test(o.name)) return "internal · " + o.name
  const model = String(o.model || "").trim()
  return model && !/^0x[0-9a-f]+$/i.test(model) ? model + " · " + o.name : o.name
}

// who made it, for the line under a monitor's title; the model too when the title doesn't
// have it (a built-in panel). Never the serial (it is only in `key`)
function displayMake(o) {
  const model = String(o.model || "").trim()
  const shown = model && !/^0x[0-9a-f]+$/i.test(model) ? model : ""
  return [String(o.make || "").trim(), displayLabel(o).indexOf(shown) === 0 ? "" : shown].filter(x => x !== "").join(" ")
}

// the sizes a monitor lists, largest first: [{ value: "2560x1600", label: "2560 × 1600" }]
// `current`: the mode in use, offered too when the monitor doesn't list it (as rateOptions)
function resolutionOptions(modes, current) {
  const seen = []
  for (const s of (modes || []).concat(current ? [current] : [])) {
    const m = parseMode(s)
    if (m && !seen.some(x => x.width === m.width && x.height === m.height)) seen.push(m)
  }
  seen.sort((a, b) => b.width * b.height - a.width * a.height || b.width - a.width)
  return seen.map(m => ({ value: m.width + "x" + m.height, label: m.width + " × " + m.height }))
}

// the refresh rates of one size, highest first: [{ value: <mode string>, label: "120 Hz" }];
// two that round alike show two decimals
function rateOptions(modes, width, height, current) {
  const all = (modes || []).slice()
  // a mode the monitor doesn't list (a custom one): it is the one in use, so it is offered too
  const now = current ? parseMode(current) : null
  if (now && !all.some(s => {
    const m = parseMode(s)
    return m && m.width === now.width && m.height === now.height && Math.abs(m.refresh - now.refresh) <= 0.5
  })) all.push(current)
  const list = all.map(s => ({ s: s, m: parseMode(s) }))
    .filter(x => x.m && x.m.width === width && x.m.height === height)
    .sort((a, b) => b.m.refresh - a.m.refresh)
  const round = list.map(x => Math.round(x.m.refresh))
  return list.map((x, i) => ({
    value: x.s,
    label: (round.indexOf(round[i]) !== round.lastIndexOf(round[i]) ? x.m.refresh.toFixed(2) : String(round[i])) + " Hz"
  }))
}

// the scales offered: 100 125 150 200 % (those that divide the mode), and the current one
// when it is another; [{ value, label: "125%" }]
var SCALE_CHOICES = [1, 1.25, 1.5, 2]

function scaleOptions(width, height, current) {
  const list = SCALE_CHOICES.filter(s => !scaleError(width, height, s))
  if (current && !list.some(s => Math.abs(s - current) < 1e-4)) list.push(current)
  list.sort((a, b) => a - b)
  return list.map(s => ({ value: s, label: Math.round(s * 100) + "%" }))
}

// the closest scale of `available` (the daemon's list, else SCALE_CHOICES) that divides a
// new mode, for a mode change that would leave the scale unusable
function fitScale(width, height, scale, available) {
  if (!scaleError(width, height, scale)) return scale
  const list = (available && available.length ? available : SCALE_CHOICES).concat(SCALE_CHOICES, [1])
    .filter(s => !scaleError(width, height, s))
    .sort((a, b) => Math.abs(a - scale) - Math.abs(b - scale))
  return list.length ? list[0] : 1
}

// draft[i] with `change` ({ mode | scale | transform | enabled }), the monitors past its
// right and bottom edges moved by the change of size (as `apply` does); a new array
function changeOutput(draft, i, change) {
  const out = clone(draft)
  const o = out[i]
  const before = clone(o)
  if (change.mode !== undefined) {
    const m = parseMode(change.mode)
    if (m) {
      o.mode = change.mode
      o.width = m.width
      o.height = m.height
      o.refresh = m.refresh
      o.scale = fitScale(m.width, m.height, o.scale, o.scales)
    }
  }
  if (change.scale !== undefined) o.scale = Number(change.scale)
  if (change.transform !== undefined) o.transform = Number(change.transform)
  if (change.enabled !== undefined) o.enabled = !!change.enabled
  push(out, before, o, [])
  // a monitor turned on goes next to the others, at the right of the group
  if (before.enabled === false && o.enabled) {
    const rest = out.filter((x, j) => j !== i && x.enabled !== false).map(rectOf)
    if (rest.length) {
      const right = rest.reduce((a, r) => r.x + r.w > a.x + a.w ? r : a)
      o.x = right.x + right.w
      o.y = right.y
    }
  }
  return out
}

// where draft[i] goes when dropped at (x, y) (logical px): the nearest place against an
// edge of another monitor that is on, overlapping none and leaving no monitor apart; along
// that edge it snaps to the neighbour's ends and centre within `snap` px. null: nowhere
// (the caller puts it back). Alone: (x, y) rounded
function snapPosition(draft, i, x, y, snap) {
  const me = draft[i]
  const others = draft.filter((o, j) => j !== i && o.enabled !== false)
  if (!others.length || me.enabled === false) return { x: Math.round(x), y: Math.round(y) }
  const r = rectOf(Object.assign({}, me, { x: 0, y: 0 }))
  const along = (want, start, len, mine) => {
    const lo = start - mine + 1
    const hi = start + len - 1
    let v = Math.round(Math.max(lo, Math.min(hi, want)))
    let best = snap + 1
    for (const s of [start, start + len - mine, start + Math.round((len - mine) / 2)])
      if (Math.abs(want - s) <= snap && Math.abs(want - s) < best) {
        best = Math.abs(want - s)
        v = s
      }
    return v
  }
  const places = []
  for (const o of others) {
    const b = rectOf(o)
    places.push({ x: b.x - r.w, y: along(y, b.y, b.h, r.h) })
    places.push({ x: b.x + b.w, y: along(y, b.y, b.h, r.h) })
    places.push({ x: along(x, b.x, b.w, r.w), y: b.y - r.h })
    places.push({ x: along(x, b.x, b.w, r.w), y: b.y + b.h })
  }
  const fits = places.filter(p => {
    const test = draft.map((o, j) => j === i ? Object.assign({}, o, p) : o)
    return !layoutErrors(test).length
  })
  if (!fits.length) return null
  fits.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
  return fits[0]
}

// what to show of the draft in a w × h box with `pad` around: { scale, ox, oy } so that a
// logical point (x, y) is at (ox + x × scale, oy + y × scale). Only monitors that are on
function fitView(draft, w, h, pad) {
  const rects = draft.filter(o => o.enabled !== false).map(rectOf)
  if (!rects.length || w <= 2 * pad || h <= 2 * pad) return { scale: 0, ox: 0, oy: 0 }
  const x0 = Math.min(...rects.map(r => r.x))
  const y0 = Math.min(...rects.map(r => r.y))
  const x1 = Math.max(...rects.map(r => r.x + r.w))
  const y1 = Math.max(...rects.map(r => r.y + r.h))
  const scale = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0))
  return { scale: scale, ox: (w - (x1 - x0) * scale) / 2 - x0 * scale, oy: (h - (y1 - y0) * scale) / 2 - y0 * scale }
}

// the draft as `nagi monitor apply`'s JSON argument: every monitor, a monitor that is off
// only { monitor, enabled: false }; the mode only when it isn't the live one (a monitor
// that lists no modes, as a nested Wayland output, keeps its own)
function applyJson(draft, live) {
  const same = (a, b) => a && b && a.width === b.width && a.height === b.height && Math.abs(a.refresh - b.refresh) <= 0.5
  return JSON.stringify({
    outputs: draft.map(o => {
      if (o.enabled === false) return { monitor: o.name, enabled: false }
      const was = (live || []).find(l => l.name === o.name)
      const c = { monitor: o.name }
      if (!was || !same(o, was) || was.enabled === false) c.mode = o.mode
      return Object.assign(c, { x: o.x, y: o.y, scale: o.scale, transform: o.transform, enabled: true })
    })
  })
}

// the draft differs from the live layout (what Apply would change)
function draftChanged(draft, live) {
  const pick = d => d.map(o => o.enabled === false ? [o.name, false]
    : [o.name, true, o.width, o.height, Math.round(o.refresh * 100), o.x, o.y, o.scale, o.transform])
  return JSON.stringify(pick(draft)) !== JSON.stringify(pick(live))
}

// ── backups ─────────────────────────────────────────────────────────────

var BACKUP_DAYS = 14
var BACKUP_NAME = /^(.+)\.(\d{4}-\d{2}-\d{2})\.json$/

// the files of the backup folder → the ones to delete: <name>.<YYYY-MM-DD>.json older than
// `days` days before `today` (YYYY-MM-DD), never the newest of a profile; other names: kept
function staleBackups(files, today, days) {
  const limit = Date.parse(today + "T00:00:00Z") - (days === undefined ? BACKUP_DAYS : days) * 86400000
  const newest = {}
  const parsed = []
  for (const f of files) {
    const m = BACKUP_NAME.exec(f)
    if (!m || isNaN(Date.parse(m[2] + "T00:00:00Z"))) continue
    parsed.push({ file: f, name: m[1], day: m[2] })
    if (!newest[m[1]] || m[2] > newest[m[1]]) newest[m[1]] = m[2]
  }
  return parsed.filter(p => p.day !== newest[p.name] && Date.parse(p.day + "T00:00:00Z") < limit)
    .map(p => p.file).sort()
}

// ── the main display (task 41b) ─────────────────────────────────────────

// how settings.json `displays.primary` names a monitor: by make, model and serial (Hyprland's
// description, as a workspace rule takes it), never by port; an output without a description
// (headless) by its port, as identity() does
function primarySelector(m) {
  const d = String(m && m.description || "").trim()
  return d !== "" ? "desc:" + d : String(m && m.name || "")
}

// the monitor of `monitors` (hyprctl's) that a selector names, or null
function primaryOf(monitors, selector) {
  const s = String(selector || "")
  if (s === "") return null
  return monitors.find(m => primarySelector(m) === s) || null
}

// The monitors something can go to, lowest id first: the ones on and not a closed panel (all
// the ones on when that leaves none); lit_monitors() in default/hypr/displays.lua.
//   monitors   the ones on: [{ id, name, description, mirror }]
//   closed     the lid is closed; internal: a port that counts as a built-in panel (nested tests)
function litMonitors(monitors, closed, internal) {
  const on = monitors.filter(m => !m.mirror)
  const lit = on.filter(m => !(closed && (/^(eDP|LVDS|DSI)/.test(m.name) || (internal && m.name === internal))))
  return (lit.length ? lit : on).slice().sort((a, b) => a.id - b.id)
}

// The port Nagi's things go to: the main display while it is lit, else the next monitor on; the
// same choice as main_display() in default/hypr/displays.lua. "": no monitor
function mainPort(monitors, selector, closed, internal) {
  const list = litMonitors(monitors, closed, internal)
  const m = primaryOf(list, selector) || list[0]
  return m ? m.name : ""
}

// The port a workspace goes to now, from its choice (Values.workspaceChoices): targets() in
// default/hypr/displays.lua. "": nowhere of its own (no choice, or no main display set)
function workspacePort(monitors, choice, primary, closed, internal) {
  const role = choice === "main" || choice === "second"
  if (!choice || (role && !primary)) return ""
  const list = litMonitors(monitors, closed, internal)
  const main = mainPort(monitors, primary, closed, internal)
  const m = choice === "main" ? null : choice === "second" ? list.find(x => x.name !== main) : primaryOf(list, choice)
  return m ? m.name : main
}
