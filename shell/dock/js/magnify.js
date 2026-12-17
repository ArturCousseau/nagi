// The dock's magnification (dock.json `magnify`): a wave that grows the item under the
// pointer to `peak` and its neighbours less, by their distance to the pointer. Plain JS
// with no Qt globals: DockRow / Dock.qml hand plain data in; tests/dock/magnify.test.mjs
// runs it in Node.
//
// The row is a list of slots, left to right:
//   { kind: "item" | "divider", width, gap, top, bottom }
//   width    resting width (logical px)
//   gap      the space before it (0 for the first): dock.gap inside a section,
//            dock.dividerGap around a divider
//   top, bottom   items: the drawn art's top and bottom at rest, in the icon row's
//            coordinates (y down, 0 = the top of the icon row): an icon 0 / 36 (its badge
//            reaches higher: -dock.badgeOffset), a minimized tile -1 / 37. Grown, the art
//            keeps its bottom and its centre: it grows up and out to both sides
// Items grow in width (the row lays them out wider: the gaps stay, dividers keep their
// width and move along); dividers never grow.
//
// Distances are measured from each item's RESTING centre to the pointer read in the
// resting row (pointerInRow): nothing the wave moves feeds back into what it reads, so the
// row can't chase itself (a pointer resting on a steep part of the wave would otherwise
// make it shake by a pixel forever).

var MIN_SCALE = 1
var MAX_SCALE = 3

// dock.json `magnify` → { on, error }: false unless true
function normalizeOn(v) {
  if (v === undefined || v === null) return { on: false, error: "" }
  if (typeof v === "boolean") return { on: v, error: "" }
  return { on: false, error: "magnify is not true or false" }
}

// dock.json `magnifyScale` → { scale, error }: a number from MIN_SCALE to MAX_SCALE, else
// `fallback` (the theme's dock.magnifyScale)
function normalizeScale(v, fallback) {
  if (v === undefined || v === null) return { scale: fallback, error: "" }
  if (typeof v === "number" && isFinite(v) && v >= MIN_SCALE && v <= MAX_SCALE) return { scale: v, error: "" }
  return { scale: fallback, error: "magnifyScale is not a number from " + MIN_SCALE + " to " + MAX_SCALE }
}

// How much an item `d` px from the pointer grows, 0..1: a raised cosine, 1 on the pointer,
// 0 from `range` on. Flat at both ends (no jump where the wave starts or ends).
function weight(d, range) {
  if (!(range > 0)) return 0
  const t = Math.abs(Number(d)) / range
  if (!(t < 1)) return 0
  return 0.5 * (1 + Math.cos(Math.PI * t))
}

// The pointer's x (in the dock window) → its x in the resting row: what the wave reads.
// `cardWidth` is the card's RESTING width (centred in the window on a whole px, as Dock.qml
// places it), `paddingX` the row's inset in the card. Nothing the wave changes is in it.
function pointerInRow(windowX, windowWidth, cardWidth, paddingX) {
  return Number(windowX) - Math.round((Number(windowWidth) - Number(cardWidth)) / 2) - Number(paddingX)
}

// the slots' resting centres (dividers included), in row coordinates
function restCenters(slots) {
  const out = []
  let x = 0
  for (const s of slots || []) {
    x += Number(s.gap) || 0
    out.push(x + (Number(s.width) || 0) / 2)
    x += Number(s.width) || 0
  }
  return out
}

// the resting row's width
function restWidth(slots) {
  let x = 0
  for (const s of slots || []) x += (Number(s.gap) || 0) + (Number(s.width) || 0)
  return x
}

// One slot's scale. o = { peak, range, presence }: presence 0..1 is how much of the wave
// shows (it grows in when the pointer comes onto the dock and shrinks back when it leaves)
function scaleAt(pointer, center, o) {
  const peak = Math.max(MIN_SCALE, Number(o.peak) || MIN_SCALE)
  const presence = Math.min(1, Math.max(0, Number(o.presence) || 0))
  if (presence === 0 || peak === 1 || !isFinite(pointer)) return 1
  return 1 + (peak - 1) * presence * weight(pointer - center, Number(o.range))
}

// The row with the wave at `pointer` (row coordinates, from pointerInRow):
//   { slots: [{ x, width, scale, center }], items: [the item slots only, in order],
//     width, restWidth }
// x / center in the magnified row, from its left edge (the row starts at 0).
function layout(slots, pointer, o) {
  const centers = restCenters(slots)
  const out = { slots: [], items: [], width: 0, restWidth: restWidth(slots) }
  let x = 0
  for (let i = 0; i < (slots || []).length; i++) {
    const s = slots[i]
    const scale = s.kind === "item" ? scaleAt(pointer, centers[i], o) : 1
    x += Number(s.gap) || 0
    const w = (Number(s.width) || 0) * scale
    const r = { x: x, width: w, scale: scale, center: x + w / 2 }
    out.slots.push(r)
    if (s.kind === "item") out.items.push(r)
    x += w
  }
  out.width = x
  return out
}

// an item's art top at `scale` (it keeps its bottom): negative is above the icon row
function artTop(slot, scale) {
  const bottom = Number(slot.bottom) || 0
  const top = Number(slot.top) || 0
  return bottom - (bottom - top) * scale
}

// How far above the card the tallest art can reach at `peak`, rounded up to an even number
// (whole physical px at scale 1.5): the dock window's headroom. `arts` = the kinds of art
// the row can hold ([{ top, bottom }]: an icon with its badge, a minimized tile), so the
// window doesn't change height when an item comes or goes. `paddingTop` = the card's
// padding above the icon row (art lower than that stays inside the card).
function headroom(arts, peak, paddingTop) {
  let top = 0
  for (const a of arts || []) top = Math.min(top, artTop(a, Math.max(MIN_SCALE, Number(peak) || MIN_SCALE)))
  const above = Math.max(0, -top - (Number(paddingTop) || 0))
  return Math.max(0, Math.ceil(above / 2 - 1e-9) * 2)
}

// The part of the grown row that sticks out above the card: { x, width, top } in row
// coordinates (top < -paddingTop), the span of the items whose art reaches above the card,
// or null. The window's input mask takes it with the card; the rest above the card lets
// clicks through.
function artRect(slots, lay, paddingTop) {
  let left = Infinity, right = -Infinity, top = Infinity
  const limit = -(Number(paddingTop) || 0)
  for (let i = 0; i < (slots || []).length; i++) {
    const s = slots[i]
    if (s.kind !== "item") continue
    const r = lay.slots[i]
    const t = artTop(s, r.scale)
    if (!(t < limit)) continue
    left = Math.min(left, r.x)
    right = Math.max(right, r.x + r.width)
    top = Math.min(top, t)
  }
  if (!(right > left)) return null
  return { x: left, width: right - left, top: top }
}

// Adapted from a third-party dock (MIT License, Copyright (c) 2026 thepathless; see
// THIRD_PARTY.md): the decay step below (`follow`) and its 1..50 ms clamp.

// The damped pointer: one step from `value` toward `target` after `dt` ms, with a time
// constant `tau` ms (0: on the target). Stepped per pointer event, not per frame: nothing
// runs while the pointer rests. dt is held to 1..50 ms (a first event after a pause moves
// at most a 50 ms step).
function follow(value, target, dt, tau) {
  if (!(tau > 0) || !isFinite(value)) return target
  const step = Math.min(50, Math.max(1, Number(dt) || 0))
  return value + (target - value) * (1 - Math.exp(-step / tau))
}
