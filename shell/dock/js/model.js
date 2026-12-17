// The dock's model, pure: app identity, the entries (pinned, then open), and what a
// left click does. Plain JS with no Qt globals: DockState resolves desktop entries and
// hands plain data in; tests/dock/model.test.mjs runs it in Node.
//
// A window: { address, appId, desktopId, title, focused, focusedAt, minimized, minimizedAt }
//   appId        the Wayland app id (or Hyprland class)
//   desktopId    the desktop entry DesktopEntries.heuristicLookup found for it, or ""
//   focusedAt    a counter, higher = focused more recently (0 = never seen focused)
//   minimized    parked by services/Windows.qml (optional, default false); it still
//                belongs to its app's entry (the app counts as open)
//   minimizedAt  ms when it was minimized (0 = unknown)
// An entry: { id, pinned, windows: [window…] }, windows in the order they came.

// "Firefox.desktop " → "firefox": the form ids are compared in
function normalizeId(id) {
  if (id === null || id === undefined) return ""
  return String(id).trim().replace(/\.desktop$/i, "").toLowerCase()
}

// the last part of a reverse-DNS id ("org.mozilla.firefox" → "firefox"); "" if not one
function shortName(id) {
  const n = normalizeId(id)
  const i = n.lastIndexOf(".")
  return i > 0 && i < n.length - 1 ? n.slice(i + 1) : ""
}

// Is `id` (a pin, a desktop id) the app that window `w` (or an id string) belongs to?
// Same id after normalizing, against the window's desktop entry or its app id; or a
// reverse-DNS id against a plain one with the same last part ("org.gnome.Nautilus" /
// "nautilus"). Never two reverse-DNS ids that differ ("com.vendor.app1" / "com.vendor.app2"),
// never a prefix ("jetbrains-idea" / "jetbrains-goland"): DesktopEntries' heuristic lookup
// already maps a window class to its entry (StartupWMClass), so the model doesn't guess.
function isAppMatch(id, w) {
  const a = normalizeId(id)
  if (!a) return false
  const ids = typeof w === "object" && w !== null ? [w.desktopId, w.appId] : [w]
  for (const raw of ids) {
    const b = normalizeId(raw)
    if (!b) continue
    if (a === b) return true
    const sa = shortName(a), sb = shortName(b)
    if (sa && !sb && sa === b) return true
    if (sb && !sa && sb === a) return true
  }
  return false
}

// the id an unpinned window's entry goes by: its desktop entry, else its app id,
// else its address (a window with no id at all still gets a tile of its own)
function windowKey(w) {
  return normalizeId(w.desktopId) || normalizeId(w.appId) || "window:" + w.address
}

// pins (desktop ids, in order) + windows → { pinned: [entry…], open: [entry…] }.
// A window goes to the first pin it matches; the rest group by windowKey, in the order
// their first window came. A pin listed twice (any spelling) shows once.
function buildEntries(pins, windows) {
  const pinned = []
  const seen = {}
  for (const p of toArray(pins)) {
    const n = normalizeId(p)
    if (!n || seen[n]) continue
    seen[n] = true
    pinned.push({ id: String(p).trim().replace(/\.desktop$/i, ""), pinned: true, windows: [] })
  }
  const open = []
  const byKey = {}
  for (const w of toArray(windows)) {
    if (!w) continue
    const home = pinned.find(e => isAppMatch(e.id, w))
    if (home) {
      home.windows.push(w)
      continue
    }
    const k = windowKey(w)
    if (!byKey[k]) {
      byKey[k] = { id: w.desktopId || w.appId || k, pinned: false, windows: [] }
      open.push(byKey[k])
    }
    byKey[k].windows.push(w)
  }
  return { pinned: pinned, open: open }
}

// every entry in dock order (pinned, then open)
function allEntries(model) {
  return model.pinned.concat(model.open)
}

// the entry with this id (any spelling), or null
function findEntry(model, id) {
  const n = normalizeId(id)
  return allEntries(model).find(e => normalizeId(e.id) === n) || null
}

// What a left click on `entry` does:
//   no window             → { action: "launch" }
//   every window minimized → { action: "restore", address: the newest minimized one }
//   the app has focus     → { action: "focus", address: the window after the focused one }
//                           (cycles through the windows that aren't minimized; with one
//                           window, that window again)
//   otherwise             → { action: "focus", address: its most recently focused window
//                           that isn't minimized }
function activateTarget(entry) {
  const all = entry ? toArray(entry.windows) : []
  if (all.length === 0) return { action: "launch" }
  const ws = all.filter(w => !w.minimized)
  if (ws.length === 0) {
    let last = all[0]
    for (const w of all) if ((w.minimizedAt || 0) >= (last.minimizedAt || 0)) last = w
    return { action: "restore", address: last.address }
  }
  const i = ws.findIndex(w => w.focused)
  if (i >= 0) return { action: "focus", address: ws[(i + 1) % ws.length].address }
  let best = ws[0]
  for (const w of ws) if ((w.focusedAt || 0) > (best.focusedAt || 0)) best = w
  return { action: "focus", address: best.address }
}

// a JS array from an array or a Qt list (anything with a length); else []
function toArray(list) {
  if (Array.isArray(list)) return list
  if (!list || typeof list !== "object" || typeof list.length !== "number") return []
  const out = []
  for (let i = 0; i < list.length; i++) out.push(list[i])
  return out
}
