pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// Airplane mode: every radio soft-blocked (the same rule as `nagi airplane`). The state is
// `rfkill -J`; the change comes from `rfkill event` (the kernel's rfkill events, no polling):
// each line re-reads the list once things settle (blocking all radios is several events).
// `known` turns true after the first read, so the OSD never reports the state at startup.
Singleton {
  id: root

  property bool on: false
  property bool known: false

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
      }
    }
  }

  Process {
    running: true
    command: ["rfkill", "event"]
    stdout: SplitParser {
      onRead: settle.restart()
    }
    onExited: console.info("airplane: rfkill event ended")
  }
}
