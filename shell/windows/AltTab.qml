pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import qs
import qs.services
import qs.components.thumbnails
import "js/alttab.js" as A
import "js/switcher.js" as K

// Alt-tab's state (`nagi alttab …`; the view is AltTabWindow). `shown` comes
// motion.altTabDelay after it opens: a quick tap switches without drawing anything. The logic is js/alttab.js: the order is
// Windows.mru, frozen while open; commit goes through Windows.activate (a minimized window
// is restored, as from the dock). Log lines start with "alttab:".
// The keys (default/hypr/switcher.lua) come as events on Hyprland's socket, in the order they
// were made: next / prev (a press), repeat (Tab held), up (Tab let go), release (ALT let go).
// What is chosen is what the eye saw: a repeat not on the screen yet is taken back when the key
// goes up, and while one waits to be drawn no other comes. A press always counts.
Singleton {
  id: root

  // null while closed, else a session of js/alttab.js
  property var session: null
  readonly property bool open: session !== null
  readonly property string selected: A.selected(session)
  readonly property int index: session ? session.index : -1
  // the session's windows; replaced only when they change, so the view keeps its captures
  property var items: []
  property bool shown: false

  // the repeat not drawn yet: { serial (Drawn), from (the window selected before it) }, or null
  property var _step: null
  readonly property Drawn timing: Drawn {}

  onSessionChanged: {
    const next = session ? session.items : []
    if (next.join(" ") !== root.items.join(" ")) root.items = next
  }

  onOpenChanged: {
    if (open) {
      delay.restart()
    } else {
      delay.stop()
      letGo.stop()
      root._step = null
      root.shown = false
    }
  }

  property real _openedAt: 0
  Timer {
    id: delay
    interval: Theme.motion.altTabDelay
    onTriggered: {
      if (!root.open) return
      root.shown = true
      root.timing.asked("open", root._openedAt)
    }
  }

  // from the view: a frame made at `serial` went out
  function drawn(serial) {
    root.timing.drawn(serial)
    if (root._step && serial >= root._step.serial) root._step = null
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name !== "custom") return
      const e = K.parse(event.data)
      if (!e || e.view !== "alttab") return
      const refused = root._key(e.action, e.arg)
      if (refused !== "") console.info("alttab: " + refused)
    }
  }

  function _key(action, arg) {
    switch (action) {
    case "repeat": {
      if (!root.shown || root._step || root.timing.seen < root.timing.serial) return ""
      const from = root.selected
      root._move(arg === "prev" ? -1 : 1)
      root._step = { serial: root.timing.serial, from: from }
      return ""
    }
    case "up":
      root._takeBack()
      return ""
    case "release":
      root._takeBack()
      return root.open ? root._commit() : ""
    }
    return root.command(action, arg)
  }

  function _takeBack() {
    if (!root._step) return
    const at = root.items.indexOf(root._step.from)
    root._step = null
    if (at >= 0) root.select(at)
  }

  // the view saw ALT go up: Hyprland's word for it is on its way, and this is only for when it
  // isn't (its config was read again while ALT was held)
  function altUp() {
    if (root.open) letGo.restart()
  }
  Timer {
    id: letGo
    interval: Theme.motion.layerCloseWait
    onTriggered: root._key("release", "")
  }

  // action: open | next | prev | commit | cancel | close (the selected window) | release
  // (ALT let go: commit; closed, nothing); filters ("" or "workspace", "app", or
  // both, space separated) count only when it opens. "" on success, else an error
  function command(action: string, filters: string): string {
    switch (action) {
    case "open": return root.open ? "" : root._open(filters, false)
    case "next": return root.open ? root._move(1) : root._open(filters, false)
    case "prev": return root.open ? root._move(-1) : root._open(filters, true)
    case "commit": return root.open ? root._commit() : "alt-tab is not open"
    case "release": return root.open ? root._commit() : ""
    case "close":
      if (!root.open) return "alt-tab is not open"
      console.info("alttab: close window " + root.selected)
      return Windows.close(root.selected)
    case "cancel":
      if (!root.open) return "alt-tab is not open"
      root.session = null
      console.info("alttab: cancel")
      return ""
    }
    return "unknown action '" + action + "' (open, next, prev, commit, cancel, close or release)"
  }

  // closed first: the layer lets go of the keyboard before the focus moves
  function _commit() {
    const a = root.selected
    console.info("alttab: commit " + a + (root.shown ? "" : ", before the view showed") + root.timing.summary())
    root.session = null
    return Windows.activateAfterLayer("nagi-alttab", a)
  }

  // the pointer over a cell, and a click on it
  function select(index: int): void {
    root.session = A.select(root.session, index)
  }

  function pick(index: int): void {
    if (!root.open) return
    root.select(index)
    root.command("commit", "")
  }

  function _open(filters, reverse) {
    const f = filters.split(" ")
    // two quick taps: the window the first one chose may not have the focus yet
    const pending = Windows.pendingFocus()
    const active = pending || Windows.activeAddress
    const mru = pending ? A.withFirst(Windows.mru, pending) : Windows.mru
    const front = mru.find(w => w.address === active) || mru[0]
    const filter = {
      workspace: f.indexOf("workspace") !== -1 ? Windows.currentTarget : "",
      app: f.indexOf("app") !== -1 && front ? front.appId : ""
    }
    const s = A.open(A.candidates(mru, filter, w => Windows.homeOf(w)), active, filter, reverse)
    if (!s) return "no window to switch to"
    Overview.close()
    root._openedAt = Date.now()
    root.timing.start()
    root.session = s
    console.info("alttab: open, " + s.items.length + " windows" + (filter.workspace ? ", workspace " + filter.workspace : "")
                 + (filter.app ? ", app " + filter.app : "") + ", on " + A.selected(s))
    return ""
  }

  function _move(delta) {
    root.timing.asked("step", Date.now())
    root.session = A.step(root.session, delta)
    console.info("alttab: " + (delta > 0 ? "next" : "prev") + ", on " + root.selected)
    return ""
  }

  function cancel() {
    if (root.open) root.command("cancel", "")
  }

  Connections {
    target: Windows
    enabled: root.open
    function onWindowsChanged() {
      root.session = A.sync(root.session, Windows.windows.map(w => w.address))
      if (!root.session) console.info("alttab: closed, no window left")
    }
  }

  function json(): string {
    const s = root.session
    return JSON.stringify({ open: root.open, shown: root.shown, selected: root.selected, index: s ? s.index : -1, items: s ? s.items : [], filter: s ? s.filter : {},
                           live: s ? ThumbnailGate.liveAround(s.items.length, s.index) : [], liveRunning: ThumbnailGate.liveCount })
  }
}
