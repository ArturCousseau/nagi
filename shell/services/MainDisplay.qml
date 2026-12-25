pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import qs
import "../js/monitors.js" as Monitors

// Nagi's main display (settings.json `displays.primary`, docs/agents/monitors.md) as the shell
// sees it: `port`, where what belongs to it goes now. While it is off, unplugged or behind a
// closed lid (or none is set): the next monitor on, the choice default/hypr/displays.lua makes for
// the main workspaces. The lid is read when that file reads it: a monitor came or went, a reload.
// NAGI_LID_FILE / NAGI_INTERNAL: as there, nested only.
Singleton {
  id: root

  readonly property bool _nested: Quickshell.env("NAGI_NESTED") === "1"
  readonly property string _primary: {
    const p = Settings.get("displays", "primary")
    return typeof p === "string" ? p.trim() : ""
  }
  property bool _closed: false

  readonly property string port: {
    const screens = Quickshell.screens.map(s => s.name)
    const list = Hyprland.monitors.values.filter(m => screens.indexOf(m.name) >= 0).map(m => ({
      id: m.id, name: m.name, description: m.description,
      mirror: !!m.lastIpcObject && !!m.lastIpcObject.mirrorOf && m.lastIpcObject.mirrorOf !== "none"
    }))
    return Monitors.mainPort(list, root._primary, root._closed, root._nested ? Quickshell.env("NAGI_INTERNAL") || "" : "") || screens[0] || ""
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (["monitoraddedv2", "monitorremovedv2", "configreloaded"].indexOf(event.name) >= 0 && !lid.running) lid.running = true
    }
  }

  Process {
    id: lid
    running: true
    command: root._nested && Quickshell.env("NAGI_LID_FILE")
             ? ["cat", Quickshell.env("NAGI_LID_FILE")] : ["sh", "-c", "cat /proc/acpi/button/lid/*/state 2>/dev/null"]
    stdout: StdioCollector { onStreamFinished: root._closed = text.indexOf("closed") >= 0 }
  }
}
