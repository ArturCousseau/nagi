pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import qs
import qs.components
import qs.services

// The workspaces on the bar. Labels: settings.json workspaces.style (kanji, numbers,
// custom). Layout: settings.json workspaces.layout.
//   monitors: one square per monitor, left to right by monitor x, showing that monitor's
//             ACTIVE workspace. The focused monitor's is stamped; the others fgSubtle.
//             Every bar shows every monitor. Click on another monitor's square focuses that
//             monitor; on the focused one it opens the panel (Panel.qml). After the squares:
//             urgent workspaces that aren't on any screen, blinking, until visited.
//   list:     1…workspaces.shown, then any above with a window (WorkspaceLabels.listed). The focused one
//             stamped; one on another screen on a surfaceAlt square; with windows fg;
//             empty off. A click goes there; on the focused one, the panel.
AppletWidget {
  id: root

  readonly property bool list: Settings.workspaces.layout === "list"

  // [{ name, x, wsId, wsName, focused }], sorted by x. Built from Hyprland;
  // a plain list so the view can be fed fake data in a test.
  property var monitors: {
    const out = []
    const values = Hyprland.monitors.values
    for (let i = 0; i < values.length; i++) {
      const m = values[i]
      const ws = m.activeWorkspace
      out.push({
        name: m.name,
        x: m.x,
        wsId: ws ? ws.id : -1,
        wsName: ws ? ws.name : "",
        focused: Hyprland.focusedMonitor === m
      })
    }
    return out.sort((a, b) => a.x - b.x)
  }

  readonly property var activeIds: monitors.map(m => m.wsId)
  readonly property int focusedId: {
    const m = monitors.find(m => m.focused)
    return m ? m.wsId : -1
  }

  readonly property var listed: WorkspaceLabels.listed(Hyprland.workspaces.values.map(w => ({
    id: w.id, name: w.name, windows: w.toplevels.values.length, active: root.activeIds.indexOf(w.id) !== -1
  })), Settings.workspaces.shown)

  function workspace(id) {
    return Hyprland.workspaces.values.find(w => w.id === id) || null
  }

  function go(id, name) {
    const target = id > 0 ? String(id) : "name:" + name
    Hyprland.dispatch('hl.dsp.focus({ workspace = "' + target + '" })')
  }

  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: root.theme.space.sm

    // ---------------------------------------------------------- monitors

    Repeater {
      model: root.list ? [] : root.monitors

      WorkspaceChip {
        required property var modelData
        text: WorkspaceLabels.label(modelData.wsId, modelData.wsName)
        stamped: modelData.focused
        // the focused square lets the click through to the slot: it toggles the panel
        passClicks: modelData.focused
        onClicked: Hyprland.dispatch('hl.dsp.focus({ monitor = "' + modelData.name + '" })')
      }
    }

    // ---------------------------------------------------------- urgent
    // One delegate per Hyprland workspace (stable objects, so the urgent state
    // survives list changes); only latched ones are visible, Row skips the rest.

    Repeater {
      model: root.list ? null : Hyprland.workspaces

      WorkspaceChip {
        id: cell

        required property HyprlandWorkspace modelData
        // modelData is null for a moment while a reload or a workspace's end takes it away
        readonly property int wsId: modelData ? modelData.id : -1
        readonly property string wsName: modelData ? modelData.name : ""
        readonly property bool onScreen: root.activeIds.indexOf(wsId) !== -1
        // set when it turns urgent while not shown anywhere, cleared when it's visited
        property bool latched: false

        function check() {
          if (onScreen) latched = false
          else if (wsId > 0 && modelData && modelData.urgent) latched = true
        }
        onOnScreenChanged: check()
        Component.onCompleted: check()

        Connections {
          target: cell.modelData
          function onUrgentChanged() { cell.check() }
        }

        visible: latched
        urgent: latched
        text: WorkspaceLabels.label(wsId, wsName)
        onClicked: root.go(wsId, wsName)
      }
    }

    // ---------------------------------------------------------- list

    Repeater {
      model: root.list ? root.listed : []

      WorkspaceChip {
        required property var modelData
        readonly property var ws: root.workspace(modelData.id)
        readonly property bool current: root.focusedId === modelData.id
        readonly property bool onScreen: root.activeIds.indexOf(modelData.id) !== -1

        text: WorkspaceLabels.label(modelData.id, modelData.name)
        stamped: current
        lit: onScreen && !current
        urgent: !onScreen && ws !== null && ws.urgent
        textColor: ws !== null && ws.toplevels.values.length > 0 ? root.theme.color.fg : root.theme.color.off
        passClicks: current
        onClicked: root.go(modelData.id, modelData.name)
      }
    }
  }
}
