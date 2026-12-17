// Windows by recency, pure: the order alt-tab and the overview use. No Qt globals, no
// imports; tested in Node (tests/windows/). A window is what services/Windows.qml hands
// out: { address, appId, title, workspace, workspaceId, focusedAt, minimized }.
// focusedAt: a counter, higher = focused more recently (0 = never seen focused).

// focus counters start here, so the ones seeded from Hyprland's focus history (below it)
// are always older than any focus seen since
var SEED_BASE = 1000000

// Hyprland's `hyprctl -j clients` → { address: counter } for the windows that have a
// focusHistoryID (0 = focused last). {} for broken text.
function seedFromClients(text) {
  let list
  try {
    list = JSON.parse(text)
  } catch (e) {
    return {}
  }
  const out = {}
  if (!Array.isArray(list)) return out
  for (const c of list) {
    if (!c || typeof c.address !== "string") continue
    const n = Number(c.focusHistoryID)
    if (Number.isInteger(n) && n >= 0 && n < SEED_BASE) out[c.address] = SEED_BASE - n
  }
  return out
}

// `hyprctl -j activewindow` → its address, or "" (nothing focused, broken text)
function activeFrom(text) {
  try {
    const v = JSON.parse(text)
    return v && typeof v.address === "string" ? v.address : ""
  } catch (e) {
    return ""
  }
}

// the counters with the seed filled in where nothing was seen yet
function withSeed(focusedAt, seed) {
  return Object.assign({}, seed || {}, focusedAt || {})
}

// most recently focused first; never focused ones last, in the order given
function sortMru(windows) {
  return (windows || []).map((w, i) => ({ w: w, i: i }))
    .sort((a, b) => (b.w.focusedAt || 0) - (a.w.focusedAt || 0) || a.i - b.i)
    .map(x => x.w)
}

// The workspace a window belongs to for lists: where it is, or, minimized, where it came
// from (origins: address → { workspace: target }). A workspace target: "2", "name:web",
// "special:…"; "" unknown.
function homeOf(w, origins) {
  if (w.minimized) {
    const o = origins && origins[w.address]
    return o ? String(o.workspace) : ""
  }
  if (w.workspace.indexOf("special:") === 0) return w.workspace
  if (w.workspaceId > 0) return String(w.workspaceId)
  return w.workspace ? "name:" + w.workspace : ""
}

// the windows of workspace `target` (minimized ones included when they came from it)
function onWorkspace(windows, target, origins) {
  return (windows || []).filter(w => target !== "" && homeOf(w, origins) === target)
}

// [{ workspace: target, windows: [addresses, MRU] }], numbered workspaces first by id,
// then the rest by name; minimized windows with no known origin under ""
function byWorkspace(windows, origins) {
  const map = {}
  for (const w of sortMru(windows)) {
    const k = homeOf(w, origins)
    if (!map[k]) map[k] = []
    map[k].push(w.address)
  }
  const num = k => /^[0-9]+$/.test(k) ? Number(k) : Infinity
  return Object.keys(map).sort((a, b) => num(a) - num(b) || (a < b ? -1 : a > b ? 1 : 0))
    .map(k => ({ workspace: k, windows: map[k] }))
}

// what `nagi window list` prints, one per window: the rank is the place in the full MRU
// order (1 = last focused), whatever filter or order the list has.
// opts: { mru, workspace (target, "" = all), active (address) }
function listRows(windows, origins, opts) {
  const o = opts || {}
  const rank = {}
  sortMru(windows).forEach((w, i) => rank[w.address] = i + 1)
  let list = o.mru ? sortMru(windows) : (windows || []).slice()
  if (o.workspace) list = onWorkspace(list, o.workspace, origins)
  return list.map(w => ({
    address: w.address,
    appId: w.appId,
    title: w.title,
    workspace: w.workspace,
    workspaceId: w.workspaceId,
    minimized: !!w.minimized,
    width: w.width || 0,
    height: w.height || 0,
    origin: w.minimized ? homeOf(w, origins) : "",
    focused: w.address === o.active,
    mru: rank[w.address]
  }))
}
