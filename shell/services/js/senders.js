// Which installed app sent a notification (services/NotificationClick.qml). Only by whole names: a
// wrong guess would bring some other app's window. Plain JS, no Qt globals, no imports.
//
// An app: { id, startupClass, name, exec, terminal, categories: [] }, as its desktop entry says.

function _same(a, b) {
  return typeof a === "string" && a !== "" && a.toLowerCase() === b.toLowerCase()
}

// The one app called `name`: by its id, else its StartupWMClass, else its Name. Two at one of these
// steps: no certainty, none
function _one(apps, name, keys) {
  for (const k of keys) {
    const found = apps.filter(a => _same(a[k], name))
    if (found.length > 0) return found.length === 1 ? found[0] : null
  }
  return null
}

// a program in the terminal has no window that can be told from the others, Nagi has none to go to
function _usable(app, own) {
  return app !== null && !app.terminal && !own.some(o => _same(o, app.id)) ? app : null
}

// desktop: the `desktop-entry` hint ("" none), what decides when there is one; sender: the name sent;
// own: Nagi's ids → the app, or null
function appOf(apps, desktop, sender, own) {
  // as it is first: org.telegram.desktop is a whole id
  const hint = String(desktop || "").replace(/^.*\//, "")
  if (hint !== "") return _usable(_one(apps, hint, ["id", "startupClass"]) || _one(apps, hint.replace(/\.desktop$/i, ""), ["id", "startupClass"]), own)
  const name = String(sender || "").trim()
  return name === "" ? null : _usable(_one(apps, name, ["id", "startupClass", "name"]), own)
}

// the site a web app's command opens ("" it isn't one): host, and the port when it has one
function siteOf(exec) {
  const m = /(?:--app=|\bnagi launch webapp\s+)["']?https?:\/\/(?:[^\/?#@\s"']*@)?([^\/?#\s"']+)/i.exec(String(exec || ""))
  return m ? m[1].toLowerCase() : ""
}

// Chromium sends a web page's notification, a `--app=` window's too, in the browser's name; the
// body starts with the site, then an empty line (older ones: a link). The site, "" when it doesn't
function originOf(body) {
  const m = /^(?:<a [^>]*>)?([a-z0-9.-]+(?::\d+)?)(?:<\/a>)?(?:\r?\n\r?\n|\s*$)/i.exec(String(body || ""))
  return m ? m[1].toLowerCase() : ""
}

// the web apps whose notification this may be: only from a browser, only of that very site
function webAppsOf(apps, browser, body) {
  const site = browser && (browser.categories || []).indexOf("WebBrowser") >= 0 ? originOf(body) : ""
  return site === "" ? [] : apps.filter(a => siteOf(a.exec) === site)
}

// where a click goes. windows: the app's, [{ address, focusedAt, asked }] (asked: it asks for attention,
// the later the higher, 0 no); active: the focused window. The app in front: it stays. Else the one
// that asks, else the last used → { action: open | focus | stay, address }
function target(windows, active) {
  if (windows.length === 0) return { action: "open", address: "" }
  if (windows.some(w => w.address === active)) return { action: "stay", address: "" }
  const rank = (a, b) => (b.asked || 0) - (a.asked || 0) || (b.focusedAt || 0) - (a.focusedAt || 0)
  return { action: "focus", address: windows.slice().sort(rank)[0].address }
}

// Hyprland's `openwindow>>ADDRESS,WORKSPACE,CLASS,TITLE` → { address, cls } or null
function openedEvent(data) {
  const p = String(data).split(",")
  return p.length >= 3 && /^[0-9a-f]+$/i.test(p[0]) ? { address: p[0], cls: p[2] } : null
}
