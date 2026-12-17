// The dock's badges, pure: which dock app a notification belongs to, and how many each
// app shows. Plain JS with no Qt globals (tests/dock/badges.test.mjs). Identity is the
// model's: functions take `match(a, b)`, which DockState passes as model.js's isAppMatch.
//
// A notification: { id, appName, desktopEntry, time, read }
//   appName       the D-Bus app name ("Firefox", "foot", "com.mitchellh.ghostty")
//   desktopEntry  the "desktop-entry" hint, or ""
// An app (a dock entry): { id, name, appIds: [the app ids and desktop ids of its windows] }
//
// The approach: the spelling as given first, then the words of a compound id
// ("ghostty-gui" → ghostty, "com.mitchellh.ghostty" → ghostty), never a prefix ("foot" is
// never "footclient").

// words of a compound id that name no app on their own
const GENERIC = ["app", "bin", "cli", "gui", "desktop", "client", "open", "org", "com", "net",
  "io", "dev", "www", "github", "gnome", "kde", "freedesktop", "mozilla"]

function _norm(s) {
  if (s === null || s === undefined) return ""
  return String(s).trim().replace(/\.desktop$/i, "").toLowerCase()
}

// the words of an id: split on . - _ and spaces; generic ones and 1–2 letters dropped
function words(id) {
  const n = _norm(id)
  if (!n) return []
  const out = []
  for (const w of n.split(/[.\-_\s]+/))
    if (w.length >= 3 && GENERIC.indexOf(w) < 0 && out.indexOf(w) < 0) out.push(w)
  return out
}

function _arr(list) {
  if (Array.isArray(list)) return list
  if (!list || typeof list !== "object" || typeof list.length !== "number") return []
  const out = []
  for (let i = 0; i < list.length; i++) out.push(list[i])
  return out
}

// does `spelling` name `app` exactly: its id, one of its windows' ids (the model's
// identity), or its display name (any case)?
function _names(app, spelling, match) {
  const s = _norm(spelling)
  if (!s) return false
  if (match(app.id, s)) return true
  for (const a of _arr(app.appIds)) if (a && match(a, s)) return true
  return _norm(app.name) === s
}

// the id of the dock app the notification belongs to, or "".
//   1. its desktop entry, then its app name, as given (first app in dock order)
//   2. else each word of those ids, in order, against the apps' ids and names, exactly
function ownerOf(n, apps, match) {
  if (!n) return ""
  const list = _arr(apps)
  const given = [n.desktopEntry, n.appName].filter(s => _norm(s) !== "")
  for (const s of given)
    for (const app of list) if (_names(app, s, match)) return app.id
  for (const s of given)
    for (const w of words(s))
      for (const app of list) if (_names(app, w, match)) return app.id
  return ""
}

// { appId: count } for the apps with a badge. A notification counts when it is unread,
// came after the app's last clear (clearedAt[appId], ms; none = 0) and its app doesn't
// have focus now (focusedId). Apps with no count are left out.
function counts(notifications, apps, clearedAt, focusedId, match) {
  const out = {}
  const cleared = clearedAt || {}
  for (const n of _arr(notifications)) {
    if (!n || n.read) continue
    const id = ownerOf(n, apps, match)
    if (!id || id === focusedId) continue
    if ((n.time || 0) <= (cleared[id] || 0)) continue
    out[id] = (out[id] || 0) + 1
  }
  return out
}

// the badge's text: the count, "9+" past nine (the square fits one or two characters)
function label(count) {
  const c = Math.floor(Number(count) || 0)
  return c <= 0 ? "" : c > 9 ? "9+" : String(c)
}
