// The alt-tab cycle, pure (no Qt globals, no imports; tests/windows/). A session:
//   { items: [addresses, MRU, frozen at open], index, filter: { workspace, app } }
// The order doesn't change while open; windows that close drop out.

// windows (MRU order, most recent first) → the ones the filter keeps.
// filter: { workspace: target or "", app: appId or "" }; homeOf(w) → w's workspace target
function candidates(mru, filter, homeOf) {
  const f = filter || {}
  return (mru || []).filter(w => (!f.workspace || homeOf(w) === f.workspace) && (!f.app || w.appId === f.app))
}

// A session over `list`, or null when it is empty. It starts on the second window of the
// order when the first is the focused one (`active`), else on the first (nothing focused,
// or the focused window is filtered out). reverse: starts on the last one.
function open(list, active, filter, reverse) {
  const items = (list || []).map(w => w.address)
  if (items.length === 0) return null
  const start = items[0] === active && items.length > 1 ? 1 : 0
  return { items: items, index: reverse ? items.length - 1 : start, filter: filter || {} }
}

// step +1 (next) or -1 (prev), wrapping
function step(session, delta) {
  if (!session) return null
  const n = session.items.length
  return Object.assign({}, session, { index: ((session.index + delta) % n + n) % n })
}

function selected(session) {
  return session ? session.items[session.index] : ""
}

// the session without the windows that are gone: the selection stays on its window, or
// moves to the one that took its place; null when none is left
function sync(session, live) {
  if (!session) return null
  const set = {}
  for (const a of live || []) set[a] = true
  const items = session.items.filter(a => set[a])
  if (items.length === session.items.length) return session
  if (items.length === 0) return null
  const before = session.items.slice(0, session.index).filter(a => set[a]).length
  return Object.assign({}, session, { items: items, index: before % items.length })
}

// the selection put on `index` (the pointer); out of range: unchanged
function select(session, index) {
  if (!session || index < 0 || index >= session.items.length || index === session.index) return session
  return Object.assign({}, session, { index: index })
}

// The view's single row of `n` cells in `avail` px. m: { width, height, minWidth, gap }:
// the cell's full size, the narrowest it shrinks to, the gap between cells. Cells shrink
// together, keeping their proportion; still too wide at minWidth: the row scrolls, its
// cells sized so that half of one shows past the whole ones (there is more that way).
// → { width, height (a cell), content (the row), view (what shows of it) }
function strip(n, avail, m) {
  if (!(n > 0)) return { width: 0, height: 0, content: 0, view: 0 }
  const fit = Math.floor((avail - (n - 1) * m.gap) / n)
  const min = Math.min(m.minWidth, m.width)
  let width = Math.min(m.width, fit)
  if (fit < min) {
    const whole = Math.max(0, Math.floor((avail - min / 2) / (min + m.gap)))
    width = Math.max(min, Math.min(m.width, Math.floor((avail - whole * m.gap) / (whole + 0.5))))
  }
  const content = n * width + (n - 1) * m.gap
  return { width: width, height: Math.round(width * m.height / m.width), content: content, view: Math.max(0, Math.min(content, avail)) }
}

// the row's scroll offset that shows cell `index` whole, moving as little as it can from
// `offset`; s: what strip() returned
function scrollFor(index, offset, s, gap) {
  const start = index * (s.width + gap)
  let o = offset
  if (start + s.width > o + s.view) o = start + s.width - s.view
  if (start < o) o = start
  return Math.max(0, Math.min(o, s.content - s.view))
}

// Releasing ALT also reaches the shell from Hyprland (`nagi alttab release`, written when its
// watch sees the left ALT up), a process of its own: on a quick tap it can arrive before the one that opens.
// A release with alt-tab closed is remembered unless it is the echo of a close just made
// (`echo` ms); an open within `slack` ms of a remembered one commits at once.
function releaseIsStray(now, closedAt, echo) {
  return !(closedAt > 0 && now - closedAt < echo)
}

function releasedAlready(now, strayAt, slack) {
  return strayAt > 0 && now - strayAt <= slack
}
