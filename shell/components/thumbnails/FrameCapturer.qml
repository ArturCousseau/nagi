import QtQuick
import Quickshell
import "js/gate.js" as Gate

// Takes the still frames Frames keeps: one window at a time, through a hidden
// WindowThumbnail (nothing is drawn on screen: the grab renders it off screen), sized to
// cover maxWidth × maxHeight logical px (the largest place it is shown, cropped to fill: the
// dock's preview) at the window's devicePixelRatio, never larger than the window.
// The hidden thumbnail is a square `side` px wide, so the capture's texture is large
// enough for a tall window (cover needs the box's width) or a wide one (the box's height). Put one in a window (the dock's) and it registers with Frames.
// A capture that hasn't got a frame after `timeout` ms gives up (the caller goes on).
Item {
  id: root

  property real maxWidth: 0
  property real maxHeight: 0
  property real dpr: 1
  property int timeout: 400

  // [{ address, toplevel, monitor, done }]; the first one is running
  property var _jobs: []

  // the hidden thumbnail's box (px): twice the box's larger side
  readonly property real side: 2 * Math.max(maxWidth, maxHeight) * dpr

  visible: false
  width: side
  height: side

  Component.onCompleted: Frames.capturer = root
  Component.onDestruction: if (Frames.capturer === root) Frames.capturer = null

  function capture(address, toplevel, monitor, done) {
    root._jobs = root._jobs.concat([{ address: address, toplevel: toplevel, monitor: monitor, done: done }])
    if (root._jobs.length === 1) root._start()
  }

  function _start() {
    const j = root._jobs[0]
    if (!j) return
    thumb.monitor = j.monitor
    thumb.toplevel = j.toplevel
    giveUp.restart()
  }

  // a job ends once: the frame (or none) is in, then the next one
  function _finish(why) {
    const j = root._jobs[0]
    if (!j) return
    giveUp.stop()
    root._jobs = root._jobs.slice(1)
    thumb.toplevel = null
    if (why) console.info("thumbnails: no frame for " + j.address + " (" + why + ")")
    try {
      j.done()
    } catch (e) {
      console.warn("thumbnails: " + e)
    }
    if (root._jobs.length > 0) Qt.callLater(root._start)
  }

  Timer {
    id: giveUp
    interval: root.timeout
    onTriggered: root._finish("no frame after " + root.timeout + " ms")
  }

  WindowThumbnail {
    id: thumb
    anchors.fill: parent
    live: false
    onRefused: reason => root._finish("no capture: " + reason)
    onReadyChanged: {
      if (!ready || root._jobs.length === 0) return
      const j = root._jobs[0]
      const fit = Gate.coverSize(sourceSize.width, sourceSize.height, root.maxWidth * root.dpr, root.maxHeight * root.dpr)
      if (fit.width === 0) {
        root._finish("empty window")
        return
      }
      thumb.grab(fit.width, fit.height, result => {
        if (root._jobs[0] !== j) return
        if (result) Frames.put(j.address, result, fit.width, fit.height)
        root._finish(result ? "" : "grab failed")
      })
    }
  }
}
