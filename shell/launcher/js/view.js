// What the launcher's list shows: rows (section labels and items) from search hits
// ({ item, ranges, subtitleRanges }), and the action panel's list. Plain JS, no Qt globals,
// no imports.

// `key` tells a row from the others: a list that changed keeps the rows it still has (47b2)
function section(label, at) {
  return { type: "section", key: "section:" + label + ":" + (at || 0), label: label }
}

// groups of hits → rows; an item row's `at` is its place among the items
function rowsOf(groups) {
  const rows = []
  let at = 0
  for (const g of groups) {
    if (g.hits.length === 0) continue
    if (g.label !== "") rows.push(section(g.label, rows.filter(r => r.type === "section" && r.label === g.label).length))
    for (const h of g.hits) {
      rows.push({ type: "item", key: "item:" + h.item.key, at: at, item: h.item, ranges: h.ranges, subtitleRanges: h.subtitleRanges })
      at++
    }
  }
  return rows
}

// the root. searching: hits of the commands and the root items, ranked ("Results"), then a
// section per backend-searched root command ({ label, hits }). Else: the favorites (hits, in the
// user's order), the recent ones, the commands, then the root items (Apps), each by name. An
// exact alias (45f) puts "Results" before everything
function root(searching, ranked, extra, commands, apps, favorites, recent) {
  if (searching) {
    // a section marked `top` (Math's answer) comes before the results
    const results = [{ label: "Results", hits: ranked }]
    const top = (extra || []).filter(g => g.top)
    const rest = (extra || []).filter(g => !g.top)
    const alias = ranked.length > 0 && ranked[0].alias === true
    return rowsOf(alias ? results.concat(top, rest) : top.concat(results, rest))
  }
  return rowsOf([{ label: "Favorites", hits: favorites || [] }, { label: "Recent", hits: recent || [] }, { label: "Commands", hits: commands }, { label: "Applications", hits: apps }])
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

// where the selection goes when the list changes by itself (a new answer, not a new search): the
// first item stays the first, any other is followed to its new place; gone, the place is kept
function follow(items, key, selected) {
  if (selected <= 0 || key === "") return selected
  const at = items.findIndex(i => i.item.key === key)
  return at < 0 ? selected : at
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

// the ctrl K panel: the item's actions whose title matches, each with its index, then the
// launcher's own ({ id, title, key, icon }), numbered after the item's. `group` draws the
// sections: 0 the first action, 1 the extension's, 2 the launcher's, 3 the item's
// that say `last` (an app's Uninstall…)
function panel(item, query, builtins) {
  if (!item) return []
  const q = String(query || "").trim().toLowerCase()
  const out = []
  const add = (a, index, group) => {
    if (q === "" || a.title.toLowerCase().indexOf(q) >= 0)
      out.push({ index: index, id: a.id, title: a.title, key: a.key || "", icon: a.icon || "arrow-right", group: group })
  }
  item.actions.forEach((a, i) => { if (!a.last) add(a, i, i === 0 ? 0 : 1) })
  ;(builtins || []).forEach((b, i) => add(b, item.actions.length + i, 2))
  item.actions.forEach((a, i) => { if (a.last) add(a, i, 3) })
  return out
}

// the launcher's own actions with their shortcuts; one an item's action has already is theirs
function withoutTaken(builtins, actions) {
  return builtins.map(b => b.key !== "" && actions.some(a => a.key === b.key) ? Object.assign({}, b, { key: "" }) : b)
}
