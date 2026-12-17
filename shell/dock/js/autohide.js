// The dock hiding on its own: whether it should show, how soon, and whether a window
// touches it. Plain JS with no Qt globals: Dock.qml hands plain data in;
// tests/dock/autohide.test.mjs runs it in Node.
//
// Modes (dock.json `autohide`):
//   off      always shown; an exclusive zone (tiled windows stop above the dock)
//   always   hidden unless the pointer is on it or at the screen's bottom edge
//   smart    shown while no window of the dock's monitor touches its place; hidden (as
//            `always`) while one does
// With `always` and `smart` there is no exclusive zone: windows use the whole screen, and
// the dock covers them while it shows.

var MODES = ["off", "always", "smart"]
var DEFAULT_MODE = "smart"

// a dock.json value → { mode, error } (error "" when the value was fine or missing)
function normalizeMode(v) {
  if (v === undefined || v === null) return { mode: DEFAULT_MODE, error: "" }
  if (MODES.indexOf(v) >= 0) return { mode: v, error: "" }
  return { mode: DEFAULT_MODE, error: "autohide is not one of " + MODES.join(", ") }
}

// What the dock should do now.
//   s.mode      off | always | smart
//   s.shown     shown now
//   s.hovered   the pointer is on the card (only while shown)
//   s.edge      the pointer is on the reveal strip at the bottom edge (only while hidden)
//   s.held      a menu, folder popover, tooltip or preview is open
//   s.overlap   a window touches the dock's place (smart)
// → { show, delay } with delay "now" | "reveal" (after motion.dockRevealDelay: a pointer
// passing by the edge doesn't pull it up) | "hide" (after motion.dockHideDelay).
// show === s.shown: nothing to do (delay "now").
function decide(s) {
  const shown = !!s.shown
  if (s.mode === "off" || s.held) return { show: true, delay: "now" }
  if (s.hovered || s.edge) return { show: true, delay: shown ? "now" : "reveal" }
  if (s.mode === "smart" && !s.overlap) return { show: true, delay: "now" }
  return { show: false, delay: shown ? "hide" : "now" }
}

// the layer's exclusive zone: the dock's height (card + margin) with `off`, else none
function exclusiveZone(mode, height) {
  return mode === "off" ? Math.max(0, Math.round(Number(height) || 0)) : 0
}

// what the dock takes from the bottom of its screen for things that float over windows
// (the OSD): while it shows over them (autohide on); with `off` the exclusive zone does it
function bottomInset(mode, shown, height) {
  return mode !== "off" && shown ? Math.max(0, Number(height) || 0) : 0
}

// `hyprctl -j monitors` and `hyprctl -j clients`, printed one after the other with a line
// "--" between them → { monitors, clients }, or null
function parseSnapshot(text) {
  const parts = String(text || "").split("\n--\n")
  if (parts.length !== 2) return null
  try {
    const monitors = JSON.parse(parts[0])
    const clients = JSON.parse(parts[1])
    if (!Array.isArray(monitors) || !Array.isArray(clients)) return null
    return { monitors: monitors, clients: clients }
  } catch (e) {
    return null
  }
}

// Does a window shown on monitor `monitorName` touch `rect` ({ x, y, width, height }, logical
// px, relative to that monitor's top-left)? The windows shown there: those of its active
// workspace and of the special workspace open on it, plus pinned ones on it; mapped, not
// hidden. Floating and fullscreen windows count like the others.
function overlaps(snapshot, monitorName, rect) {
  if (!snapshot || !rect) return false
  const mon = (snapshot.monitors || []).find(m => m && m.name === monitorName)
  if (!mon) return false
  const ws = {}
  if (mon.activeWorkspace && mon.activeWorkspace.id) ws[mon.activeWorkspace.id] = true
  if (mon.specialWorkspace && mon.specialWorkspace.id) ws[mon.specialWorkspace.id] = true
  const left = Number(mon.x) + rect.x
  const top = Number(mon.y) + rect.y
  const right = left + rect.width
  const bottom = top + rect.height
  for (const c of snapshot.clients || []) {
    if (!c || c.mapped === false || c.hidden) continue
    const onIt = c.pinned ? c.monitor === mon.id : !!(c.workspace && ws[c.workspace.id])
    if (!onIt || !Array.isArray(c.at) || !Array.isArray(c.size)) continue
    const l = c.at[0], t = c.at[1], r = l + c.size[0], b = t + c.size[1]
    if (r > left && l < right && b > top && t < bottom) return true
  }
  return false
}
