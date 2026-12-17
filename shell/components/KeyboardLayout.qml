import QtQuick
import Quickshell.Hyprland
import Quickshell.Io

// The active keyboard layout of the main keyboard, as Hyprland names it ("br", "us"):
// `code`, "" until known; `layouts`: all of them, in order (["us", "br"]). Shared by the toggles applet (it shows it UPPERCASE) and the lock
// screen (lowercase). Quickshell 0.3.2 has no keyboard object, so this reads
// `hyprctl devices -j` at start and on every "activelayout" event; the code is in `layout`
// (comma list), picked by active_layout_index.
Item {
  id: root

  property string code: ""
  property var layouts: []

  visible: false

  Process {
    id: devices
    running: true
    command: ["hyprctl", "devices", "-j"]
    stdout: StdioCollector {
      onStreamFinished: {
        try {
          const kbs = JSON.parse(text).keyboards || []
          const kb = kbs.find(k => k.main) || kbs[0]
          if (!kb) return
          const layouts = String(kb.layout || "").split(",").map(l => l.trim()).filter(l => l !== "")
          const code = layouts[kb.active_layout_index || 0] || layouts[0] || ""
          root.layouts = layouts
          root.code = code
        } catch (e) {
          console.warn("keyboard layout: can't read hyprctl devices: " + e.message)
        }
      }
    }
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name === "activelayout" || event.name === "configreloaded") devices.running = true
    }
  }
}
