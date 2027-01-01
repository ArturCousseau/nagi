// The settings window's pure parts: the sidebar, a page's path, search over every row, what a
// row's control does with the keyboard, and the `nagi` line each row stands for. Plain JS,
// no Qt globals, no imports (tests/settings/nav.test.mjs). Pages come checked (pages.js).

function byId(pages, id) {
  for (const p of pages) if (p.id === id) return p
  return null
}

// the sidebar: the pages with no parent, in their order
function topLevel(pages) {
  return pages.filter(p => !p.parent)
}

// the sidebar by group: [{ id, title, pages }], `groups` in order (pages.js GROUPS), the empty
// ones left out. Pages come sorted, so their order here is topLevel's
function sidebar(pages, groups) {
  const top = topLevel(pages)
  return groups.map(g => ({ id: g.id, title: g.title, pages: top.filter(p => p.group === g.id) }))
    .filter(g => g.pages.length > 0)
}

// the page and its parents, outermost first ([] for an unknown id); a loop stops at a page
// already seen
function pathOf(pages, id) {
  const out = []
  let p = byId(pages, id)
  while (p && out.indexOf(p) < 0) {
    out.unshift(p)
    p = p.parent ? byId(pages, p.parent) : null
  }
  return out
}

// the sidebar item a page sits under (its outermost parent), or ""
function rootOf(pages, id) {
  const path = pathOf(pages, id)
  return path.length ? path[0].id : ""
}

// what `nagi settings get|set` calls a row: its key, or <page>.<row>
function rowName(page, row) {
  return row.key || page.id + "." + row.id
}

// one word of a shown command: quoted when empty or when it has spaces or quotes
function quote(s) {
  const t = String(s)
  return t === "" || /[\s"'\\]/.test(t) ? "'" + t.replace(/'/g, "'\\''") + "'" : t
}

// the `nagi` line a row stands for (shown in the page's corner while it is hovered or
// focused); value: the row's current value as `set` takes it
function rowCommand(page, row, value) {
  if (!page || !row) return ""
  // no value yet (unset, or still being read): reading it, never an empty word
  const none = value === undefined || value === null || (value === "" && !row.allowEmpty && !(row.options || []).some(o => o.value === ""))
  if (["toggle", "select", "slider", "text", "folder"].indexOf(row.type) >= 0 && none) return "nagi settings get " + rowName(page, row)
  if (["toggle", "select", "slider", "text", "folder"].indexOf(row.type) >= 0)
    return "nagi settings set " + rowName(page, row) + " " + quote(value)
  if (row.type === "link") return row.page ? "nagi settings open " + row.page : row.command
  if (row.type === "button" && row.prompt)
    return row.command.replace("{value}", "<" + row.prompt.placeholder.toLowerCase() + ">")
  if (row.type === "button" || row.type === "keys") return row.command
  if (row.type === "info") return row.command || "nagi settings get " + row.key
  return ""
}

// the page's own line, shown when no row is hovered
function pageCommand(page) {
  return page.command || "nagi settings open " + page.id
}

// a select as a row of choices (few, short options) or as a box with a menu (`style: "menu"`:
// always)
function selectStyle(row) {
  if (row.style === "menu") return "menu"
  const opts = row.options || []
  const chars = opts.reduce((n, o) => n + String(o.label).length, 0)
  return opts.length <= 4 && chars <= 24 ? "segments" : "menu"
}

// the option dir (+1 / -1) away from value, wrapping; an unknown value starts at the first
function cycleOption(row, value, dir) {
  const opts = row.options
  const i = opts.findIndex(o => String(o.value) === String(value))
  if (i < 0) return String(opts[0].value)
  return String(opts[(i + dir + opts.length) % opts.length].value)
}

// how many decimals a slider's step has (0.05 → 2)
function decimals(row) {
  const s = String(row.step)
  return s.indexOf(".") < 0 ? 0 : s.length - s.indexOf(".") - 1
}

// a number → the nearest step of the slider, inside min–max, as `set` takes it
function snap(row, n) {
  const x = isFinite(n) ? n : row.min
  const steps = Math.round((Math.min(row.max, Math.max(row.min, x)) - row.min) / row.step)
  const v = Math.min(row.max, row.min + steps * row.step)
  return String(Number(v.toFixed(decimals(row))))
}

// a slider value moved by dir steps
function stepSlider(row, value, dir) {
  const n = value === "" || value === null || value === undefined ? row.min : Number(value)
  return snap(row, n + dir * row.step)
}

// 0–1 along the track for a value (unset: 0)
function sliderFraction(row, value) {
  const n = Number(value)
  if (value === "" || value === null || value === undefined || !isFinite(n)) return 0
  return Math.min(1, Math.max(0, (n - row.min) / (row.max - row.min)))
}

function words(s) {
  return String(s || "").toLowerCase().split(/\s+/).filter(w => w !== "")
}

// rows (and pages) whose text has every word of the query, in page order:
// [{ page, row (null for a page itself), section, path: "System › Appearance" }]. A page also
// answers to its `keywords` (its older names); `groups` (pages.js GROUPS) only names the path:
// "system" doesn't find every page of System
function search(pages, query, limit, groups) {
  const q = words(query)
  if (q.length === 0) return []
  const max = limit || 50
  const out = []
  const has = text => {
    const t = text.toLowerCase()
    return q.every(w => t.indexOf(w) >= 0)
  }
  for (const page of pages) {
    const path = pathOf(pages, page.id).map(p => p.title).join(" › ")
    const g = (groups || []).find(x => x.id === page.group)
    const place = g && g.title ? g.title + " › " + path : path
    if (has(path + " " + (page.keywords || []).join(" "))) out.push({ page: page.id, row: null, section: "", path: place, label: page.title })
    for (const s of page.sections || [])
      for (const row of s.rows) {
        if (row.search === false) continue
        const text = [path, s.title || "", row.label, row.detail || ""].join(" ")
        if (has(text)) out.push({ page: page.id, row: row.id, section: s.title || "", path: place, label: row.label })
      }
  }
  return out.slice(0, max)
}

// keyboard on the sidebar: the item dir away from current, clamped (not wrapping)
function moveIn(ids, current, dir) {
  if (ids.length === 0) return ""
  const i = ids.indexOf(current)
  if (i < 0) return ids[0]
  return ids[Math.min(ids.length - 1, Math.max(0, i + dir))]
}

// the place dir away from i in a list of `count`, clamped
function moveIndex(i, dir, count) {
  return Math.max(0, Math.min(count - 1, i + dir))
}

// a list, also one QML hands over as a sequence (Array.isArray is false for those)
function isList(v) {
  return v !== null && v !== undefined && typeof v === "object" && typeof v.length === "number"
}

// a row as its control sees it: a select's options from `nagi settings values` (an
// optionsCommand's list, or the static one with the current value added) when there are any
function withOptions(row, entry) {
  if (!row || row.type !== "select") return row
  const out = Object.assign({}, row)
  if (entry && isList(entry.options)) out.options = entry.options
  else if (!isList(out.options)) out.options = []
  return out
}

// an optionsCommand select before its options came: no control yet (it would show an
// empty row of choices, then change kind)
function waitsForOptions(row, entry) {
  return !!row && row.type === "select" && !!row.optionsCommand && !(entry && isList(entry.options))
}

// how a row stands: "unavailable" (a tool it requires is missing: "Needs <cmd>"), "empty"
// (an optionsCommand gave no options: its emptyLabel), or "" (usable)
function rowState(row, entry) {
  if (entry && entry.unavailable) return "unavailable"
  if (row && row.type === "select" && row.optionsCommand && entry && isList(entry.options) && entry.options.length === 0)
    return "empty"
  return ""
}

// a row or a section with `when` shows only while the row it names has one of its values
// (`values`: what `nagi settings values` gave; not read yet: hidden). `hideEmpty`: a select
// whose optionsCommand gave nothing isn't there (the accents of a theme that offers none)
function shows(item, values) {
  if (item && item.hideEmpty) {
    const e = values ? values[item.id] : undefined
    if (!e || !isList(e.options) || e.options.length === 0) return false
  }
  return holds(item ? item.when : undefined, values)
}

// a row with `enabledWhen` is there but off (dimmed, not to be used) until the row it names has one
// of its values
function enabled(row, values) {
  return holds(row ? row.enabledWhen : undefined, values)
}

// { row, is }: that row has one of these values
function holds(w, values) {
  if (!w) return true
  const entry = values ? values[w.row] : undefined
  if (!entry || entry.value === undefined || entry.value === null) return false
  for (let i = 0; i < w.is.length; i++)
    if (String(w.is[i]) === String(entry.value)) return true
  return false
}

// the row to point at for `id`: itself, or the row that would make it show
function landing(page, id, values) {
  for (const s of page.sections || [])
    for (const r of s.rows)
      if (r.id === id) return !shows(s, values) ? s.when.row : !shows(r, values) && r.when ? r.when.row : id
  return id
}

// how many things a button acts on (its `count.command`, entry.count) → its detail, "" while
// not known
function countText(row, entry) {
  const n = row && row.count && entry ? entry.count : undefined
  if (typeof n !== "number") return ""
  return n === 0 ? row.count.none : n === 1 ? row.count.one : row.count.many.replace("{count}", n)
}

// a button with nothing to act on
function isIdle(row, entry) {
  return !!row && !!row.count && !!entry && entry.count === 0
}

// the lines `nagi keys --caps` printed (a `keys` row's value) → [["HYPR", "Space"], …], [] when
// nothing is bound
function capsOf(value) {
  try {
    const v = JSON.parse(value)
    return isList(v) ? v.filter(isList) : []
  } catch (e) {
    return []
  }
}

// the room a window has on a monitor (one of `hyprctl -j monitors`): logical px, without what
// the bar and the dock reserve; `bar`: what to take off the top when nothing says → { width, height }
function freeArea(m, bar) {
  if (!m || !(m.scale > 0) || !(m.width > 0) || !(m.height > 0)) return { width: 0, height: 0 }
  const turned = m.transform % 2 === 1
  const r = isList(m.reserved) && m.reserved.length === 4 ? m.reserved : [0, bar, 0, 0]
  return {
    width: (turned ? m.height : m.width) / m.scale - r[0] - r[2],
    height: (turned ? m.width : m.height) / m.scale - r[1] - r[3]
  }
}

// a window's side at opening: the size wanted, inside the free length (less `margin` at each end)
function fitSide(want, free, margin) {
  return free > 2 * margin ? Math.min(want, Math.floor(free - 2 * margin)) : want
}

// the open window `c` (one of `hyprctl -j clients`) on its monitor `m`, after the monitors
// changed: null when it is inside the free area already (or isn't Nagi's to place: tiled, full
// screen), else where it goes → { x, y, width, height }. A side shrinks only when it is longer
// than the area; a window that sticks out comes back in, `margin` from the edge if there is room.
function refit(c, m, bar, margin) {
  if (!c || !m || !c.floating || c.fullscreen > 0) return null
  const free = freeArea(m, bar)
  if (!(free.width > 0) || !(free.height > 0)) return null
  const r = isList(m.reserved) && m.reserved.length === 4 ? m.reserved : [0, bar, 0, 0]
  const side = (at, size, from, room) => {
    const end = from + room
    if (at >= from - 1 && at + size <= end + 1) return { at: at, size: size }
    const s = size > room ? fitSide(size, room, margin) : size
    const gap = Math.min(margin, (room - s) / 2)
    return { at: Math.round(Math.max(from + gap, Math.min(at, end - gap - s))), size: s }
  }
  const x = side(c.at[0], c.size[0], m.x + r[0], free.width)
  const y = side(c.at[1], c.size[1], m.y + r[1], free.height)
  if (x.at === c.at[0] && y.at === c.at[1] && x.size === c.size[0] && y.size === c.size[1]) return null
  return { x: x.at, y: y.at, width: x.size, height: y.size }
}

// The page's column → { x, width }. page: the page's width; open: its width at the size the window
// opens at. Up to there: `width` at most, `padding` from the left. A larger page: what is gained goes
// to the column until `max`, while it slides to the centre of the page; no jump on the way
function columnBox(page, open, width, max, padding) {
  const more = Math.max(0, page - open)
  const w = Math.max(0, Math.min(page - 2 * padding, width + more, Math.max(width, max)))
  return { x: Math.max(padding, Math.floor(Math.min((page - w) / 2, padding + more / 2))), width: w }
}

// A grid's tiles in a column of `width`: `tile` × `height` up to the opening size's column (`open`);
// in a wider one they grow, in proportion, until as many as fit fill the row. Whole pixels: the first
// `rest` of a row are 1 wider, so that it ends exactly at the column's edge
function tileSize(width, open, tile, height, gap) {
  const n = Math.max(1, Math.floor((width + gap) / (tile + gap)))
  if (width <= open) return { perRow: n, width: tile, height: height, rest: 0 }
  const room = Math.floor(width) - (n - 1) * gap, w = Math.floor(room / n)
  return { perRow: n, width: w, height: Math.round(room / n * height / tile), rest: room - n * w }
}
