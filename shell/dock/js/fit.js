// The dock never grows past the screen (task 37a): how big the icons are and what goes
// into the "⋯" item. Plain JS, no Qt globals, no imports (tests/dock/fit.test.mjs).
//
// counts: { pinned, open, minimized, folders }
// o: { available  the width the card's items may take (the screen less the margins and the
//                 card's padding); 0 or less = no limit (no screen yet)
//      size, minSize   dock.iconSize and dock.minIconSize
//      gap, dividerGap, dividerWidth, thumbWidth (at `size`)
//      magnify, peak, range }
// → { size, hidden: { pinned, open, minimized } (how many of each go into "⋯"), overflow }
//
// First the icons shrink, a logical px at a time (minimized tiles with them), down to
// minSize. Still too wide: at minSize, with the "⋯" item at the end of the open apps,
// items go into it one at a time: unpinned open apps from the last, then minimized
// windows from the oldest, then pinned apps from the last. Folders always stay.

function thumbAt(size, o) {
  return Math.round(o.thumbWidth * size / o.size)
}

// how much wider the card can get under the magnification: the widest the wave makes a row
// of items `size` wide, wherever the pointer is
function growth(size, o) {
  if (!o.magnify || !(o.peak > 1) || !(o.range > 0)) return 0
  const pitch = size + o.gap
  const n = Math.ceil(o.range / pitch) + 1
  let most = 0
  for (let step = 0; step <= 20; step++) {
    const offset = pitch / 2 * step / 20
    let sum = 0
    for (let k = -n; k <= n; k++) {
      const t = Math.abs(offset + k * pitch) / o.range
      if (t < 1) sum += 0.5 * (1 + Math.cos(Math.PI * t))
    }
    most = Math.max(most, sum * (o.peak - 1) * size)
  }
  return Math.ceil(most)
}

// the items' width at rest, as DockRow lays them out: apps (pinned + open, one section),
// minimized, folders; a divider with dividerGap each side between sections that show
function rowWidth(size, apps, minimized, folders, o) {
  const sections = [[apps, size], [minimized, thumbAt(size, o)], [folders, size]].filter(s => s[0] > 0)
  let w = 0
  for (const s of sections) w += s[0] * s[1] + (s[0] - 1) * o.gap
  if (sections.length > 1) w += (sections.length - 1) * (2 * o.dividerGap + o.dividerWidth)
  return w
}

function fit(counts, o) {
  const c = {
    pinned: counts.pinned || 0, open: counts.open || 0,
    minimized: counts.minimized || 0, folders: counts.folders || 0
  }
  const none = { pinned: 0, open: 0, minimized: 0 }
  const full = o.size
  if (!(o.available > 0)) return { size: full, hidden: none, overflow: false }
  const min = Math.min(o.minSize > 0 ? o.minSize : full, full)
  const width = (size, apps, minimized) => rowWidth(size, apps, minimized, c.folders, o) + growth(size, o)
  for (let size = full; size >= min; size--) {
    if (width(size, c.pinned + c.open, c.minimized) <= o.available) return { size: size, hidden: none, overflow: false }
  }
  const hidden = { pinned: 0, open: 0, minimized: 0 }
  for (const kind of ["open", "minimized", "pinned"]) {
    while (hidden[kind] < c[kind]) {
      hidden[kind]++
      const apps = c.pinned - hidden.pinned + c.open - hidden.open + 1
      if (width(min, apps, c.minimized - hidden.minimized) <= o.available) return { size: min, hidden: hidden, overflow: true }
    }
  }
  // not even the folders and "⋯" fit: everything that can go is in it
  const any = hidden.pinned + hidden.open + hidden.minimized > 0
  return { size: min, hidden: hidden, overflow: any }
}
