import QtQuick
import Quickshell
import Quickshell.Wayland
import "js/gate.js" as Gate

// One window's picture, through the compositor (ScreencopyView on the window's Wayland
// toplevel). Generic: the dock (the frame kept when a window is minimized), later alt-tab
// and the overview.
//   toplevel   a Wayland Toplevel; null = none. Never a Hyprland one: a binding on it can take
//              Quickshell down (services/HyprlandState)
//   monitor    the window's output name for the gate ("" = unknown: every monitor must be on)
//   live       false: one frame (asked again every retryInterval until it comes, up to
//              retries times); true: a copy on every frame of the window, while
//              ThumbnailGate allows one more (settings.json thumbnails.maxLive); over the
//              limit it takes one frame, as live false. Turning false gives the slot back
//              at once (the view keeps showing; one new frame is taken)
//   paused     true: no new frame is asked for (its window was told to close: ThumbnailGate)
//   active     false = no capture held (no buffer, nothing asked)
// Out: ready (a frame is there), sourceSize (the window's size in buffer px), refused(reason)
// when the gate says no.
//   fill       true: the picture fills this item whatever its proportion (the overview: the item
//              is the window's own shape, and leads the picture while it is resized)
// The picture is the window fitted inside this item, aspect kept, centred (letterbox:
// nothing drawn around it). Never starts a capture the gate refuses (ThumbnailGate: the
// output is there and on), so Hyprland 0.56 can't abort on it.
//   hold       true: when a capture ends (the window changed size: Hyprland refuses the frame that
//              was waited for, and Quickshell drops the picture with it, without a word), the last
//              picture stays until the next one comes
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
  property bool paused: false
  property bool fill: false
  property bool hold: false
  property int retryInterval: 140
  property int retries: 6

  readonly property bool ready: view.hasContent || root._held
  readonly property size sourceSize: view.sourceSize

  readonly property var _wayland: toplevel || null
  readonly property bool _wanted: active && _wayland !== null

  property bool _allowed: false
  property bool _liveHeld: false
  property int _tries: 0
  // a picture is kept from before the capture ended
  property bool _held: false
  property bool _pending: false

  signal refused(string reason)

  // several of these change together (a new toplevel): one check per tick
  on_WantedChanged: root._anew()
  on_WaylandChanged: root._anew()
  // let go of a live slot at once, so a thumbnail that turns live in the same change (the
  // selection moved: ThumbnailGate.liveAround) finds it free when its check runs
  onLiveChanged: {
    if (!root.live) root._releaseLive()
    root._schedule()
  }
  onPausedChanged: if (!root.paused && !view.hasContent) root._schedule()
  Component.onCompleted: root._schedule()
  Component.onDestruction: root._releaseLive()

  function _anew() {
    root._held = false
    root._tries = 0
    root._schedule()
  }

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
    ThumbnailGate.check(root.monitor, (ok, reason) => {
      // destroyed while the check ran (an overview strip cell that went away)
      if (!root || target !== root._wayland || !root._wanted || root.paused) return
      if (!ok) {
        root._stop()
        root.refused(reason || "gate")
        return
      }
      if (root.live && !root._liveHeld) root._liveHeld = ThumbnailGate.acquireLive()
      if (!root.live) root._releaseLive()
      if (view.hasContent) {
        root._allowed = true
        if (!root._liveHeld) view.captureFrame()
        return
      }
      // no picture: a capture that ended has to be made again, which asks for a frame by itself
      root._allowed = false
      root._allowed = true
      retry.restart()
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

  // no frame came, or the capture ended: made again
  Timer {
    id: retry
    interval: root.retryInterval
    onTriggered: {
      if (view.hasContent || !root._allowed || root.paused || ++root._tries >= root.retries) return
      root._recheck()
    }
  }

  // the last picture, under the view: it stops following the view as soon as that has nothing
  ShaderEffectSource {
    anchors.fill: view
    visible: root.hold && root.ready
    sourceItem: root.hold ? view : null
    live: view.hasContent
  }

  ScreencopyView {
    id: view
    readonly property var fit: Gate.fitSize(sourceSize.width, sourceSize.height, root.width, root.height)
    anchors.centerIn: parent
    width: !root.fill && hasContent && fit.width > 0 ? fit.width : root.width
    height: !root.fill && hasContent && fit.height > 0 ? fit.height : root.height
    captureSource: root._allowed ? root._wayland : null
    live: root._allowed && root._liveHeld && !root.paused
    constraintSize: Qt.size(root.width, root.height)
    onHasContentChanged: {
      if (view.hasContent) {
        root._held = root.hold
        root._tries = 0
      } else if (root._allowed) {
        retry.restart()
      }
    }
  }
}
