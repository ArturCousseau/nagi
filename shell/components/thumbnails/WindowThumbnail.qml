import QtQuick
import Quickshell
import Quickshell.Wayland
import "js/gate.js" as Gate

// One window's picture, through the compositor (ScreencopyView on the window's Wayland
// toplevel). Generic: the dock (the frame kept when a window is minimized), later alt-tab
// and the overview.
//   toplevel   a Wayland Toplevel, or a Hyprland one (its .wayland is used); null = none
//   monitor    the window's output name for the gate ("" = take the Hyprland toplevel's,
//              else unknown: every monitor must be on)
//   live       false: one frame (asked again every retryInterval until it comes, up to
//              retries times); true: a copy on every frame of the window, while
//              ThumbnailGate allows one more (settings.json thumbnails.maxLive); over the
//              limit it takes one frame, as live false. Turning false gives the slot back
//              at once (the view keeps showing; one new frame is taken)
//   active     false = no capture held (no buffer, nothing asked)
// Out: ready (a frame is there), sourceSize (the window's size in buffer px), refused(reason)
// when the gate says no.
// The picture is the window fitted inside this item, aspect kept, centred (letterbox:
// nothing drawn around it). Never starts a capture the gate refuses (ThumbnailGate: the
// output is there and on), so Hyprland 0.56 can't abort on it.
//   refresh()                 a new frame (checks the gate again)
//   grab(width, height, cb)   the picture as an image of that many px: cb(result) with a
//                             QQuickItemGrabResult (its url shows in an Image while the
//                             result is kept), or cb(null)
Item {
  id: root

  property var toplevel: null
  property string monitor: ""
  property bool live: false
  property bool active: true
  property int retryInterval: 140
  property int retries: 6

  readonly property bool ready: view.hasContent
  readonly property size sourceSize: view.sourceSize

  readonly property var _wayland: !toplevel ? null : toplevel.wayland !== undefined ? toplevel.wayland : toplevel
  readonly property string _monitor: monitor !== "" ? monitor
    : toplevel && toplevel.monitor && toplevel.monitor.name ? toplevel.monitor.name : ""
  readonly property bool _wanted: active && _wayland !== null

  property bool _allowed: false
  property bool _liveHeld: false
  property int _tries: 0
  property int _restarts: 0
  property bool _pending: false

  signal refused(string reason)

  // several of these change together (a new toplevel): one check per tick
  on_WantedChanged: root._schedule()
  on_WaylandChanged: root._schedule()
  // let go of a live slot at once, so a thumbnail that turns live in the same change (the
  // selection moved: ThumbnailGate.liveAround) finds it free when its check runs
  onLiveChanged: {
    if (!root.live) root._releaseLive()
    root._schedule()
  }
  Component.onCompleted: root._schedule()
  Component.onDestruction: root._releaseLive()

  function refresh() {
    root._tries = 0
    root._recheck()
  }

  function grab(width, height, cb) {
    if (!view.hasContent) {
      cb(null)
      return
    }
    const ok = view.grabToImage(r => cb(r), Qt.size(width, height))
    if (!ok) cb(null)
  }

  function _schedule() {
    if (root._pending) return
    root._pending = true
    Qt.callLater(() => {
      root._pending = false
      root._recheck()
    })
  }

  function _recheck() {
    if (!root._wanted) {
      root._stop()
      return
    }
    const target = root._wayland
    ThumbnailGate.check(root._monitor, (ok, reason) => {
      // destroyed while the check ran (an overview strip cell that went away)
      if (!root || target !== root._wayland || !root._wanted) return
      if (!ok) {
        root._stop()
        root.refused(reason || "gate")
        return
      }
      if (root.live && !root._liveHeld) root._liveHeld = ThumbnailGate.acquireLive()
      if (!root.live) root._releaseLive()
      root._allowed = true
      if (!root._liveHeld) {
        root._tries = 0
        view.captureFrame()
        retry.restart()
      }
    })
  }

  function _stop() {
    retry.stop()
    root._allowed = false
    root._releaseLive()
  }

  function _releaseLive() {
    if (!root._liveHeld) return
    root._liveHeld = false
    ThumbnailGate.releaseLive()
  }

  // the capture context is set up asynchronously: a frame asked too early is lost
  Timer {
    id: retry
    interval: root.retryInterval
    repeat: true
    onTriggered: {
      if (view.hasContent || root._liveHeld || !root._allowed || ++root._tries >= root.retries) {
        stop()
        return
      }
      view.captureFrame()
    }
  }

  ScreencopyView {
    id: view
    readonly property var fit: Gate.fitSize(sourceSize.width, sourceSize.height, root.width, root.height)
    anchors.centerIn: parent
    width: hasContent && fit.width > 0 ? fit.width : root.width
    height: hasContent && fit.height > 0 ? fit.height : root.height
    captureSource: root._allowed ? root._wayland : null
    live: root._allowed && root._liveHeld
    constraintSize: Qt.size(root.width, root.height)
    // the export failed (the window went away, the output changed): try the source again,
    // at most 3 times
    onStopped: {
      if (!root._allowed || root._restarts >= 3) return
      root._restarts++
      console.info("thumbnails: capture stopped, again (" + root._restarts + ")")
      root._allowed = false
      root._schedule()
    }
  }
}
