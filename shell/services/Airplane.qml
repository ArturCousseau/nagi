pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "../js/osdgroup.js" as Group

// Airplane mode: every radio soft-blocked (the same rule as `nagi airplane`). The state is
// `rfkill -J`; the change comes from `rfkill event` (the kernel's rfkill events, no polling):
// each line re-reads the list once things settle (blocking all radios is several events).
// `known` turns true after the first read, so the OSD never reports the state at startup.
// `busy`: an rfkill event came and its read hasn't finished (the OSD waits for it before it
// shows a Wi-Fi or Bluetooth change: it may be part of airplane mode, js/osdgroup.js).
// `action` (44e), set before `on` changes: airplane mode itself was turned on or off (`nagi
// airplane` left its intent in $XDG_RUNTIME_DIR/nagi/airplane-intent, or the events touched
// two kinds of radio), not the last radio turned off (or the first on) by hand.
Singleton {
  id: root

  property bool on: false
  property bool known: false
  property bool busy: false
  property bool action: false
  // the kinds of radio (rfkill type) the events since the last read changed
  property var _kinds: ({})

  Timer {
    id: settle
    interval: 150
    onTriggered: list.running = true
  }

  Process {
    id: list
    running: true
    command: ["rfkill", "-J"]
    stdout: StdioCollector {
      onStreamFinished: {
        try {
          const j = JSON.parse(text)
          const rows = Object.values(j).find(Array.isArray) || []
          const on = rows.length > 0 && rows.every(d => d.soft === "blocked" || d.hard === "blocked")
          if (root.known && on !== root.on) {
            intent.reload()
            root.action = Group.airplaneAction(on, Object.keys(root._kinds).length, intent.text(),
                                               Date.now(), Theme.osd.groupWindow)
            console.info("airplane: " + (on ? "on" : "off") + (root.action ? "" : " (a radio by hand)"))
          }
          root._kinds = {}
          root.on = on
          root.known = true
        } catch (e) {
          console.warn("airplane: can't read rfkill: " + e.message)
        }
        root.busy = false
      }
    }
  }

  Process {
    running: true
    command: ["rfkill", "event"]
    stdout: SplitParser {
      onRead: line => {
        const kind = Group.rfkillChange(line)
        if (kind !== "") root._kinds[kind] = true
        root.busy = true
        settle.restart()
      }
    }
    onExited: console.info("airplane: rfkill event ended")
  }

  FileView {
    id: intent
    path: Quickshell.env("XDG_RUNTIME_DIR") + "/nagi/airplane-intent"
    blockLoading: true
    printErrors: false
  }
}
