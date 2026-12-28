// The windows where they are, for the overview: a workspace's windows as rectangles of its
// monitor, which of them can't be seen there, who is beside whom, the edges between them,
// and the Lua that asks Hyprland for all of it, swaps and resizes. Pure (no Qt globals, no
// imports; tests/windows/).
//
// A row (a window as Hyprland has it, goal geometry in logical px):
//   { address, x, y, width, height, floating, fullscreen (0 no, 1 maximized, 2 full screen),
//     z (stacking order), workspace (id), monitor (name), layout, group ([addresses]),
//     current (the one its group shows; true without a group) }

// no window gets smaller than this by the overview's hand (one that is already, stays)
var MIN = 100
// tiled windows this far apart at most are neighbours (gaps and borders between them)
var REACH = 80

// ------------------------------------------------------------ Hyprland's report

// One custom event per monitor and per window, then "end" (Hyprland cuts an event at 1024 bytes):
//   nagi-windows,<serial>,m,<x>,<y>,<w>,<h>,<name>     logical px, turned as it is
//   nagi-windows,<serial>,w,<address>,<x>,<y>,<w>,<h>,<floating>,<fullscreen>,<z>,<ws>,<current>,<layout>,<a+b…>,<monitor>
//   nagi-windows,<serial>,no,<why something was refused>
//   nagi-windows,<serial>,end
// → { serial, monitor } | { serial, row } | { serial, refused } | { serial, end: true } | null
function parseReport(data) {
  const p = String(data || "").split(",")
  if (p[0] !== "nagi-windows") return null
  const serial = Number(p[1])
  if (p[2] === "end") return { serial: serial, end: true }
  if (p[2] === "no") return { serial: serial, refused: p.slice(3).join(",") }
  if (p[2] === "m" && p.length > 7) {
    const v = p.slice(3, 7).map(Number)
    return v.some(x => !isFinite(x)) ? null : { serial: serial, monitor: { x: v[0], y: v[1], width: v[2], height: v[3], name: p.slice(7).join(",") } }
  }
  if (p[2] !== "w" || p.length < 16) return null
  const n = p.slice(4, 8).map(Number)
  if (n.some(v => !isFinite(v))) return null
  return { serial: serial, row: {
    address: address(p[3]), x: n[0], y: n[1], width: n[2], height: n[3], floating: p[8] === "1", fullscreen: Number(p[9]) || 0,
    z: Number(p[10]) || 0, workspace: Number(p[11]) || 0, current: p[12] === "1", layout: p[13],
    group: p[14] === "" ? [] : p[14].split("+").map(address), monitor: p.slice(15).join(",")
  } }
}

function address(a) {
  const s = String(a || "")
  return s === "" || s.indexOf("0x") === 0 ? s : "0x" + s
}

// a row from `hyprctl -j clients` as Quickshell keeps it, until the report comes
function fromIpc(a, ipc, monitor) {
  if (!ipc || !ipc.at || !ipc.size) return null
  const group = (ipc.grouped || []).map(address)
  return {
    address: a, x: ipc.at[0], y: ipc.at[1], width: ipc.size[0], height: ipc.size[1], floating: !!ipc.floating,
    fullscreen: Number(ipc.fullscreen) || 0, z: 0, workspace: ipc.workspace ? ipc.workspace.id : 0,
    current: group.length === 0 || !ipc.hidden, layout: "dwindle", group: group, monitor: monitor || ""
  }
}

// ------------------------------------------------------------ what is seen, and where

// windows: the workspace's ([{ address, minimized }]), rows: address → row, monitor: { x, y,
// width, height } (logical) → { shown: [rows, bottom to top], aside: [{ address, why }] }
// why: "minimized" | "hidden" (behind one in full screen or maximized, or off the screen) |
// "group" (another of its group shows). Every window is in one of the two.
function arrange(windows, rows, monitor) {
  const shown = [], aside = []
  const put = (address, why) => aside.push({ address: address, why: why })
  const known = []
  for (const w of windows || []) {
    const r = rows[w.address]
    if (w.minimized) put(w.address, "minimized")
    else if (!r) put(w.address, "hidden")
    else if (!r.current) put(w.address, "group")
    else known.push(r)
  }
  const full = known.filter(r => r.fullscreen > 0).sort((a, b) => a.fullscreen - b.fullscreen || a.z - b.z).pop()
  for (const r of known) {
    const m = monitor
    const seen = !m || (Math.min(r.x + r.width, m.x + m.width) - Math.max(r.x, m.x) > 1
                        && Math.min(r.y + r.height, m.y + m.height) - Math.max(r.y, m.y) > 1)
    // a floating window opened over a maximized one is over it, and seen
    const over = !full || r === full || (r.floating && r.z > full.z)
    if (seen && over) shown.push(r)
    else put(r.address, "hidden")
  }
  shown.sort((a, b) => a.floating - b.floating || a.z - b.z)
  return { shown: shown, aside: aside }
}

// the monitor's miniature in an area, centred, never larger than life → { x, y, width, height, k }
function stage(area, monitor) {
  if (!area || !monitor || !(area.width > 0) || !(area.height > 0) || !(monitor.width > 0) || !(monitor.height > 0))
    return { x: 0, y: 0, width: 0, height: 0, k: 0 }
  const k = Math.min(1, area.width / monitor.width, area.height / monitor.height)
  const w = monitor.width * k, h = monitor.height * k
  return { x: (area.width - w) / 2, y: (area.height - h) / 2, width: w, height: h, k: k }
}

function toStage(r, s, monitor) {
  return { x: s.x + (r.x - monitor.x) * s.k, y: s.y + (r.y - monitor.y) * s.k, width: r.width * s.k, height: r.height * s.k }
}

// `n` cells of the row at the foot, centred in `width`: narrower when they don't fit
function asideRects(n, width, y, m) {
  if (!(n > 0)) return []
  const w = Math.min(m.width, (width - (n - 1) * m.gap) / n)
  const x = (width - n * w - (n - 1) * m.gap) / 2
  const out = []
  for (let i = 0; i < n; i++) out.push({ x: x + i * (w + m.gap), y: y, width: w, height: m.height })
  return out
}

// ------------------------------------------------------------ choosing by place

function gapBetween(a0, a1, b0, b1) {
  return Math.max(0, b0 - a1, a0 - b1)
}

// rects in reading order: by their tops (nearly level counts as level), then left to right
function sequence(rects) {
  const list = rects || []
  const left = list.map((r, i) => i).filter(i => list[i]).sort((a, b) => list[a].y - list[b].y || list[a].x - list[b].x || a - b)
  const out = []
  while (left.length > 0) {
    const top = list[left[0]]
    const level = left.filter(i => list[i].y - top.y < Math.min(24, top.height / 3))
    level.sort((a, b) => list[a].x - list[b].x || list[a].y - list[b].y || a - b)
    for (const i of level) {
      out.push(i)
      left.splice(left.indexOf(i), 1)
    }
  }
  return out
}

// from rects[index], the one that way ("left" | "right" | "up" | "down"): its centre lies ahead,
// the nearest, one that isn't level with it counting as further. "next" / "prev": along
// sequence(), wrapping. None: index; index out of range: the first (-1 with no rects)
function neighbour(rects, index, dir) {
  const list = rects || []
  const seq = sequence(list)
  if (seq.length === 0) return -1
  const from = list[index]
  if (!from) return seq[0]
  if (dir === "next" || dir === "prev") return seq[(seq.indexOf(index) + (dir === "next" ? 1 : seq.length - 1)) % seq.length]
  const across = dir === "left" || dir === "right"
  const mid = r => across ? r.x + r.width / 2 : r.y + r.height / 2
  const side = r => across ? r.y + r.height / 2 : r.x + r.width / 2
  const sign = dir === "left" || dir === "up" ? -1 : 1
  let best = index, score = Infinity
  for (const i of seq) {
    const r = list[i]
    const ahead = (mid(r) - mid(from)) * sign
    if (i === index || !(ahead > 0.5)) continue
    const off = across ? gapBetween(from.y, from.y + from.height, r.y, r.y + r.height)
      : gapBetween(from.x, from.x + from.width, r.x, r.x + r.width)
    const s = ahead + 3 * off + 0.2 * Math.abs(side(r) - side(from))
    if (s < score - 0.01) {
      score = s
      best = i
    }
  }
  return best
}

// Who takes the selection when the selected window is moved or closed: `order` is the
// reading order (ids) from before, `present` the ids still there. The next one in that
// order; none after it: the previous one. "" when `selected` wasn't in it or nothing is left.
function heir(order, selected, present) {
  const list = order || []
  const here = id => (present || []).indexOf(id) !== -1
  const at = list.indexOf(selected)
  if (at < 0) return ""
  for (let i = at + 1; i < list.length; i++) if (here(list[i])) return list[i]
  for (let i = at - 1; i >= 0; i--) if (here(list[i])) return list[i]
  return ""
}

// the topmost shown window at a point of the monitor, or null
function windowAt(shown, x, y) {
  for (let i = shown.length - 1; i >= 0; i--) {
    const r = shown[i]
    if (x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height) return r
  }
  return null
}

// ------------------------------------------------------------ swapping

function tiled(shown) {
  return (shown || []).filter(r => !r.floating && r.fullscreen === 0)
}

// why the arrangement of `r` can't be changed, or ""
function fixed(r) {
  if (!r) return "that window is not in the arrangement"
  if (r.fullscreen > 0) return "a window in full screen or maximized stays as it is"
  if (!r.floating && r.layout !== "" && r.layout !== "dwindle") return "only in the dwindle layout (this workspace: " + r.layout + ")"
  return ""
}

// the tiled window beside `r` that way: touching it, the one with the longest shared side
function beside(shown, r, dir) {
  let best = null, score = 0
  for (const o of tiled(shown)) {
    if (o.address === r.address) continue
    const across = dir === "left" || dir === "right"
    const gap = dir === "left" ? r.x - (o.x + o.width) : dir === "right" ? o.x - (r.x + r.width)
      : dir === "up" ? r.y - (o.y + o.height) : o.y - (r.y + r.height)
    if (gap < -1 || gap > REACH) continue
    const shared = across ? Math.min(r.y + r.height, o.y + o.height) - Math.max(r.y, o.y)
      : Math.min(r.x + r.width, o.x + o.width) - Math.max(r.x, o.x)
    if (shared > score + 1) {
      best = o
      score = shared
    }
  }
  return best
}

// "" or why the two can't be swapped
function swapProblem(a, b) {
  const why = fixed(a) || fixed(b)
  if (why) return why
  if (a.address === b.address) return "the same window"
  if (a.floating || b.floating) return "a floating window doesn't swap"
  return ""
}

// ------------------------------------------------------------ edges

// The edges between tiled windows: [{ id, axis "x" (a vertical line, moves sideways) | "y",
// at (the end of the windows before it), gap, from, to, before: [addresses], after: [addresses] }].
// Pairs that share a window are one edge: moving it moves them all.
function edges(shown) {
  const list = tiled(shown)
  const out = []
  for (const axis of ["x", "y"]) {
    const start = r => axis === "x" ? r.x : r.y
    const end = r => axis === "x" ? r.x + r.width : r.y + r.height
    const from = r => axis === "x" ? r.y : r.x
    const to = r => axis === "x" ? r.y + r.height : r.x + r.width
    let found = []
    for (const a of list) for (const b of list) {
      const gap = start(b) - end(a)
      if (a === b || gap < -1 || gap > REACH) continue
      const f = Math.max(from(a), from(b)), t = Math.min(to(a), to(b))
      if (t - f <= 1) continue
      const e = { axis: axis, at: end(a), gap: Math.max(0, gap), from: f, to: t, before: [a.address], after: [b.address] }
      const rest = []
      for (const o of found) {
        if (o.before.indexOf(a.address) === -1 && o.after.indexOf(b.address) === -1) { rest.push(o); continue }
        e.from = Math.min(e.from, o.from)
        e.to = Math.max(e.to, o.to)
        e.gap = Math.min(e.gap, o.gap)
        for (const x of o.before) if (e.before.indexOf(x) === -1) e.before.push(x)
        for (const x of o.after) if (e.after.indexOf(x) === -1) e.after.push(x)
      }
      rest.push(e)
      found = rest
    }
    for (const e of found) out.push(Object.assign(e, { id: axis + ":" + e.before.slice().sort().join("+") + "|" + e.after.slice().sort().join("+") }))
  }
  return out
}

// the edge on a side ("left" | "right" | "top" | "bottom") of a tiled window, or null
function edgeOf(list, a, side) {
  const axis = side === "left" || side === "right" ? "x" : "y"
  const key = side === "left" || side === "top" ? "after" : "before"
  return (list || []).find(e => e.axis === axis && e[key].indexOf(a) !== -1) || null
}

// where the edge may go: the windows on both sides keep MIN (or what they have, when less)
function clampEdge(e, shown, at) {
  let low = -Infinity, high = Infinity
  for (const r of tiled(shown)) {
    const start = e.axis === "x" ? r.x : r.y, size = e.axis === "x" ? r.width : r.height
    const keep = Math.min(MIN, size)
    if (e.before.indexOf(r.address) !== -1) low = Math.max(low, start + keep)
    if (e.after.indexOf(r.address) !== -1) high = Math.min(high, start + size - keep - e.gap)
  }
  return Math.round(Math.max(low, Math.min(high, at)))
}

// ------------------------------------------------------------ floating windows

// `r` moved by dx, dy, whole inside `box` when it fits there
function moved(r, dx, dy, box) {
  const at = (v, size, b0, b1) => size >= b1 - b0 ? b0 : Math.max(b0, Math.min(b1 - size, v))
  return { x: Math.round(at(r.x + dx, r.width, box.x, box.x + box.width)), y: Math.round(at(r.y + dy, r.height, box.y, box.y + box.height)),
           width: Math.round(r.width), height: Math.round(r.height) }
}

// `r` with some sides pulled (sides: "left", "top right"…): not under MIN, not out of `box`
function pulled(r, sides, dx, dy, box) {
  let x0 = r.x, y0 = r.y, x1 = r.x + r.width, y1 = r.y + r.height
  const w = Math.min(MIN, r.width), h = Math.min(MIN, r.height)
  const has = s => String(sides).split(" ").indexOf(s) !== -1
  if (has("left")) x0 = Math.min(x1 - w, Math.max(Math.min(box.x, r.x), x0 + dx))
  if (has("right")) x1 = Math.max(x0 + w, Math.min(Math.max(box.x + box.width, x1), x1 + dx))
  if (has("top")) y0 = Math.min(y1 - h, Math.max(Math.min(box.y, r.y), y0 + dy))
  if (has("bottom")) y1 = Math.max(y0 + h, Math.min(Math.max(box.y + box.height, y1), y1 + dy))
  return { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) }
}

// `r` grown by dx, dy round its centre, as Hyprland does, inside `box`
function grown(r, dx, dy, box) {
  const size = (v, d, max) => Math.max(Math.min(MIN, v), Math.min(Math.max(max, v), v + d))
  const w = size(r.width, dx, box.width), h = size(r.height, dy, box.height)
  return moved({ x: r.x - (w - r.width) / 2, y: r.y - (h - r.height) / 2, width: w, height: h }, 0, 0, box)
}

// the sides of a w × h cell a point is on, `grab` px deep ("" inside): "left", "top right"…
function sidesAt(x, y, w, h, grab) {
  const gx = Math.min(grab, w / 4), gy = Math.min(grab, h / 4)
  const out = []
  if (y < gy) out.push("top")
  else if (y >= h - gy) out.push("bottom")
  if (x < gx) out.push("left")
  else if (x >= w - gx) out.push("right")
  return out.join(" ")
}

// "narrower" | "wider" | "shorter" | "taller" | "<dx> <dy>" → { dx, dy } or null
function resizeBy(arg) {
  const named = { narrower: [-100, 0], wider: [100, 0], shorter: [0, -100], taller: [0, 100] }[arg]
  const v = named || String(arg || "").trim().split(/\s+/).map(Number)
  return v.length === 2 && v.every(n => isFinite(n)) ? { dx: v[0], dy: v[1] } : null
}

// ------------------------------------------------------------ Lua for Hyprland

function safe(a) {
  if (!/^0x[0-9a-fA-F]+$/.test(a)) throw new Error("not a window address: " + a)
  return a
}

function list(addresses) {
  return "{" + addresses.map(a => '"' + safe(a) + '"').join(",") + "}"
}

var REPORT = `
for _, m in ipairs(hl.get_monitors()) do
  local w, h = m.width / m.scale, m.height / m.scale
  if (tonumber(m.transform) or 0) % 2 == 1 then w, h = h, w end
  say(string.format("m,%.3f,%.3f,%.3f,%.3f,%s", m.x, m.y, w, h, m.name))
end
local z = 0
for _, w in ipairs(hl.get_windows()) do
  local s = w.workspace
  -- one that is closing has a workspace with nothing in it
  if s and s.id and s.name and not s.name:find("^special:") and w.at and w.size then
    z = z + 1
    local g, shows = {}, true
    if w.group then
      for _, m in ipairs(w.group.members) do g[#g + 1] = m.address end
      shows = w.group.current == nil or w.group.current.address == w.address
    end
    local l = s.tiled_layout or ""
    say(string.format("w,%s,%.0f,%.0f,%.0f,%.0f,%d,%d,%d,%d,%d,%s,%s,%s", w.address, w.at.x, w.at.y, w.size.x, w.size.y,
      w.floating and 1 or 0, tonumber(w.fullscreen) or 0, z, s.id, shows and 1 or 0, l, table.concat(g, "+"), w.monitor and w.monitor.name or ""))
  end
end
say("end")
`

// A whole function for Hyprland's dispatch socket: `body` with the pointer left where it is, then
// the report of every window (parseReport). In body: say(event), win(address), refuse(why)
function chunk(serial, body) {
  return `function()
local function say(t) hl.dispatch(hl.dsp.event("nagi-windows,${Math.round(serial)}," .. t)) end
local function win(a) return hl.get_window("address:" .. a) end
local function refuse(why) say("no," .. why) end
` + (body ? `local warps = hl.get_config("cursor.no_warps")
hl.config({ cursor = { no_warps = true } })
-- a swap on another monitor gives that one the focus (0.57.2): given back
local function focused()
  for _, m in ipairs(hl.get_monitors()) do if m.focused then return m.name end end
end
local on = focused()
local ok, err = pcall(function()
${body}
end)
if on and focused() ~= on then hl.dispatch(hl.dsp.focus({ monitor = on })) end
hl.config({ cursor = { no_warps = warps } })
if not ok then refuse(tostring(err)) end` : "") + REPORT + "end"
}

function swapLua(a, b) {
  return `hl.dispatch(hl.dsp.window.swap({ window = "address:${safe(a)}", target = "address:${safe(b)}" }))`
}

function placeLua(a, r) {
  const n = v => Math.round(v)
  const w = `window = "address:${safe(a)}"`
  return `hl.dispatch(hl.dsp.window.resize({ ${w}, x = ${n(r.width)}, y = ${n(r.height)} }))
hl.dispatch(hl.dsp.window.move({ ${w}, x = ${n(r.x)}, y = ${n(r.y)} }))`
}

// What the tiled resizes share. Hyprland resizes a window by moving the nearest divider of
// each direction above it in the dwindle tree.
//   push(a, dx, dy)     resize `a` by that much, and the snapshot after it
//   small(before)       a tiled window ended under MIN and smaller than it was
var TILES = `
local MIN = ${MIN}
local function tiles(id)
  local out = {}
  for _, w in ipairs(hl.get_windows()) do
    if w.workspace and w.workspace.id == id and not w.floating then out[w.address] = { x = w.at.x, y = w.at.y, w = w.size.x, h = w.size.y } end
  end
  return out
end
local function push(a, dx, dy)
  hl.dispatch(hl.dsp.window.resize({ window = "address:" .. a, x = dx, y = dy, relative = true }))
end
local function small(before, now)
  for a, r in pairs(now) do
    local b = before[a]
    if b and ((r.w < MIN and r.w < b.w - 1) or (r.h < MIN and r.h < b.h - 1)) then return true end
  end
  return false
end
local function changed(before, now)
  for a, r in pairs(now) do
    local b = before[a]
    if b and (math.abs(b.x - r.x) > 0.5 or math.abs(b.y - r.y) > 0.5 or math.abs(b.w - r.w) > 0.5 or math.abs(b.h - r.h) > 0.5) then return true end
  end
  return false
end
`

// a tiled window by the keys: as Hyprland does it, and less when a window would end too small
function resizeLua(a, dx, dy) {
  return TILES + `local a = "${safe(a)}"
local id = win(a).workspace.id
local before = tiles(id)
local dx, dy = ${Math.round(dx)}, ${Math.round(dy)}
for _ = 1, 8 do
  push(a, dx, dy)
  local now = tiles(id)
  if not small(before, now) then return end
  if changed(before, now) then push(a, -dx, -dy) end
  dx, dy = dx / 2, dy / 2
end
refuse("no room for it")`
}

// The edge between the windows `before` and `after` to `at` (where the ones before it end).
// A window of either side whose nearest divider is this edge moves it: found by a push of 2 px,
// taken back when another edge moved. None (both sides are split the same way again, as in
// a b | c d): the focused window takes the place of one of them, its split is turned for the
// push, and both go back, all before anything is drawn. nagi_edge keeps what worked, for the
// rest of the drag.
function edgeLua(e, at) {
  const x = e.axis === "x"
  return TILES + `local before, after = ${list(e.before)}, ${list(e.after)}
local key = "${e.axis}" .. table.concat(before) .. table.concat(after)
local id = win(before[1]).workspace.id
local start = tiles(id)
local function edge()
  local r = tiles(id)[before[1]]
  return ${x ? "r.x + r.w" : "r.y + r.h"}
end
local function plain(a) return function(d) push(a, ${x ? "d, 0" : "0, d"}) end end
local function turned(a)
  local f = hl.get_active_window()
  if not f or f.floating or not f.workspace or f.workspace.id ~= id then return nil end
  local function swap() if f.address ~= a then hl.dispatch(hl.dsp.window.swap({ window = "address:" .. f.address, target = "address:" .. a })) end end
  return function(d)
    swap()
    hl.dispatch(hl.dsp.layout("togglesplit"))
    push(f.address, ${x ? "d, 0" : "0, d"})
    hl.dispatch(hl.dsp.layout("togglesplit"))
    swap()
  end
end
local function works(move)
  if not move then return false end
  for _, d in ipairs({ 2, -2 }) do
    local was, all = edge(), tiles(id)
    move(d)
    local got = edge() - was
    if got * d > 0 then return true end
    if changed(all, tiles(id)) then move(-d) end
  end
  return false
end
if not nagi_edge or nagi_edge.key ~= key then
  nagi_edge = nil
  for _, kind in ipairs({ plain, turned }) do
    for _, side in ipairs({ before, after }) do
      for _, a in ipairs(side) do
        if not nagi_edge then
          local move = kind(a)
          if works(move) then nagi_edge = { key = key, kind = kind == plain and "plain" or "turned", a = a } end
        end
      end
    end
  end
end
if not nagi_edge then return refuse("this edge can't be moved from here") end
local move = (nagi_edge.kind == "plain" and plain or turned)(nagi_edge.a)
if not move then nagi_edge = nil return refuse("this edge can't be moved from here") end
local d = ${Math.round(at)} - edge()
for _ = 1, 8 do
  if math.abs(d) < 0.5 then return end
  move(d)
  if not small(start, tiles(id)) then return end
  move(-d)
  d = d / 2
end`
}
