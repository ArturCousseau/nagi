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

  readonly property var listed: WorkspaceLabels.listed(HyprlandState.workspaces.map(w => ({
    id: w.id, name: w.name, windows: w.windows, active: root.activeIds.indexOf(w.id) !== -1
  })), Settings.workspaces.shown)

  function workspace(id) {
    return HyprlandState.workspaces.find(w => w.id === id) || null
  }

  // workspaces that turned urgent while not shown anywhere, until they are visited: ids, by id
  property var urgentIds: []
  function checkUrgent() {
    const next = HyprlandState.workspaces.filter(w => w.id > 0 && root.activeIds.indexOf(w.id) === -1
      && (w.urgent || root.urgentIds.indexOf(w.id) !== -1)).map(w => w.id)
    if (next.join(" ") !== root.urgentIds.join(" ")) root.urgentIds = next
  }
  onActiveIdsChanged: checkUrgent()
  Connections {
    target: HyprlandState
    function onWorkspacesChanged() { root.checkUrgent() }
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

    Repeater {
      model: root.list ? [] : root.urgentIds

      WorkspaceChip {
        required property int modelData
        readonly property var ws: root.workspace(modelData)
        urgent: true
        text: WorkspaceLabels.label(modelData, ws ? ws.name : "")
        onClicked: root.go(modelData, "")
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
        textColor: ws !== null && ws.windows > 0 ? root.theme.color.fg : root.theme.color.off
        passClicks: current
        onClicked: root.go(modelData.id, modelData.name)
      }
    }
  }
}
