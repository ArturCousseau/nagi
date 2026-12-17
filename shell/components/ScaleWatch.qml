pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// Each monitor's scale, as Hyprland has it: `scales` (name → scale), changed only when one
// changes. Hyprland 0.56.2 sends no event for a scale change and Quickshell's screen
// signals don't fire when only the scale changes (a mode and scale switch with the same
// logical size, as the nested session's click / shot), so it reads `hyprctl -j monitors`
// every `interval` ms (~1 ms of CPU each). ScaleFix uses it.
Singleton {
  id: root

  property int interval: 3000
  property var scales: ({})

  function refresh() {
    if (!proc.running) proc.running = true
  }

  Timer {
    running: true
    repeat: true
    triggeredOnStart: true
    interval: root.interval
    onTriggered: root.refresh()
  }

  Process {
    id: proc
    command: ["hyprctl", "-j", "monitors"]
    stdout: StdioCollector {
      id: out
    }
    onExited: code => {
      if (code !== 0) return
      let list
      try {
        list = JSON.parse(out.text)
      } catch (e) {
        return
      }
      if (!Array.isArray(list)) return
      const s = {}
      for (const m of list) if (m && m.name) s[m.name] = Number(m.scale) || 1
      if (JSON.stringify(s) !== JSON.stringify(root.scales)) root.scales = s
    }
  }
}
