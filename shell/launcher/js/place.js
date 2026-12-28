// Where the launcher's window is (47b): centred, or where SUPER + left button dragged it. All in
// logical pixels; screen is { x, y, width, height }, size { width, height }. Plain JS, no Qt
// globals, no imports.

// whole on its screen; a screen smaller than the window: from its top left corner
function clamp(at, size, screen) {
  return { x: Math.max(0, Math.min(screen.width - size.width, Math.round(at.x))),
           y: Math.max(0, Math.min(screen.height - size.height, Math.round(at.y))) }
}

// Hyprland's event: "nagi-launcher-drag,<start|move|end>,<x>,<y>" (the pointer, all monitors) → { what, x, y } or null
function parse(data) {
  const m = /^nagi-launcher-drag,(start|move|end),(-?\d+),(-?\d+)$/.exec(String(data))
  return m ? { what: m[1], x: Number(m[2]), y: Number(m[3]) } : null
}

// a key's: "nagi-launcher,<open|close|toggle>,<ext[/cmd]>" → { action, key } or null
function key(data) {
  const m = /^nagi-launcher,(open|close|toggle),([a-z0-9/-]*)$/.exec(String(data))
  return m ? { action: m[1], key: m[2] } : null
}

// a drag that starts with the pointer on a window at `at` (its place on the screen)
function grab(pointer, at) {
  return { dx: pointer.x - at.x, dy: pointer.y - at.y }
}

// is it somewhere else than the centre? at: its place on this monitor (undefined: never moved)
function moved(at, centre) {
  return !!at && (at.x !== centre.x || at.y !== centre.y)
}

function follow(held, pointer, size, screen) {
  return clamp({ x: pointer.x - held.dx, y: pointer.y - held.dy }, size, screen)
}

// the second press of a double click: soon after the first, in the same place
function isDouble(last, now, interval) {
  return last !== null && now.time - last.time <= interval && Math.abs(now.x - last.x) <= 6 && Math.abs(now.y - last.y) <= 6
}
