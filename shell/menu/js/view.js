// What the menu's list and action panel show: rows of sections and items (items.js). The
// search results come in from search.js through Menu.qml. Plain JS, no Qt globals, no imports.

function section(label) {
  return { type: "section", label: label }
}

// an entry { item, ranges, subtitle, subtitleRanges } as a row
function row(entry, group) {
  return { type: "item", item: entry.item, subtitle: entry.subtitle || "", ranges: entry.ranges || [],
           subtitleRanges: entry.subtitleRanges || [], group: group || "" }
}

// each item row's place among the items (sections aside): the list's delegates get copies
// of the rows, so they can't be found again by identity
function numbered(rows) {
  let n = 0
  for (const r of rows) if (r.type === "item") r.at = n++
  return rows
}

// where a favorite comes from: its categories' labels
function origin(byId, n) {
  const out = []
  let p = byId[n.parent]
  while (p && p.id !== "") {
    out.unshift(p.label)
    p = byId[p.parent]
  }
  return out.join(" › ")
}

// entries with a label wherever their item's `section` changes
function grouped(entries) {
  const out = []
  let group = ""
  for (const e of entries) {
    const s = e.item.section || ""
    if (s !== group && s !== "") out.push(section(s))
    group = s
    out.push(row(e, s))
  }
  return out
}

// a level of the tree with no query. The root: "Favorites" (those still in the tree, if
// any), then "Categories". A submenu: its children by section. make(node) → item
function browse(byId, levelId, favorites, make) {
  const level = byId[levelId]
  if (!level) return []
  if (levelId !== "") return numbered(grouped(level.children.map(c => ({ item: make(c) }))))
  const out = []
  const favs = (favorites || []).filter(f => f !== "" && Object.prototype.hasOwnProperty.call(byId, f))
  if (favs.length > 0) {
    out.push(section("Favorites"))
    for (const f of favs) out.push(row({ item: make(byId[f]), subtitle: origin(byId, byId[f]) }, "Favorites"))
  }
  if (level.children.length > 0) out.push(section("Categories"))
  for (const c of level.children) out.push(row({ item: make(c) }, "Categories"))
  return numbered(out)
}

// a list of an extension (or a pushed one): by the items' sections
function listed(entries) {
  return numbered(grouped(entries))
}

// search results: found ({ commands, apps } of search.js) as "Commands" and "Apps", then a
// section per extension ([{ label, entries }]); empty ones left out
function results(found, extensions, make) {
  const out = []
  const add = (label, entries) => {
    if (entries.length === 0) return
    out.push(section(label))
    for (const e of entries) out.push(row(e, label))
  }
  const own = h => ({ item: make(h.node), subtitle: h.subtitle, ranges: h.ranges, subtitleRanges: h.subtitleRanges })
  add("Commands", found.commands.map(own))
  add("Apps", found.apps.map(own))
  for (const x of extensions || []) add(x.label, x.entries)
  return numbered(out)
}

function items(rows) {
  return rows.filter(r => r.type === "item")
}

// the row of the n-th item (-1: none)
function rowOfItem(rows, n) {
  let i = -1
  for (let r = 0; r < rows.length; r++) {
    if (rows[r].type !== "item") continue
    if (++i === n) return r
  }
  return -1
}

// after the rows changed: the item that was selected, in the same group when it is there
// twice (a favorite and its category), else the old place, clamped
function keepSelection(list, id, group, old) {
  let other = -1
  for (let i = 0; i < list.length; i++) {
    if (list[i].item.id !== id) continue
    if (list[i].group === group) return i
    if (other < 0) other = i
  }
  if (other >= 0) return other
  return Math.max(0, Math.min(old, list.length - 1))
}

// the primary action's name (↵)
function primaryLabel(item) {
  return item && item.actions.length > 0 ? item.actions[0].title : ""
}

// the action panel (ctrl K) of an item, filtered by its own search: its actions, each with
// its place in the item's list (0 is ↵)
function panel(item, query) {
  if (!item) return []
  const words = String(query || "").toLowerCase().split(/\s+/).filter(w => w !== "")
  return item.actions.map((a, i) => ({ id: a.id, title: a.title, key: a.key, index: i }))
    .filter(a => words.every(w => a.title.toLowerCase().indexOf(w) >= 0))
}
