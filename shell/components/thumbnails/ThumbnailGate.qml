pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "js/gate.js" as Gate

// Whether a window capture may start (js/gate.js). Hyprland 0.56 aborts when a toplevel
// capture starts while the window's output is gone or off (a monitor that dropped its link,
// the idle stage's DPMS off), and it sends no event for DPMS: so every check reads
// `hyprctl -j monitors all` again. Checks asked while one runs share its answer.
//   check(monitorName, callback(ok, reason))   "" = the window's monitor is unknown
// Live captures (a copy on every frame of the window) are capped at settings.json
// thumbnails.maxLive: acquireLive() → true when one more may run, releaseLive() after.
// liveAround(count, index): which of a row of thumbnails get the budget (the selected one,
// then its neighbours; js/gate.js), for alt-tab and the overview.
// Log lines start with "thumbnails:".
Singleton {
  id: root

  readonly property int maxLive: {
    const v = Settings.get("thumbnails", "maxLive")
    return typeof v === "number" && v >= 0 ? Math.floor(v) : 4
  }
  property int liveCount: 0

  // [{ name, callback }] waiting for the running hyprctl
  property var _pending: []

  function check(monitorName, callback) {
    root._pending = root._pending.concat([{ name: monitorName || "", callback: callback }])
    if (!proc.running && !tell.running && root._asked.length === 0) proc.running = true
  }

  function acquireLive() {
    if (!Gate.canStartLive(root.liveCount, root.maxLive)) {
      console.info("thumbnails: live capture refused (" + root.liveCount + " running, max " + root.maxLive + ")")
      return false
    }
    root.liveCount++
    return true
  }

  function liveAround(count, index) {
    return Gate.liveAround(count, index, root.maxLive)
  }

  function releaseLive() {
    root.liveCount = Math.max(0, root.liveCount - 1)
  }

  Process {
    id: proc
    command: ["hyprctl", "-j", "monitors", "all"]
    stdout: StdioCollector {
      id: out
    }
    onExited: code => {
      root._answer = code === 0 ? Gate.parseMonitors(out.text) : null
      root._asked = root._pending
      root._pending = []
      tell.restart()
    }
  }

  // The answer is given from a turn of the event loop of its own, once what Hyprland sent
  // meanwhile was read: a capture of a window it has just closed ends the whole connection, and the
  // shell with it (0.57.2 makes no frame for it, then the frame's end is "invalid object").
  property var _answer: null
  property var _asked: []
  Timer {
    id: tell
    interval: 1
    // Qt queues the reading as an event of its own: behind it
    onTriggered: Qt.callLater(root._tell)
  }
  function _tell() {
    const waiting = root._asked
    root._asked = []
    for (const p of waiting) {
      const r = Gate.check(root._answer, p.name)
      if (!r.ok) console.info("thumbnails: no capture: " + r.reason)
      try {
        p.callback(r.ok, r.reason)
      } catch (e) {
        console.warn("thumbnails: " + e)
      }
    }
    // asked while this one ran: they need a fresh read
    if (root._pending.length > 0 && !proc.running && !tell.running) proc.running = true
  }
}
