// What the launcher's list shows: rows (section labels and items) from search hits
// ({ item, ranges, subtitleRanges }), and the action panel's list. Plain JS, no Qt globals,
// no imports.

function section(label) {
  return { type: "section", label: label }
}

// groups of hits → rows; an item row's `at` is its place among the items
function rowsOf(groups) {
  const rows = []
  let at = 0
  for (const g of groups) {
    if (g.hits.length === 0) continue
    if (g.label !== "") rows.push(section(g.label))
    for (const h of g.hits) {
      rows.push({ type: "item", at: at, item: h.item, ranges: h.ranges, subtitleRanges: h.subtitleRanges })
      at++
    }
  }
  return rows
}

// the root. searching: hits of the commands and the root items, ranked ("Results"), then a
// section per backend-searched root command ({ label, hits }). Else: the favorites (hits, in the
// user's order), the commands, then the root items (Apps), each by name
function root(searching, ranked, extra, commands, apps, favorites) {
  if (searching) {
    // a section marked `top` (Math's answer) comes before the results
    const top = (extra || []).filter(g => g.top)
    return rowsOf(top.concat([{ label: "Results", hits: ranked }], (extra || []).filter(g => !g.top)))
  }
  return rowsOf([{ label: "Favorites", hits: favorites || [] }, { label: "Commands", hits: commands }, { label: "Applications", hits: apps }])
}

// a command's list: its items' own sections, in the order they first come
function list(hits) {
  const groups = []
  for (const h of hits) {
    const label = h.item.section || ""
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.hits.push(h)
    else groups.push({ label: label, hits: [h] })
  }
  return rowsOf(groups)
}

function items(rows) {
  return rows.filter(r => r.type === "item")
}

// the row of the n-th item (-1: none)
function rowOfItem(rows, n) {
  for (let i = 0; i < rows.length; i++) if (rows[i].type === "item" && rows[i].at === n) return i
  return -1
}

// the footer's main label: the first action's title
function primaryLabel(item) {
  return item && item.actions.length > 0 ? item.actions[0].title : ""
}

// the ctrl K panel: the item's actions whose title matches, each with its index; then the
// launcher's own ({ id, title, key }: "Configure…"), numbered after the item's
function panel(item, query, builtins) {
  if (!item) return []
  const q = String(query || "").trim().toLowerCase()
  const out = []
  item.actions.forEach((a, i) => {
    if (q === "" || a.title.toLowerCase().indexOf(q) >= 0) out.push({ index: i, id: a.id, title: a.title, key: a.key })
  })
  ;(builtins || []).forEach((b, i) => {
    if (q === "" || b.title.toLowerCase().indexOf(q) >= 0) out.push({ index: item.actions.length + i, id: b.id, title: b.title, key: b.key || "" })
  })
  return out
}
