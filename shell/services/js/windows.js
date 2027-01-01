// Minimize and restore, pure: which windows are minimized and in what order, where focus
// goes when one leaves, where one comes back to, the state file, and the Lua sent to
// Hyprland. Plain JS with no Qt globals: shell/services/Windows.qml hands plain data in;
// tests/services/windows.test.mjs runs it in Node.
//
// Hyprland has no minimize: a minimized window is parked on the special workspace
// MINIMIZED. A window: { address, workspace (name), workspaceId, focusedAt }
//   workspace    Hyprland's workspace name ("1", "web", "special:minimized")
//   focusedAt    a counter, higher = focused more recently (0 = never seen focused)
// Origins: address → { workspace (a target, see workspaceTarget), at (ms when minimized) }

var MINIMIZED = "special:minimized"

// windows the shell never lists (alt-tab, overview, dock): the capture's camera window
function isAuxiliary(appId) {
  return appId === "nagi-camera"
}

function isMinimized(w) {
  return !!w && w.workspace === MINIMIZED
}

// What a move or focus dispatch takes for a workspace: its id when it is a normal one
// (> 0), "special:…" as is, else "name:<name>" (named workspaces have negative ids).
// "" when there is nothing to go on.
function workspaceTarget(name, id) {
  const n = name === null || name === undefined ? "" : String(name)
  if (n.indexOf("special:") === 0) return n
  const i = Number(id)
  if (Number.isInteger(i) && i > 0) return String(i)
  if (/^[1-9][0-9]*$/.test(n)) return n
  return n ? "name:" + n : ""
}

// the minimized windows, oldest first: by the time they were minimized; windows with no
// origin (minimized before a Hyprland restart, or by another program) come first, in
// the order given
function minimizedList(windows, origins) {
  const o = origins || {}
  const list = toArray(windows).filter(isMinimized)
  const at = w => (o[w.address] && Number(o[w.address].at)) || 0
  return list.map((w, i) => ({ w: w, i: i })).sort((a, b) => at(a.w) - at(b.w) || a.i - b.i).map(x => x.w)
}

// the window restoreLast() brings back: the newest minimized one, or null
function lastMinimized(windows, origins) {
  const l = minimizedList(windows, origins)
  return l.length > 0 ? l[l.length - 1] : null
}

// Where focus goes when `address` leaves workspace `workspace` (minimized while it had
// focus): the most recently focused window still on that workspace, else any window of
// it, else "" (nothing: Hyprland leaves the workspace without a focused window). Never a
// window on another workspace: that would look like a workspace jump.
function handoffTarget(windows, address, workspace) {
  let best = null
  for (const w of toArray(windows)) {
    if (!w || w.address === address || isMinimized(w) || w.workspace !== workspace) continue
    if (best === null || (w.focusedAt || 0) > (best.focusedAt || 0)) best = w
  }
  return best ? best.address : ""
}

// Where a restored window goes: its origin when restoreTo is "origin" and the origin is
// known, else the current workspace (also restoreTo "current"). `where` from the caller
// ("origin" | "current" | "") wins over restoreTo when set.
function restoreTarget(origin, current, restoreTo, where) {
  const mode = where === "origin" || where === "current" ? where : restoreTo === "current" ? "current" : "origin"
  const o = origin && origin.workspace ? String(origin.workspace) : ""
  if (mode === "origin" && o && o !== MINIMIZED) return o
  return current || ""
}

// origins without the windows that are gone (live: the addresses Hyprland lists)
function prune(origins, live) {
  const keep = {}
  const set = {}
  for (const a of toArray(live)) set[a] = true
  let changed = false
  for (const a in origins || {}) {
    if (set[a]) keep[a] = origins[a]
    else changed = true
  }
  return { origins: keep, changed: changed }
}

// the state file's text → origins ({} for missing, broken or foreign text; error set
// when it was not valid)
function parseState(text) {
  if (text === null || text === undefined || String(text).trim() === "") return { origins: {}, error: "" }
  let v
  try {
    v = JSON.parse(text)
  } catch (e) {
    return { origins: {}, error: e.message }
  }
  if (!v || typeof v !== "object" || !v.windows || typeof v.windows !== "object" || Array.isArray(v.windows))
    return { origins: {}, error: "no \"windows\" object" }
  const out = {}
  for (const a in v.windows) {
    const o = v.windows[a]
    if (!/^0x[0-9a-fA-F]+$/.test(a) || !o || typeof o.workspace !== "string" || o.workspace === "") continue
    out[a] = { workspace: o.workspace, at: Number(o.at) || 0 }
  }
  return { origins: out, error: "" }
}

function stateText(origins) {
  return JSON.stringify({ version: 1, windows: origins || {} }, null, 1) + "\n"
}

// a Lua string literal's inside ("…" quotes around it are the caller's)
function luaString(s) {
  return String(s).replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/\n/g, "\\n").replace(/\r/g, "\\r")
}

// Lua for Hyprland: run `body` with cursor.no_warps on, then put the user's value
// back. Focus dispatches warp the pointer to the window otherwise; the dispatches run
// synchronously inside the chunk, so the old value is back before anything is drawn.
function withoutWarp(body) {
  return "local nagi_nw = hl.get_config(\"cursor.no_warps\")\n"
    + "hl.config({ cursor = { no_warps = true } })\n"
    + body
    + "hl.config({ cursor = { no_warps = nagi_nw } })\n"
}

// The tag that fades a window out while it is being minimized: the Hyprland config has a
// window rule `{ match = { tag = FADE_TAG }, opacity = "0 override" }` (default/hypr/
// looknfeel.lua, dev/nested/hyprland.lua), and Hyprland animates the opacity change with its
// `fade` leaf. Taking the tag off gives the window back whatever opacity the user's rules
// say (a set_prop opacity can't be undone). Without the rule the tag does
// nothing: the window stays as it is until the move.
var FADE_TAG = "nagi-minimizing"

function tagLua(address, sign) {
  return "hl.dispatch(hl.dsp.window.tag({ window = \"address:" + luaString(address)
    + "\", tag = \"" + sign + FADE_TAG + "\" }))\n"
}

// the effect a minimize or restore runs: "fade" with a time > 0, else "none" (the
// minimizeAnimation setting, a time from the theme; motion off = 0)
function effect(animation, ms) {
  const n = Math.round(Number(ms))
  return animation === "fade" && Number.isFinite(n) && n > 0 ? { kind: "fade", ms: n } : { kind: "none", ms: 0 }
}

// the Lua that minimizes `address`: a silent move to MINIMIZED, then (when it had focus)
// focus to `handoff` on its workspace, in the same chunk (no frame in between).
// fadeMs > 0 (and Hyprland's animations on, checked inside): the window takes FADE_TAG and
// focus goes to `handoff` at once; after fadeMs a Hyprland timer moves it and takes the tag
// off (only if the window still exists). Animations off: the plain move, no wait.
function minimizeLua(address, handoff, fadeMs) {
  const a = luaString(address)
  const move = "hl.dispatch(hl.dsp.window.move({ window = \"address:" + a
    + "\", workspace = \"" + MINIMIZED + "\", follow = false }))\n"
  const focus = handoff ? "hl.dispatch(hl.dsp.focus({ window = \"address:" + luaString(handoff) + "\" }))\n" : ""
  const ms = Math.round(Number(fadeMs))
  if (!(ms > 0)) return withoutWarp(move + focus)
  return withoutWarp(
    "local function nagi_park()\n"
    + "  if not hl.get_window(\"address:" + a + "\") then return end\n"
    + "  " + move
    + "  " + tagLua(address, "-")
    + "end\n"
    + "if hl.get_config(\"animations.enabled\") then\n"
    + "  " + tagLua(address, "+")
    + "  nagi_fades = nagi_fades or {}\n"
    + "  nagi_fades[\"" + a + "\"] = hl.timer(nagi_park, { timeout = " + ms + ", type = \"oneshot\" })\n"
    + "else\n"
    + "  nagi_park()\n"
    + "end\n"
    + focus)
}

// the Lua that restores `address` to workspace `target` (a workspaceTarget) and focuses
// it there: Hyprland switches to that workspace; the pointer stays where it is. FADE_TAG
// comes off first (a fade cut short leaves none behind). Hyprland animates the window in
// with its windowsIn / fadeIn leaves; noAnimMs > 0 (minimizeAnimation none) sets the
// window's no_anim for the move and takes it off after that long (taken off in the same
// chunk, the animation still runs).
// pointer: see followLua
function restoreLua(address, target, noAnimMs, pointer) {
  const a = luaString(address)
  const ms = Math.round(Number(noAnimMs))
  const noAnim = v => "hl.dispatch(hl.dsp.window.set_prop({ window = \"address:" + a
    + "\", prop = \"no_anim\", value = \"" + v + "\" }))\n"
  let body = tagLua(address, "-")
  if (ms > 0) body += noAnim("1")
  body += "hl.dispatch(hl.dsp.window.move({ window = \"address:" + a
    + "\", workspace = \"" + luaString(target) + "\", follow = false }))\n"
    + "hl.dispatch(hl.dsp.focus({ window = \"address:" + a + "\" }))\n"
  if (pointer) body += followLua(address)
  if (ms > 0)
    body += "nagi_fades = nagi_fades or {}\n"
      + "nagi_fades[\"" + a + ":no_anim\"] = hl.timer(function()\n"
      + "  if hl.get_window(\"address:" + a + "\") then " + noAnim("unset").trim() + " end\n"
      + "end, { timeout = " + ms + ", type = \"oneshot\" })\n"
  return withoutWarp(body)
}

// the Lua that moves `address` to workspace `target` without following it (the view and
// the pointer stay); FADE_TAG comes off, for a window that was parked
function moveLua(address, target) {
  return withoutWarp(tagLua(address, "-")
    + "hl.dispatch(hl.dsp.window.move({ window = \"address:" + luaString(address)
    + "\", workspace = \"" + luaString(target) + "\", follow = false }))\n")
}

// the Lua that puts a floating window at `r` ({ x, y, width, height }, logical, global)
function placeLua(address, r) {
  const w = "window = \"address:" + luaString(address) + "\""
  const n = v => Math.round(Number(v)) || 0
  return withoutWarp("hl.dispatch(hl.dsp.window.resize({ " + w + ", x = " + n(r.width) + ", y = " + n(r.height) + " }))\n"
    + "hl.dispatch(hl.dsp.window.move({ " + w + ", x = " + n(r.x) + ", y = " + n(r.y) + " }))\n")
}

// the Lua that focuses `address` (switching to its workspace) without moving the pointer:
// the dock's left click and the menu's window rows
function focusLua(address, pointer) {
  return withoutWarp("hl.dispatch(hl.dsp.focus({ window = \"address:" + luaString(address) + "\" }))\n"
    + (pointer ? followLua(address) : ""))
}

// the Lua that takes the pointer to the middle of `address`, only when the window is on another
// monitor than the pointer: with follow_mouse the next motion would give the focus back to what is
// under the pointer there. For a click that leads to a window (NotificationClick)
function followLua(address) {
  return "local nagi_w, nagi_m = hl.get_window(\"address:" + luaString(address) + "\"), hl.get_monitor_at_cursor()\n"
    + "if nagi_w and nagi_w.monitor and nagi_m and nagi_w.monitor.name ~= nagi_m.name then\n"
    + "  hl.dispatch(hl.dsp.cursor.move({ x = nagi_w.at.x + nagi_w.size.x // 2, y = nagi_w.at.y + nagi_w.size.y // 2 }))\n"
    + "end\n"
}

// Hyprland's `minimized>>ADDRESS,1|0` event data → { address: "0x…", minimize: bool }, or
// null when it isn't one
function parseMinimizedEvent(data) {
  const m = /^(?:0x)?([0-9a-fA-F]+),([01])$/.exec(String(data || "").trim())
  return m ? { address: "0x" + m[1], minimize: m[2] === "1" } : null
}

// "0x…" from Hyprland's addresses, with or without the prefix; "" for nothing
function normalizeAddress(a) {
  if (a === null || a === undefined) return ""
  const s = String(a).trim()
  if (s === "") return ""
  return s.indexOf("0x") === 0 ? s : "0x" + s
}

// a JS array from an array or a Qt list (anything with a length); else []
function toArray(list) {
  if (Array.isArray(list)) return list
  if (!list || typeof list !== "object" || typeof list.length !== "number") return []
  const out = []
  for (let i = 0; i < list.length; i++) out.push(list[i])
  return out
}
