pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../js/bluetooth.js" as Bt

// Bluetooth's power, the one reading for the bar's icon, its panel and the OSD (52a): what `nagi bluetooth
// power` says. Read at start and again when BlueZ says something changed (`gdbus monitor`: an adapter that
// comes, goes or is turned on or off, BlueZ itself starting; no polling), after an action and while the panel is open.
// Not Quickshell.Bluetooth (0.3.2): it misses the power coming on right after the adapter appears
// (the signal arrives before it listens) and never sees a BlueZ that started after the shell. Either
// way it said "off" until the next change. Here each signal reads the whole state again.
Singleton {
  id: root

  // "on", "off"; "" no adapter (or not known yet)
  property string power: ""
  readonly property bool present: power !== ""
  readonly property bool on: power === "on"
  property bool _again: false

  function refresh() {
    if (read.running) root._again = true
    else read.running = true
  }

  // several signals at once (the adapter, then its power) are one read
  Timer {
    id: settle
    interval: 100
    onTriggered: root.refresh()
  }

  Process {
    id: read
    running: true
    command: [Quickshell.shellDir + "/../bin/nagi", "bluetooth", "power"]
    stdout: StdioCollector { id: said }
    stderr: StdioCollector { id: why }
    onExited: code => {
      const now = Bt.powerRead(code, said.text, why.text)
      // null: it could not be read; what was known stays
      if (now === null) console.warn("bluetooth: `nagi bluetooth power` failed (" + code + "): " + why.text.trim())
      else if (now !== root.power) {
        console.info("bluetooth: " + (now || "no adapter"))
        root.power = now
      }
      if (root._again) {
        root._again = false
        Qt.callLater(root.refresh)
      }
    }
  }

  Process {
    id: monitor
    running: true
    command: ["setpriv", "--pdeathsig", "TERM", "gdbus", "monitor", "--system", "--dest", "org.bluez"]
    stdout: SplitParser {
      onRead: line => { if (Bt.powerSignal(line)) settle.restart() }
    }
    stderr: StdioCollector {}
    onExited: again.start()
  }

  // it ended (D-Bus restarted): listen again; its first line says whether BlueZ is there, which reads
  Timer {
    id: again
    interval: 5000
    onTriggered: monitor.running = true
  }
}
