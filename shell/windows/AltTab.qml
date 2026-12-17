pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.services
import qs.components.thumbnails
import "js/alttab.js" as A

// Alt-tab's state (`nagi alttab …`; the view is AltTabWindow). `shown` comes
// motion.altTabDelay after it opens: a quick tap switches without drawing anything. The logic is js/alttab.js: the order is
// Windows.mru, frozen while open; commit goes through Windows.activate (a minimized window
// is restored, as from the dock). Log lines start with "alttab:".
// Hyprland's watch of the left ALT (`nagi alttab release`, default/hypr/bindings.lua) never calls the
// shell: bin/nagi writes the time to _releasePath and exits. It is read when alt-tab opens and
// watched while it is open: a release from motion.altTabDelay before the open on commits.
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

  // when it last closed, and when ALT was last released while closed (ms; js/alttab.js)
  property real _closedAt: 0
  property real _strayAt: 0
  // a release this soon after a close is the same release arriving twice
  readonly property int _echo: 500

  onSessionChanged: {
    const next = session ? session.items : []
    if (next.join(" ") !== root.items.join(" ")) root.items = next
  }

  // the release file bin/nagi writes (µs), per Hyprland instance (nested has its own)
  readonly property string _releasePath: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/nagi-alttab-"
    + (Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") || "none") + ".release"
  // the newest release time read from it (ms)
  property real _releaseSeen: 0
  // when the command that opens it started (ms; set by the IPC, 0 = unknown): a release
  // from then on is the same quick tap. Unknown: motion.altTabDelay before the open
  property real invokedAt: 0
  property real _openedAt: 0

  FileView {
    id: released
    path: root._releasePath
    blockLoading: true
    printErrors: false
    watchChanges: root.open
    // a file that isn't there can't be watched
    onLoadFailed: Qt.callLater(() => released.setText("0\n"))
    onFileChanged: reload()
    // while open, a newer time is ALT let go: from _openedAt on (a quick tap: the open
    // command's start), and not the echo of the last close. The read is async: also at the open.
    onLoaded: {
      if (!root.open) return
      const t = root._releaseRead()
      if (t > 0 && t >= root._openedAt && A.releaseIsStray(t, root._closedAt, root._echo)) {
        console.info("alttab: release (bind)")
        root.command("release", "")
      }
    }
  }

  // a release newer than the last one read, in ms; else 0
  function _releaseRead() {
    const t = Number(String(released.text()).trim()) / 1000
    if (!(t > root._releaseSeen)) return 0
    root._releaseSeen = t
    return t
  }

  onOpenChanged: {
    if (open) {
      delay.restart()
    } else {
      delay.stop()
      root.shown = false
      root._closedAt = Date.now()
    }
  }

  Timer {
    id: delay
    interval: Theme.motion.altTabDelay
    onTriggered: root.shown = root.open
  }

  // action: open | next | prev | commit | cancel | close (the selected window) | release
  // (ALT let go: commit; closed, nothing); filters ("" or "workspace", "app", or
  // both, space separated) count only when it opens. "" on success, else an error
  function command(action: string, filters: string): string {
    switch (action) {
    case "open": return root.open ? "" : root._open(filters, false)
    case "next": return root.open ? root._step(1) : root._open(filters, false)
    case "prev": return root.open ? root._step(-1) : root._open(filters, true)
    case "commit": {
      if (!root.open) return "alt-tab is not open"
      return root._commit()
    }
    case "release": {
      if (root.open) return root._commit()
      const now = Date.now()
      if (A.releaseIsStray(now, root._closedAt, root._echo)) root._strayAt = now
      return ""
    }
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
    console.info("alttab: commit " + a + (root.shown ? "" : ", before the view showed"))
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
    const active = Windows.activeAddress
    const front = Windows.windows.find(w => w.address === active) || Windows.mru[0]
    const filter = {
      workspace: f.indexOf("workspace") !== -1 ? Windows.currentTarget : "",
      app: f.indexOf("app") !== -1 && front ? front.appId : ""
    }
    const s = A.open(A.candidates(Windows.mru, filter, w => Windows.homeOf(w)), active, filter, reverse)
    if (!s) return "no window to switch to"
    Overview.close()
    root._openedAt = root.invokedAt > 0 ? Math.min(root.invokedAt, Date.now()) : Date.now() - Theme.motion.altTabDelay
    root.invokedAt = 0
    root.session = s
    // a release written while closed (the quick tap): onLoaded
    released.reload()
    console.info("alttab: open, " + s.items.length + " windows" + (filter.workspace ? ", workspace " + filter.workspace : "")
                 + (filter.app ? ", app " + filter.app : "") + ", on " + A.selected(s))
    if (A.releasedAlready(Date.now(), root._strayAt, Theme.motion.altTabDelay)) {
      root._strayAt = 0
      return root._commit()
    }
    return ""
  }

  function _step(delta) {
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
