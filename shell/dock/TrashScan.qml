import QtQuick
import Quickshell
import Quickshell.Io

// The trashes (the home one and the mounted disks'), as `nagi trash watch` tells them
// (bin/nagi-trash.mjs): one JSON line now and after each change, mounts included. The
// stream is started again 5 s after it ends. Not drawn.
Scope {
  id: root

  property string nagi: ""
  property var data: ({ total: 0, locations: [] })
  property bool _warned: false

  Process {
    id: proc
    command: [root.nagi, "trash", "watch"]
    running: root.nagi !== ""
    stdout: SplitParser {
      onRead: line => {
        try {
          root.data = JSON.parse(line)
        } catch (e) {
          console.warn("dock: nagi trash watch: " + e.message)
        }
      }
    }
    stderr: SplitParser {
      onRead: line => console.warn("dock: nagi trash watch: " + line)
    }
    onExited: code => {
      if (!root._warned) console.warn("dock: nagi trash watch ended (" + code + ")")
      root._warned = true
      again.start()
    }
  }

  Timer {
    id: again
    interval: 5000
    onTriggered: proc.running = true
  }
}
