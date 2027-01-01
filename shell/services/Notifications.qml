pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Notifications
import qs
import qs.applets

// The notification server (org.freedesktop.Notifications), what it received, the history
// and Do not disturb.
//
// Before creating the server,
// the owner of the bus name is checked (busctl): taken by another process → one warning,
// no server, the rest of the shell runs as usual. After creating it, the owner is checked
// again; the result is in `serverState`.
//
// Model: `entries`, the history, oldest first, as plain data (no live object):
//   id (Nagi's own, not the D-Bus id: that one starts over with every server, and the
//   history outlives it), appName, desktopEntry (the "desktop-entry" hint, or ""; the
//   dock's badges match apps with it), iconName (as sent, for the history file), appIcon
//   (resolved image URL or ""), image (URL or ""), preview (a file path or ""), summary, body (as sent, markup included),
//   urgency ("low" | "normal" | "critical"), actions [{ id, text }] ("default" included),
//   time (ms since epoch), read, timeout (the app's expire timeout in ms; 0 = none given),
//   live (the D-Bus notification is still open: actions can still be invoked)
// The live Notification objects stay in `_live` (Nagi id → object), outside the model.
//
// History: kept in $NAGI_STATE_DIR (default $XDG_STATE_HOME/nagi, ~/.local/state/nagi)
// /notifications.json: app, desktop (entry hint), icon (name), title, body, urgency, time,
// read. No actions or images: entries loaded from it have no default action. At most
// historyLimit (100) entries and historyDays (7) days: older ones drop on load and as new
// ones come. Written atomically
// (temp file + rename) historySaveDelay ms after the last change, and right away on clear.
// A broken file: a warning, an empty history, the shell runs on (the file is replaced at
// the next write). Do not disturb lives in dnd.json in the same folder.
// The shell stops writing them when another process owns the bus name.
//
// What happens to one:
//   arrives                       → entry (unread) + toast (shown, or waiting in the queue).
//                                   Do not disturb: no toast, unless critical.
//                                   Panel open: no toast at all; the panel lists it at the
//                                   top, read, except a critical one: it stays unread (the
//                                   dot stays until the panel is opened again).
//   toast time runs out           → toast hides; the entry stays, unread. When the app gave its
//                                   own expire timeout, the notification also expires on D-Bus.
//   dismiss (×, `nagi notify dismiss`) → toast and entry gone, D-Bus "dismissed"
//   action                        → the action is invoked, then dismiss
//   body click                    → the default action if any, dismiss, and the app's window gets the
//                                   focus (NotificationClick)
//   the app closes it             → toast and entry gone
//   replaces-id                   → the entry is updated in place, its toast restarts
// Toasts: `toastModel` (shown, newest first, at most notification.maxVisible) and `queue`
// (waiting, first in first out). When a shown toast leaves, the first waiting one comes in.
// A critical one jumps the queue: with the stack full it comes in on top at once, and the
// oldest shown non-critical card goes back to the front of the queue with its time frozen
// (it resumes from there). All shown cards critical: it waits, ahead of the non-critical ones.
// Opening the panel marks everything read and takes every toast off the screen (they are
// in the list it shows). Turning Do not disturb on drops the waiting non-critical toasts.
Singleton {
  id: root

  // "checking" | "active" | "unavailable" (the name is taken)
  property string serverState: "checking"

  property var entries: []
  readonly property int unreadCount: entries.reduce((n, e) => n + (e.read ? 0 : 1), 0)
  readonly property bool hasUnread: unreadCount > 0

  // shown toasts, newest first: { nid }
  property ListModel toastModel: ListModel {}
  // waiting toasts (ids), oldest first
  property var queue: []

  // replaces-id: the shown toast for this id restarts its time
  signal refreshed(int id)
  // a critical toast pushes this one back to the queue: the card saves its time left
  signal bumping(int id)

  // Do not disturb: only critical notifications show as toasts
  property bool dnd: false
  // the bell's panel is open (set by applets/notifications/Panel.qml)
  property bool panelOpen: false

  readonly property string stateDir: {
    const own = Quickshell.env("NAGI_STATE_DIR")
    if (own) return own
    const xdg = Quickshell.env("XDG_STATE_HOME")
    return (xdg ? xdg : Quickshell.env("HOME") + "/.local/state") + "/nagi"
  }
  readonly property string historyPath: stateDir + "/notifications.json"
  readonly property string dndPath: stateDir + "/dnd.json"
  readonly property int historyLimit: 100
  readonly property int historyDays: 7
  readonly property int historySaveDelay: 500
  // this shell keeps the history: the bus name is not someone else's
  readonly property bool persist: serverState !== "unavailable"

  property var _live: ({})
  // id → time left (0–1) of a toast pushed back by a critical one
  property var _saved: ({})
  property var _server: null
  property int _nextId: 1
  // creating the server after a hot reload: it hands back what it still tracks
  property bool _restoring: false
  // the history file was read: from now on, changes are written
  property bool _loaded: false

  // ------------------------------------------------------------ queries

  function get(id) {
    return root.entries.find(e => e.id === id) || null
  }

  function toastState(id) {
    for (let i = 0; i < root.toastModel.count; i++)
      if (root.toastModel.get(i).nid === id) return "shown"
    return root.queue.indexOf(id) >= 0 ? "waiting" : "hidden"
  }

  // `nagi notify list --json`
  function json() {
    return JSON.stringify(root.entries.map(e => ({
      id: e.id, app: e.appName, desktop: e.desktopEntry || "", summary: e.summary, body: e.body, urgency: e.urgency,
      actions: e.actions, timeout: e.timeout, time: new Date(e.time).toISOString(), read: e.read,
      live: e.live, toast: root.toastState(e.id),
      // waiting after a critical pushed it back: ms it will still show
      frozenMs: root._saved[e.id] !== undefined
        ? Math.round(root._saved[e.id] * (e.timeout > 0 ? e.timeout : Theme.notification.timeout)) : null
    })))
  }

  // The body as StyledText, keeping only <b>, <i> and <a href>: other tags are dropped,
  // stray "<" and "&" escaped, newlines become <br>, tags left open are closed.
  function richBody(body) {
    const fixAmp = t => t.replace(/&(?!(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);)/g, "&amp;")
    const text = t => fixAmp(t).replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>")
    const re = /<\s*(\/?)\s*([a-zA-Z]+)([^>]*)>/g
    const open = []
    let out = ""
    let last = 0
    let m
    while ((m = re.exec(body)) !== null) {
      out += text(body.slice(last, m.index))
      last = re.lastIndex
      const closing = m[1] === "/"
      const tag = m[2].toLowerCase()
      if (tag !== "b" && tag !== "i" && tag !== "a") continue
      if (closing) {
        const at = open.lastIndexOf(tag)
        if (at < 0) continue
        while (open.length > at) out += "</" + open.pop() + ">"
      } else if (tag === "a") {
        const h = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[3])
        const href = h ? (h[1] !== undefined ? h[1] : h[2]) : ""
        out += "<a href=\"" + fixAmp(href).replace(/"/g, "&quot;") + "\">"
        open.push("a")
      } else {
        out += "<" + tag + ">"
        open.push(tag)
      }
    }
    out += text(body.slice(last))
    while (open.length > 0) out += "</" + open.pop() + ">"
    return out
  }

  // ------------------------------------------------------------ actions

  // × on the toast, `nagi notify dismiss <id>`: "" or an error
  function dismiss(id) {
    if (!root.get(id)) return "no notification " + id
    const n = root._live[id]
    root._forget(id)
    if (n) n.dismiss()
    return ""
  }

  function dismissAll() {
    root.entries.map(e => e.id).forEach(id => root.dismiss(id))
  }

  // a toast's action button, the body click ("default"), `nagi notify action`: "" or an error.
  // Not resident → dismissed after.
  function invoke(id, actionId) {
    const e = root.get(id)
    if (!e) return "no notification " + id
    const n = root._live[id]
    if (!n) return "notification " + id + " is closed: its actions are gone"
    const a = n.actions.find(x => x.identifier === actionId)
    if (!a) return "notification " + id + " has no action \"" + actionId + "\""
    const resident = n.resident
    a.invoke()
    if (!resident && root.get(id)) root.dismiss(id)
    return ""
  }

  // a click led to an app (ClickGuard)
  signal openedByClick()

  // the card's and the list's click: activate(), and a second quick click goes nowhere
  function click(id) {
    const e = root.get(id)
    if (e && NotificationClick.senderOf(e)) root.openedByClick()
    root.activate(id, true)
  }

  // body click, `nagi notify open <id>`: "" or an error. The default action while it can still be
  // invoked, then dismiss; and the app's window comes to the front (NotificationClick). An app that
  // can't be told for sure, or Nagi: only that. pointer: a real click, the pointer may follow the window
  function activate(id, pointer) {
    const e = root.get(id)
    if (!e) return "no notification " + id
    const n = root._live[id]
    const action = !!n && n.actions.some(a => a.identifier === "default")
    const sender = NotificationClick.senderOf(e)
    // the list closes first: a panel gives the keyboard back to the window it came from
    if (root.panelOpen && (action || sender)) Panels.close("notifications", "notification opened")
    if (!action) root.dismiss(id)
    else if (sender) NotificationClick.expect(sender, pointer)
    const err = action ? root.invoke(id, "default") : ""
    if (!action && sender) NotificationClick.go(sender, pointer)
    return err
  }

  // the toast's own time ran out
  function timedOut(id) {
    root._hideToast(id)
    const e = root.get(id)
    const n = root._live[id]
    // the app asked for this timeout: the notification expires for it too
    if (e && n && e.timeout > 0) n.expire()
  }

  function saveRemaining(id, fraction) {
    root._saved[id] = Math.max(0, Math.min(1, fraction))
  }

  // the saved time left (0–1) for a toast coming back, or 1; forgets it
  function takeSaved(id) {
    const v = root._saved[id]
    delete root._saved[id]
    return v === undefined ? 1 : v
  }

  function markRead(id) {
    root._patch(id, { read: true })
  }

  function markAllRead() {
    root.entries = root.entries.map(e => e.read ? e : Object.assign({}, e, { read: true }))
  }

  // `nagi notify clear`, the panel's "Clear all": every entry gone (open ones dismissed on
  // D-Bus), and the history file written now
  function clear() {
    root.dismissAll()
    root._save()
  }

  // written even when it doesn't change (a broken dnd.json gets fixed)
  function setDnd(on) {
    if (root.persist) dndFile.setText(JSON.stringify({ enabled: on }) + "\n")
    if (root.dnd === on) return
    root.dnd = on
    console.info("notifications: do not disturb " + (on ? "on" : "off"))
    // the waiting non-critical toasts won't come in any more (they stay in the history)
    if (on) root.queue = root.queue.filter(q => root._isCritical(q))
  }

  // the panel opens (true) or closes: open = everything read, no toast on screen
  function setPanelOpen(open) {
    root.panelOpen = open
    if (!open) return
    root.markAllRead()
    root.queue = []
    root._saved = {}
    root.toastModel.clear()
  }

  // ------------------------------------------------------------ model

  function _urgency(u) {
    return u === NotificationUrgency.Critical ? "critical" : u === NotificationUrgency.Low ? "low" : "normal"
  }

  function _iconUrl(name) {
    if (!name) return ""
    if (name.startsWith("/")) return "file://" + name
    if (name.indexOf("://") >= 0) return name
    return Quickshell.iconPath(name, true)
  }

  // the icon's name (or path) as the app gave it, else its desktop entry's
  function _iconName(n) {
    if (n.appIcon && root._iconUrl(n.appIcon) !== "") return n.appIcon
    if (n.desktopEntry) {
      const d = DesktopEntries.heuristicLookup(n.desktopEntry)
      if (d && d.icon) return d.icon
    }
    return n.appIcon || ""
  }

  // the Nagi id of a live notification, 0 when unknown
  function _idOf(n) {
    for (const k of Object.keys(root._live))
      if (root._live[k] === n) return Number(k)
    return 0
  }

  function _data(n) {
    const iconName = root._iconName(n)
    return {
      appName: n.appName || "",
      desktopEntry: n.desktopEntry || "",
      iconName: iconName,
      appIcon: root._iconUrl(iconName),
      image: n.image || "",
      // a file to show big (hint x-nagi-preview: `nagi capture`'s notice); not kept in the history
      preview: n.hints && typeof n.hints["x-nagi-preview"] === "string" ? n.hints["x-nagi-preview"] : "",
      summary: n.summary || "",
      body: n.body || "",
      urgency: root._urgency(n.urgency),
      actions: n.actions.map(a => ({ id: a.identifier, text: a.text })),
      // ms (Quickshell passes the D-Bus value on); 0 and -1: no timeout from the app
      timeout: n.expireTimeout > 0 ? Math.round(n.expireTimeout) : 0
    }
  }

  function _patch(id, patch) {
    root.entries = root.entries.map(e => e.id === id ? Object.assign({}, e, patch) : e)
  }

  // restoring: rebuilding after a hot reload; an entry of the history that matches it
  // (same app, title and body, not live) takes it back instead of a new entry and toast
  function _add(n, restoring) {
    if (root._idOf(n) !== 0) {
      root._replaced(n)
      return
    }
    const data = root._data(n)
    // arriving with the panel open: read, unless critical
    const seen = root.panelOpen && data.urgency !== "critical"
    let id = 0
    if (restoring) {
      for (let i = root.entries.length - 1; i >= 0 && id === 0; i--) {
        const e = root.entries[i]
        if (!e.live && e.appName === data.appName && e.summary === data.summary && e.body === data.body) id = e.id
      }
    }
    const fresh = id === 0
    if (fresh) id = root._nextId++
    root._live[id] = n
    n.closed.connect(reason => root._closed(id, reason))
    // replaces-id comes as property changes on the same object; one update per batch
    const changed = () => Qt.callLater(root._replaced, n)
    n.summaryChanged.connect(changed)
    n.bodyChanged.connect(changed)
    n.appIconChanged.connect(changed)
    n.imageChanged.connect(changed)
    n.urgencyChanged.connect(changed)
    n.actionsChanged.connect(changed)
    n.expireTimeoutChanged.connect(changed)
    if (!fresh) {
      root._patch(id, Object.assign(data, { live: true }))
      return
    }
    root.entries = root.entries.concat([Object.assign(data, { id: id, time: Date.now(), read: seen, live: true })])
    root._prune()
    root._showToast(id)
  }

  function _replaced(n) {
    const id = root._idOf(n)
    if (id === 0 || !root.get(id)) return
    const data = root._data(n)
    root._patch(id, Object.assign(data, { time: Date.now(), read: root.panelOpen && data.urgency !== "critical" }))
    delete root._saved[id]
    if (root.toastState(id) === "shown") root.refreshed(id)
    else if (root.toastState(id) === "hidden") root._showToast(id)
  }

  function _closed(id, reason) {
    delete root._live[id]
    if (reason === NotificationCloseReason.CloseRequested) {
      root._forget(id)
    } else {
      root._hideToast(id)
      root._patch(id, { live: false })
    }
  }

  function _forget(id) {
    root._hideToast(id)
    delete root._saved[id]
    root.entries = root.entries.filter(e => e.id !== id)
  }

  function _isCritical(id) {
    const e = root.get(id)
    return e !== null && e.urgency === "critical"
  }

  function _showToast(id) {
    // history only: Do not disturb (critical ones still show), or the panel lists it
    if (root.panelOpen || (root.dnd && !root._isCritical(id))) return
    if (root.toastModel.count < Theme.notification.maxVisible) {
      root.toastModel.insert(0, { nid: id })
      return
    }
    if (!root._isCritical(id)) {
      root.queue = root.queue.concat([id])
      return
    }
    // critical, stack full: push the oldest shown non-critical card back to the queue front
    for (let i = root.toastModel.count - 1; i >= 0; i--) {
      const shown = root.toastModel.get(i).nid
      if (root._isCritical(shown)) continue
      root.bumping(shown)
      root.toastModel.remove(i)
      root.queue = [shown].concat(root.queue)
      root.toastModel.insert(0, { nid: id })
      return
    }
    // every shown card is critical: wait ahead of the non-critical ones
    const at = root.queue.findIndex(q => !root._isCritical(q))
    const q = root.queue.slice()
    q.splice(at < 0 ? q.length : at, 0, id)
    root.queue = q
  }

  function _hideToast(id) {
    root.queue = root.queue.filter(q => q !== id)
    for (let i = 0; i < root.toastModel.count; i++) {
      if (root.toastModel.get(i).nid !== id) continue
      root.toastModel.remove(i)
      if (root.queue.length > 0) {
        const next = root.queue[0]
        root.queue = root.queue.slice(1)
        root.toastModel.insert(0, { nid: next })
      }
      return
    }
  }

  // ------------------------------------------------------------ history

  // drop entries older than historyDays, then the oldest past historyLimit; open ones that
  // drop are dismissed on D-Bus
  function _prune() {
    const cutoff = Date.now() - root.historyDays * 24 * 3600 * 1000
    let keep = root.entries.filter(e => e.time >= cutoff)
    if (keep.length > root.historyLimit) keep = keep.slice(keep.length - root.historyLimit)
    if (keep.length === root.entries.length) return 0
    const kept = keep.map(e => e.id)
    const gone = root.entries.filter(e => kept.indexOf(e.id) < 0)
    root.entries = keep
    for (const e of gone) {
      root._hideToast(e.id)
      delete root._saved[e.id]
      const n = root._live[e.id]
      delete root._live[e.id]
      if (n) n.dismiss()
    }
    return gone.length
  }

  function _load() {
    root._loadDnd()
    const text = historyFile.text()
    const fail = why => console.warn("notifications: " + root.historyPath + " " + why + "; starting with an empty history")
    let raw = null
    if (text !== "") {
      try {
        raw = JSON.parse(text)
      } catch (e) {
        fail("is not valid JSON (" + e.message + ")")
      }
      if (raw !== null && !(raw && Array.isArray(raw.items))) {
        fail("has no \"items\" list")
        raw = null
      }
    }
    const str = v => typeof v === "string" ? v : ""
    const list = []
    let bad = 0
    for (const it of raw ? raw.items : []) {
      const time = it && typeof it.time === "string" ? Date.parse(it.time)
                 : it && typeof it.time === "number" ? it.time : NaN
      if (!isFinite(time)) {
        bad++
        continue
      }
      list.push({
        appName: str(it.app), desktopEntry: str(it.desktop), iconName: str(it.icon), appIcon: root._iconUrl(str(it.icon)),
        image: "", preview: "", summary: str(it.title), body: str(it.body),
        urgency: ["low", "normal", "critical"].indexOf(it.urgency) >= 0 ? it.urgency : "normal",
        actions: [], time: time, read: it.read === true, timeout: 0, live: false
      })
    }
    if (bad > 0) console.warn("notifications: " + root.historyPath + ": " + bad + " entries without a valid time, skipped")
    list.sort((a, b) => a.time - b.time)
    for (const e of list) e.id = root._nextId++
    root.entries = list
    const dropped = root._prune()
    if (raw) console.info("notifications: history: " + root.entries.length + " loaded" + (dropped > 0 ? ", " + dropped + " dropped (older than " + root.historyDays + " days or past " + root.historyLimit + ")" : ""))
    root._loaded = true
    // a broken file stays as it is until the next change replaces it
    if (dropped > 0) root._save()
  }

  function _loadDnd() {
    const text = dndFile.text()
    if (text === "") return
    try {
      root.dnd = JSON.parse(text).enabled === true
    } catch (e) {
      console.warn("notifications: " + root.dndPath + " is not valid JSON (" + e.message + "); do not disturb off")
    }
  }

  function _save() {
    saveTimer.stop()
    if (!root._loaded || !root.persist) return
    const items = root.entries.map(e => ({
      app: e.appName, desktop: e.desktopEntry || "", icon: e.iconName, title: e.summary, body: e.body, urgency: e.urgency,
      time: new Date(e.time).toISOString(), read: e.read
    }))
    historyFile.setText(JSON.stringify({ version: 1, items: items }, null, 1) + "\n")
  }

  onEntriesChanged: if (root._loaded && root.persist) saveTimer.restart()

  Timer {
    id: saveTimer
    interval: root.historySaveDelay
    onTriggered: root._save()
  }

  // blockWrites: a write finishes before setText returns (also on shutdown, below);
  // atomicWrites: a temp file in the same folder, renamed over the old one
  FileView {
    id: historyFile
    path: root.historyPath
    blockLoading: true
    blockWrites: true
    atomicWrites: true
    printErrors: false
    onSaveFailed: error => console.warn("notifications: could not write " + root.historyPath + " (" + FileViewError.toString(error) + ")")
  }

  FileView {
    id: dndFile
    path: root.dndPath
    blockLoading: true
    blockWrites: true
    atomicWrites: true
    printErrors: false
    onSaveFailed: error => console.warn("notifications: could not write " + root.dndPath + " (" + FileViewError.toString(error) + ")")
  }

  // the folder, before the first write
  Process {
    id: makeDir
    command: ["mkdir", "-p", root.stateDir]
  }

  Component.onDestruction: if (saveTimer.running) root._save()

  // ------------------------------------------------------------ server

  Component {
    id: serverComponent

    NotificationServer {
      keepOnReload: true
      bodySupported: true
      bodyMarkupSupported: true
      bodyHyperlinksSupported: true
      bodyImagesSupported: false
      actionsSupported: true
      actionIconsSupported: false
      imageSupported: true
      inlineReplySupported: false
      persistenceSupported: false

      onNotification: n => {
        n.tracked = true
        root._add(n, root._restoring)
      }
    }
  }

  // owner of the name: "u <pid>" on stdout; no owner → exit code != 0
  Process {
    id: ownerCheck

    property bool after: false
    command: ["busctl", "--user", "call", "org.freedesktop.DBus", "/org/freedesktop/DBus",
              "org.freedesktop.DBus", "GetConnectionUnixProcessID", "s", "org.freedesktop.Notifications"]
    stdout: StdioCollector { id: ownerOut }
    stderr: StdioCollector { id: ownerErr }

    onExited: code => {
      const m = /^u (\d+)/.exec(ownerOut.text.trim())
      const owner = code === 0 && m ? Number(m[1]) : 0
      const self = Quickshell.processId
      if (!after) {
        if (owner !== 0 && owner !== self) {
          root.serverState = "unavailable"
          console.warn("notifications: org.freedesktop.Notifications is owned by pid " + owner + "; running without a notification server")
          return
        }
        root._start()
        return
      }
      if (owner === self) {
        root.serverState = "active"
        console.info("notifications: server registered as org.freedesktop.Notifications")
      } else {
        root.serverState = "unavailable"
        console.warn("notifications: could not register org.freedesktop.Notifications (owner: " + (owner || "none") + "); running without a notification server")
      }
    }
  }

  Timer {
    id: verify
    interval: 500
    onTriggered: {
      ownerCheck.after = true
      ownerCheck.running = true
    }
  }

  function _start() {
    if (root._server) return
    // kept across hot reloads: what the server still tracks comes back (re-sent while it is
    // created, and listed in trackedNotifications), matched to the history's entries
    root._restoring = true
    root._server = serverComponent.createObject(root)
    for (const n of root._server.trackedNotifications.values)
      if (root._idOf(n) === 0) root._add(n, true)
    root._restoring = false
    verify.restart()
  }

  Component.onCompleted: {
    makeDir.running = true
    root._load()
    ownerCheck.running = true
  }
}
