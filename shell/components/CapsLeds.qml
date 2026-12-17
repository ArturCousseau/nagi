import QtQuick
import Quickshell
import Quickshell.Io
import qs

// Caps Lock from the keyboard LEDs (/sys/class/leds/*::capslock/brightness): `on` when
// any of them is lit. Neither the kernel nor Hyprland sends an event for it, so the files
// are re-read every osd.capsPoll ms (a sysfs read, no process), only while `active`.
// Reads no config: the shell's CapsLock service and the greeter both use it.
Item {
  id: root

  property bool active: false
  property var leds: []              // brightness file paths
  property var _lit: ({})            // path → bool
  readonly property bool on: active && Object.keys(_lit).some(k => _lit[k])
  readonly property bool ready: active && leds.length > 0

  visible: false

  function _restart() {
    root._lit = ({})
    root.leds = []
    if (root.active) find.running = true
  }

  onActiveChanged: _restart()
  Component.onCompleted: if (active) find.running = true

  Process {
    id: find
    command: ["sh", "-c", "for f in /sys/class/leds/*::capslock/brightness; do [ -r \"$f\" ] && echo \"$f\"; done"]
    stdout: StdioCollector {
      onStreamFinished: {
        root.leds = text.split("\n").filter(l => l !== "")
        console.info("capslock: " + (root.leds.length > 0 ? root.leds.length + " LED(s)" : "no LED, Caps Lock not watched"))
      }
    }
  }

  Instantiator {
    id: views
    model: root.leds
    delegate: FileView {
      required property string modelData
      path: modelData
      printErrors: false
      onLoaded: {
        const lit = parseInt(text()) > 0
        if (root._lit[modelData] === lit) return
        const next = Object.assign({}, root._lit)
        next[modelData] = lit
        root._lit = next
      }
    }
  }

  Timer {
    running: root.ready && Theme.osd.capsPoll > 0
    repeat: true
    interval: Theme.osd.capsPoll
    onTriggered: {
      for (let i = 0; i < views.count; i++) views.objectAt(i).reload()
    }
  }
}
