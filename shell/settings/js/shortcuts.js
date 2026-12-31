// The Shortcuts page's list: which group each shortcut is in (GROUPS, the only place that says so),
// what shows, the cursor's cells and the `nagi` line of each. Plain JS, no Qt globals, no imports
// (tests/settings/shortcuts.test.mjs: every bind of default/hypr/bindings.lua is in a group).

// Big groups, and the small ones in them. `ids`: the rows, in this order ("id", or ["id", "its name
// here"]); `prefix`: every id that starts with it; `origin`: every row of that origin; `each`: a
// group per value of that field; `last`: gets what no other group took; `open`: open when the page
// is first shown; `closing`: a line at the end that isn't a shortcut
var GROUPS = [
  { id: "apps", title: "Apps", icon: "apps", tint: "orange", open: true, groups: [
    { id: "app-list", title: "", origin: "app",
      ids: ["terminal", "browser", "browser-alt", "files", "editor"] }
  ] },
  { id: "launcher", title: "Launcher", icon: "magnify", tint: "purple", groups: [
    { id: "launcher-open", title: "Open", ids: ["launcher", "nagi-menu", "capture-menu"] },
    { id: "launcher-commands", title: "Commands", origin: "launcher", each: "extension" }
  ] },
  { id: "tiling", title: "Tiling", icon: "tile", tint: "blue", groups: [
    { id: "window", title: "Window", prefix: "window.", ids: ["window.close", ["window.close-alt", "Close window, second key"]] },
    { id: "focus", title: "Focus and move", prefix: "resize.", ids: [["focus-arrows", "Focus ← ↑ ↓ →"], ["swap-arrows", "Swap window ← ↑ ↓ →"],
      "overview", "fixed.overview-previous-workspace", "fixed.next-window", "fixed.previous-window",
      "fixed.next-window-of-this-app-key-left-of-1", "fixed.previous-window-of-this-app-key-left-of-1",
      "fixed.move-window-drag", "fixed.resize-window-drag"] },
    { id: "workspaces", title: "Workspaces", prefix: "scratchpad", ids: [["workspaces", "Go to 1–10"], ["workspaces-move", "Move window to 1–10"],
      ["workspaces-send", "Send window to 1–10 (stay here)"], "workspace.last", "fixed.next-workspace-wheel", "fixed.previous-workspace-wheel"] },
    { id: "monitors", title: "Monitors", prefix: "monitor.", ids: ["monitor.next", "monitor.prev", ["workspace-monitor-arrows", "Move workspace to a monitor ← ↑ ↓ →"]] }
  ] },
  { id: "system", title: "System", icon: "sliders", tint: "cyan", groups: [
    { id: "panels", title: "Settings and panels", prefix: "panel.", ids: ["settings", "display-settings", "panel.audio", "panel.bluetooth",
      "panel.network", "panel.battery", "stay-awake", "notifications.dismiss"] },
    { id: "power", title: "Power and lock", ids: ["power-menu", "power-button", "lock"] },
    { id: "capture", title: "Capture", ids: ["screenshot", "record"] },
    // a bind nobody put in a group yet still shows
    { id: "other", title: "Other", origin: "nagi", last: true }
  ] },
  { id: "media", title: "Media", icon: "volume", tint: "green", groups: [
    { id: "volume", title: "Volume", prefix: "volume.", ids: ["volume.up", "volume.down", "volume.up-fine", "volume.down-fine", "volume.mute", "mic.mute"] },
    { id: "brightness", title: "Brightness", prefix: "brightness." },
    { id: "playback", title: "Playback", prefix: "media.", ids: ["media.play-pause", ["media.pause", "Play / pause, second key"]] }
  ] },
  { id: "user", title: "Your user.lua", icon: "file", tint: "neutral", groups: [
    { id: "user-binds", title: "", origin: "user", closing: "file" }
  ] }
]

// the default apps' rows: what each opens, beside its name
var DEFAULTS = {
  "terminal": { role: "terminal", mark: "Default terminal" },
  "browser": { role: "browser", mark: "Default browser" },
  "browser-alt": { role: "browser", mark: "Default browser, second key" },
  "files": { role: "files", mark: "Default file manager" },
  "editor": { role: "editor", mark: "Default editor" }
}

// `rows` and one for every installed app that has no key yet. apps: [{ id, name, icon }]
function withApps(rows, apps) {
  const have = {}
  for (const r of rows) have[r.id] = true
  return rows.concat((apps || []).filter(a => !have["app/" + a.id]).map(a => ({ id: "app/" + a.id, name: a.name, category: "Your apps", origin: "app",
    app: a.id, icon: a.icon, keys: "", caps: [], default: "", defaultCaps: [], alias: "", enabled: false, editable: true, changed: false, missing: false, reason: "" })))
}

function _takes(g, row) {
  if (g.origin !== undefined && row.origin === g.origin) return true
  return g.prefix !== undefined && row.origin === "nagi" && row.id.indexOf(g.prefix) === 0
}

// the big groups with their rows: [{ id, title, icon, tint, off, groups: [{ id, title, closing, rows }] }].
// Every row is in exactly one; an empty group isn't there. A default app is its app's row, with a mark
// (`uses`), and comes first; its own row shows too only when it has a key of its own.
// inUse: { terminal: { id, name, icon } … }, the apps the default apps' keys open now
function tree(rows, inUse) {
  const using = inUse || {}
  const shown = {}
  for (const id in DEFAULTS) {
    const app = using[DEFAULTS[id].role]
    if (app && app.name) shown["app/" + String(app.id).replace(/\.desktop$/, "")] = true
  }
  const left = (rows || []).filter(r => !(r.origin === "app" && r.keys === "" && shown[r.id]))
  const named = {}
  for (const top of GROUPS) for (const g of top.groups) for (const i of g.ids || []) named[typeof i === "string" ? i : i[0]] = g.id
  const own = (r, name) => {
    const d = r.origin === "nagi" ? DEFAULTS[r.id] : null
    const app = d ? using[d.role] : null
    return Object.assign({}, r, app && app.name ? { name: app.name, uses: d.mark, appIcon: app.icon || "" }
                                                : { name: name || r.name, uses: "", appIcon: r.origin === "app" ? r.icon || "" : null })
  }
  const byName = (a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)
  const all = [].concat.apply([], GROUPS.map(t => t.groups))
  const taken = {}
  for (const g of all.filter(x => !x.last).concat(all.filter(x => x.last))) {
    const mine = taken[g.id] = []
    for (const i of g.ids || []) {
      const id = typeof i === "string" ? i : i[0]
      const at = left.findIndex(r => r.id === id)
      if (at >= 0) mine.push(own(left.splice(at, 1)[0], typeof i === "string" ? "" : i[1]))
    }
    const rest = []
    for (let k = 0; k < left.length;) {
      if (_takes(g, left[k]) && (named[left[k].id] === undefined || g.last)) rest.push(own(left.splice(k, 1)[0], ""))
      else k++
    }
    taken[g.id] = mine.concat(g.origin === "app" ? rest.sort(byName) : rest)
  }
  const out = []
  for (const top of GROUPS) {
    const groups = []
    for (const g of top.groups) {
      const mine = taken[g.id]
      if (!g.each) {
        if (mine.length > 0) groups.push({ id: g.id, title: g.title, closing: g.closing || "", rows: mine })
        continue
      }
      const values = []
      for (const r of mine) if (values.indexOf(r[g.each] || "") < 0) values.push(r[g.each] || "")
      values.sort((a, b) => a === "" ? -1 : b === "" ? 1 : a.localeCompare(b))
      for (const v of values)
        groups.push({ id: v === "" ? g.id : g.id + ":" + v, title: v || g.title, closing: "", rows: mine.filter(r => (r[g.each] || "") === v) })
    }
    if (groups.length > 0)
      out.push({ id: top.id, title: top.title, icon: top.icon, tint: top.tint, groups: groups,
                 off: groups.reduce((n, g) => n + g.rows.filter(r => canTurn(r) && !r.enabled).length, 0) })
  }
  return out
}

// what is open when the page is first shown
function openAtFirst() {
  const out = {}
  for (const top of GROUPS) {
    if (top.open) out[top.id] = true
    for (const g of top.groups) if (g.open) out[g.id] = true
  }
  return out
}

// on / off: a key that is there and may change
function canTurn(row) {
  return !!row.editable && row.keys !== "" && !row.missing
}

// a small group's box: "on" (all), "some", "off" (none), "" (nothing to turn)
function stateOf(rows) {
  const can = rows.filter(canTurn)
  const on = can.filter(r => r.enabled).length
  return can.length === 0 ? "" : on === 0 ? "off" : on === can.length ? "on" : "some"
}

// what a click on the box does: { verb, ids }. On: all off; else the ones that are off go on
function turnGroup(rows) {
  const can = rows.filter(canTurn)
  const off = stateOf(rows) === "on"
  return { verb: off ? "off" : "on", ids: can.filter(r => off || !r.enabled).map(r => r.id) }
}

var MODIFIERS = ["super", "shift", "ctrl", "alt", "hypr"]
var HYPR = ["ctrl", "alt", "super"]

// the query's words. With a modifier among them it is a key ("super shift", "super+o"): then
// each is one of its keys, whole; else a word is looked for in the names
function words(query) {
  const list = String(query || "").toLowerCase().split(/[\s+]+/).filter(w => w !== "")
  return { list: list, keys: list.some(w => MODIFIERS.indexOf(w) >= 0) }
}

function keysOf(row) {
  const spelled = String(row.keys || "").toLowerCase().split(/\s*\+\s*/).filter(k => k !== "")
  const out = (row.caps || []).map(c => c.toLowerCase()).concat(spelled)
  if (spelled.indexOf("return") >= 0) out.push("enter")
  if (HYPR.every(m => spelled.indexOf(m) >= 0)) out.push("hypr")
  return out
}

function matches(row, group, top, q) {
  const text = [row.name, row.uses, group.title, top.title].join(" ").toLowerCase()
  const keys = keysOf(row)
  return q.list.every(w => {
    const key = keys.some(k => k === w || (w.length > 1 && k.indexOf(w) === 0))
    return q.keys && (w.length === 1 || MODIFIERS.indexOf(w) >= 0) ? key || (w.length > 1 && text.indexOf(w) >= 0) : key || text.indexOf(w) >= 0
  })
}

// The lines on screen, top to bottom, each with a `key` that stays its own:
//   { kind: "top", id, title, icon, tint, open, off }
//   { kind: "group", id, title, open, state, rows }     state "" while searching: no box
//   { kind: "row", id, row, icon, tint }
//   { kind: "file" }                                    Open user.lua
// open: { id: true }; a search shows what it finds, open, whatever is open
function lines(groups, open, query) {
  const q = words(query)
  const searching = q.list.length > 0
  const out = []
  for (const top of groups) {
    const found = top.groups.map(g => ({ g: g, rows: searching ? g.rows.filter(r => matches(r, g, top, q)) : g.rows }))
      .filter(f => !searching || f.rows.length > 0)
    if (found.length === 0) continue
    const topOpen = searching || !!open[top.id]
    out.push({ key: "top:" + top.id, kind: "top", id: top.id, title: top.title, icon: top.icon, tint: top.tint, open: topOpen, off: top.off })
    if (!topOpen) continue
    for (const f of found) {
      const isOpen = searching || f.g.title === "" || !!open[f.g.id]
      if (f.g.title !== "")
        out.push({ key: "group:" + f.g.id, kind: "group", id: f.g.id, title: f.g.title, open: isOpen, state: searching ? "" : stateOf(f.g.rows), rows: f.g.rows })
      if (!isOpen) continue
      for (const r of f.rows) out.push({ key: "row:" + r.id, kind: "row", id: r.id, row: r, icon: icon(r, top), tint: tint(r, top) })
      if (!searching && f.g.closing) out.push({ key: f.g.closing, kind: f.g.closing })
    }
  }
  return out
}

// a launcher command has its own icon and color; anything else, its big group's
function icon(row, top) {
  if (row.origin !== "launcher") return top.icon
  const i = String(row.icon || "apps")
  return i.indexOf("mark:") === 0 || /^[a-z0-9-]+$/.test(i) ? i : "apps"
}

function tint(row, top) {
  return row.origin === "launcher" ? row.tint || "neutral" : top.tint
}

// the cells a line has, left to right
function cells(line) {
  if (!line || line.kind !== "row") return []
  const row = line.row
  if (row.missing) return ["remove"]
  if (!row.editable) return []
  return (row.changed && row.origin !== "app" ? ["revert"] : []).concat(["keys"], canTurn(row) ? ["check"] : [])
}

// the cell the cursor lands on: the same one if the line has it, else the key
function cellFor(line, cell) {
  const have = cells(line)
  return have.indexOf(cell) >= 0 ? cell : have.indexOf("keys") >= 0 || have.length === 0 ? "keys" : have[0]
}

function stepCell(line, cell, delta) {
  const have = cells(line)
  if (have.length === 0) return cell
  return have[Math.max(0, Math.min(have.length - 1, have.indexOf(cellFor(line, cell)) + delta))]
}

// an id as a word of a command line
function word(id) {
  return /^[\w.\/-]+$/.test(id) ? id : "'" + id.replace(/'/g, "'\\''") + "'"
}

// the header's `nagi` line for the cursor's line and cell
function hint(line, cell) {
  if (!line) return ""
  if (line.kind === "file") return "nagi open --editor ~/.config/hypr/user.lua"
  if (line.kind === "group" && line.state !== "") {
    const t = turnGroup(line.rows)
    return "nagi keys " + t.verb + " " + t.ids.slice(0, 2).map(word).join(" ") + (t.ids.length > 2 ? " …" : "")
  }
  if (line.kind !== "row" || !line.row.editable && !line.row.missing) return "nagi keys list"
  const row = line.row
  const id = word(row.id)
  if (row.missing || cell === "revert") return "nagi keys reset " + id
  if (cell === "check") return "nagi keys " + (row.enabled ? "off " : "on ") + id
  return "nagi keys set " + id + " '" + (row.keys || "none") + "'"
}

// what a small group's box could not turn on: "Left off: Files (SUPER + W is used by Close window)"
function leftOff(refused) {
  return refused.length === 0 ? "" : "Left off: " + refused.map(r => r.name + " (" + r.reason + ")").join(", ")
}
