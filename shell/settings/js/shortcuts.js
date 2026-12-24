// The Shortcuts table: which rows show, the cursor's cells, a row's icon and its `nagi`
// line. Plain JS, no Qt globals, no imports (tests/settings/shortcuts.test.mjs).

// every word of the query in the name, the category, the keys or the alias
function filter(rows, query, category) {
  const words = String(query || "").trim().toLowerCase().split(/\s+/).filter(w => w !== "")
  return (rows || []).filter(r => {
    if (category && r.category !== category) return false
    const text = [r.name, r.category, r.alias, (r.caps || []).join(" "), r.keys].join(" ").toLowerCase()
    return words.every(w => text.indexOf(w) >= 0)
  })
}

// the filter's options, the categories in the order they appear
function categories(rows) {
  const out = [{ value: "", label: "All categories" }]
  for (const r of rows || [])
    if (!out.some(o => o.value === r.category)) out.push({ value: r.category, label: r.category })
  return out
}

// the cells a row has, left to right
function cells(row) {
  if (!row) return []
  const out = []
  if (row.origin === "launcher") out.push("alias")
  if (!row.editable) return out
  if (row.changed) out.push("revert")
  out.push("keys")
  if (row.keys !== "") out.push("check")
  return out
}

// the cell the cursor lands on: the same one if the row has it, else the key
function cellFor(row, cell) {
  const have = cells(row)
  if (have.indexOf(cell) >= 0) return cell
  return have.indexOf("keys") >= 0 ? "keys" : have[0] || "keys"
}

function stepCell(row, cell, delta) {
  const have = cells(row)
  if (have.length === 0) return cell
  const i = have.indexOf(cellFor(row, cell))
  return have[Math.max(0, Math.min(have.length - 1, i + delta))]
}

var ICONS = {
  Apps: ["apps", "orange"], Nagi: ["mark:凪", "neutral"], Panels: ["sliders", "cyan"], Capture: ["camera", "purple"],
  Windows: ["window", "blue"], Workspaces: ["apps", "cyan"], Monitors: ["monitor", "blue"], Media: ["volume", "green"],
  "user.lua": ["file", "neutral"]
}
var TINTS = ["blue", "green", "purple", "orange", "cyan", "yellow"]

// a launcher command has its extension's icon; a bind, its category's
function icon(row) {
  if (row.origin === "launcher") {
    const i = String(row.icon || "apps")
    return i.indexOf("mark:") === 0 || /^[a-z0-9-]+$/.test(i) ? i : "apps"
  }
  return (ICONS[row.category] || ["apps"])[0]
}

function tint(row) {
  if (row.origin !== "launcher") return (ICONS[row.category] || ["", "neutral"])[1]
  let n = 0
  for (const c of String(row.category)) n += c.charCodeAt(0)
  return TINTS[n % TINTS.length]
}

// the header's `nagi` line for the cursor's cell
function hint(row, cell) {
  if (!row || !row.editable) return "nagi keys list"
  if (cell === "alias") return "nagi launcher config alias " + row.id + " " + (row.alias || "none")
  if (cell === "check") return "nagi keys " + (row.enabled ? "off " : "on ") + row.id
  if (cell === "revert") return "nagi keys reset " + row.id
  return "nagi keys set " + row.id + " '" + (row.keys || "none") + "'"
}
