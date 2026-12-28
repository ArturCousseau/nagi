pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import "js/arrange.js" as A

// Where Hyprland has every window, for the overview, and what changes it there. Each request is
// one function sent to Hyprland's dispatch socket (js/arrange.js chunk: no process), which ends
// with a report of all the windows by events on the other socket: so a swap or a resize and its
// result come back together. One at a time, in order.
//   rows              address → row (js/arrange.js), {} while the overview is closed
//   monitor(name)     { x, y, width, height, name } in logical px, or null (Quickshell's own list
//                     misses a scale changed since)
//   read()            ask for a report
//   run(body, key)    run a Lua body, then a report. A waiting one of the same `key` ("" = none)
//                     is replaced: a drag sends only the newest place
//   refused(why)      Hyprland's side said no
Singleton {
  id: root

  property bool active: false
  property var rows: ({})
  property var _monitors: ({})
  function monitor(name) {
    const own = root._monitors[name]
    if (own) return own
    const m = Hyprland.monitors.values.find(x => x.name === name) || Hyprland.focusedMonitor
    if (!m) return null
    const s = m.scale > 0 ? m.scale : 1
    return { name: m.name, x: m.x, y: m.y, width: m.width / s, height: m.height / s }
  }
  signal refused(string why)

  // the focus may go to another monitor and back within a request: its events, until this long after
  function settling() {
    return root._running !== 0 || Date.now() - root._endedAt < 150
  }
  property real _endedAt: 0

  property int _serial: 0
  // the request without its end yet (0 = none) and the rows read so far
  property int _running: 0
  property var _reading: ({})
  property var _readingMonitors: ({})
  property var _queue: []

  onActiveChanged: {
    if (root.active) return root.read()
    root._queue = []
    root.rows = {}
  }

  function read() {
    root.run("", "read")
  }

  function run(body, key) {
    const q = root._queue.filter(r => key === "" || r.key !== key)
    q.push({ body: body, key: key })
    root._queue = q
    root._next()
  }

  function _next() {
    if (root._running !== 0 || root._queue.length === 0) return
    const r = root._queue[0]
    root._queue = root._queue.slice(1)
    root._running = ++root._serial
    root._reading = {}
    root._readingMonitors = {}
    late.restart()
    Hyprland.dispatch(A.chunk(root._running, r.body))
  }

  // no end came (Hyprland refused the whole function: its warning is in the log)
  Timer {
    id: late
    interval: 1000
    onTriggered: {
      console.warn("overview: no report from Hyprland")
      root._running = 0
      root._next()
    }
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name !== "custom") {
        if (root.active && ["openwindow", "closewindow", "movewindowv2", "changefloatingmode", "fullscreen", "togglegroup",
                            "moveintogroup", "moveoutofgroup", "activewindowv2", "monitoraddedv2", "monitorremoved", "configreloaded"].indexOf(event.name) !== -1)
          Qt.callLater(root.read)
        return
      }
      const e = A.parseReport(event.data)
      if (!e || e.serial !== root._running) return
      if (e.refused !== undefined) return root.refused(e.refused)
      if (e.monitor) {
        root._readingMonitors[e.monitor.name] = e.monitor
        return
      }
      if (e.row) {
        root._reading[e.row.address] = e.row
        return
      }
      late.stop()
      root._running = 0
      root._endedAt = Date.now()
      if (JSON.stringify(root._readingMonitors) !== JSON.stringify(root._monitors)) root._monitors = root._readingMonitors
      if (root.active) root.rows = root._reading
      root._next()
    }
  }
}
