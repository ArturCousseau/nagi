pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// Airplane mode: every radio soft-blocked (the same rule as `nagi airplane`). The state is
// `rfkill -J`; the change comes from `rfkill event` (the kernel's rfkill events, no polling):
// each line re-reads the list once things settle (blocking all radios is several events).
// `known` turns true after the first read, so the OSD never reports the state at startup.
// `busy`: an rfkill event came and its read hasn't finished (the OSD waits for it before it
// shows a Wi-Fi or Bluetooth change: it may be part of airplane mode, js/osdgroup.js).
Singleton {
  id: root

  property bool on: false
  property bool known: false
  property bool busy: false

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
          root.on = rows.length > 0 && rows.every(d => d.soft === "blocked" || d.hard === "blocked")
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
      onRead: {
        root.busy = true
        settle.restart()
      }
    }
    onExited: console.info("airplane: rfkill event ended")
  }
}
