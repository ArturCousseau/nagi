// Window captures, pure: when one may start, and how big to take it. Plain JS with no Qt
// globals: shell/components/thumbnails/ThumbnailGate.qml and WindowThumbnail.qml hand plain
// data in; tests/components/thumbnails.test.mjs runs it in Node.
//
// Why a gate: Hyprland 0.56 aborts when a toplevel capture starts while the window's output
// is gone (a monitor that dropped its link, or one turned off: the idle stage's DPMS off).
// Hyprland sends no event for DPMS, so the caller reads `hyprctl -j monitors all` right
// before each capture and asks here.
// A monitor: { name, disabled, dpmsStatus } (hyprctl's JSON).

// Can a capture start on `name`'s output? { ok, reason }. name "" (the window's monitor is
// unknown): every enabled monitor must be on, and there must be one.
function check(monitors, name) {
  const list = Array.isArray(monitors) ? monitors : null
  if (list === null) return { ok: false, reason: "no monitor list" }
  const n = name === null || name === undefined ? "" : String(name)
  if (n !== "") {
    const m = list.find(x => x && x.name === n)
    if (!m) return { ok: false, reason: "monitor " + n + " is gone" }
    if (m.disabled === true) return { ok: false, reason: "monitor " + n + " is disabled" }
    if (m.dpmsStatus === false) return { ok: false, reason: "monitor " + n + " is off (DPMS)" }
    return { ok: true, reason: "" }
  }
  const on = list.filter(x => x && x.disabled !== true)
  if (on.length === 0) return { ok: false, reason: "no enabled monitor" }
  const off = on.find(x => x.dpmsStatus === false)
  if (off) return { ok: false, reason: "monitor " + off.name + " is off (DPMS)" }
  return { ok: true, reason: "" }
}

// `hyprctl -j monitors all` text → the list, or null when it isn't one
function parseMonitors(text) {
  try {
    const v = JSON.parse(text)
    return Array.isArray(v) ? v : null
  } catch (e) {
    return null
  }
}

// a source of srcW × srcH fitted inside maxW × maxH, aspect kept, never scaled up; whole
// numbers, at least 1. { width, height }, or { 0, 0 } for an empty source
function fitSize(srcW, srcH, maxW, maxH) {
  const w = Number(srcW), h = Number(srcH), mw = Number(maxW), mh = Number(maxH)
  if (!(w > 0) || !(h > 0) || !(mw > 0) || !(mh > 0)) return { width: 0, height: 0 }
  const k = Math.min(1, mw / w, mh / h)
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }
}

// srcW × srcH scaled to cover boxW × boxH (both at least the box, aspect kept), never
// scaled up past the source; whole px. {0, 0} for nothing. A frame shown cropped to fill
// a box (cover) needs this size to stay sharp.
function coverSize(srcW, srcH, boxW, boxH) {
  const w = Number(srcW), h = Number(srcH), bw = Number(boxW), bh = Number(boxH)
  if (!(w > 0) || !(h > 0) || !(bw > 0) || !(bh > 0)) return { width: 0, height: 0 }
  const k = Math.min(1, Math.max(bw / w, bh / h))
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }
}

// may one more live capture start, with `count` running and at most `max`? (max ≤ 0: none)
function canStartLive(count, max) {
  return Number(max) > 0 && Number(count) < Number(max)
}

// Which of `count` thumbnails in a row may be live, with `max` live captures: the selected
// one (`index`; out of range: the first), then its neighbours, nearest first (the next one
// before the previous one). → indices, the selected first. max 0: none.
function liveAround(count, index, max) {
  const out = []
  const n = Math.max(0, Math.floor(Number(count) || 0))
  const m = Math.max(0, Math.floor(Number(max) || 0))
  if (n === 0 || m === 0) return out
  const start = index >= 0 && index < n ? index : 0
  out.push(start)
  for (let d = 1; out.length < m && (start + d < n || start - d >= 0); d++) {
    if (start + d < n) out.push(start + d)
    if (start - d >= 0 && out.length < m) out.push(start - d)
  }
  return out
}
