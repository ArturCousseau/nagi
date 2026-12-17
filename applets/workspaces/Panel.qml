pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import qs.applets
import qs.components
import qs.services

// Workspaces panel (35b: the panels' one grammar).
//   header:  "Workspaces & monitors" 場, no switch
//   section "workspaces": every normal workspace (id > 0) Hyprland knows, by id. One item
//            each (applet.itemSize, applet.itemGap apart):
//              cell   settings.json workspaces.style (kanji / number / custom) in a cell
//                     applet.cellSize wide (wider for a longer custom label, up to
//                     workspace.labelMaxWidth, elided). The focused workspace = the stamp: a
//                     color.active cell, color.activeFg label. Others fgSubtle (active on
//                     another monitor: fg).
//              name   the custom name from the applet's settings ("names": {"1": "browser"},
//                     in the bar.json entry); without one, the workspace's last focused
//                     window (its class, short); no window either → "empty" in off
//              meta   the monitor's name (applet.metaSize, off), only with 2+ monitors;
//                     urgent: "urgent", and the whole item in color.active
//            Click on the item: the window → `nagi window focus <addr>` (it takes Hyprland
//            to its workspace too); an empty workspace → `nagi workspace go <id>`.
//            Click on the cell: `nagi workspace go <id>`.
//            Double click on the name: edit it in place (Enter saves with
//            `nagi workspace rename <id> <name>`, empty = back to the app; Esc or a click
//            elsewhere cancels). A single click on the name waits out the double-click
//            interval, then acts like the item.
//   section "monitors" (a divider above): one item per monitor, by x. "eDP-1 · built-in"
//            for the laptop panel, else "<model> · <port kind>" ("LG ULTRAWIDE · HDMI").
//            Focused: the stamp, "focused" as meta. Others: the mode ("2560×1080").
//            Click: `nagi monitor focus <name>`.
//   footer:  "Open overview" (left, `nagi overview open`), "Workspace settings" (right).
// Live: Quickshell's Hyprland objects follow the event socket; on window events the
// panel asks Hyprland to refresh windows/workspaces/monitors (no polling).
AppletPanel {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  // bumped after each refresh, so the bindings re-read lastIpcObject
  property int rev: 0

  title: "Workspaces & monitors"
  kanji: "場"
  switchVisible: false
  settingsLabel: "Workspace settings"
  settingsPage: "workspaces"
  footerContent: FooterLink {
    text: "Open overview"
    onClicked: {
      Panels.close("workspaces", "overview")
      Quickshell.execDetached([root.nagi, "overview", "open"])
    }
  }

  // ------------------------------------------------------------ data

  // the lists don't depend on `rev`: their objects are stable, so rows (and a name
  // being edited) survive window events; per-row texts read `rev` themselves
  readonly property var monitors: {
    const list = Hyprland.monitors.values.slice()
    return list.sort((a, b) => a.x - b.x)
  }

  // the monitor column in the workspace rows only shows with 2+ monitors
  readonly property bool multiMonitor: monitors.length > 1

  readonly property var workspaces: {
    return Hyprland.workspaces.values.filter(w => w && w.id > 0).sort((a, b) => a.id - b.id)
  }

  function label(id, name) {
    return WorkspaceLabels.label(id, name)
  }

  // the label column, the same in every row: the widest label's, from applet.cellSize up
  // to workspace.labelMaxWidth
  readonly property real labelColumn: {
    let widest = 0
    for (const w of root.workspaces)
      if (w) widest = Math.max(widest, Math.ceil(labelMetrics.advanceWidth(root.label(w.id, w.name))))
    return Math.max(root.theme.applet.cellSize,
                    Math.min(widest, root.theme.workspace.labelMaxWidth) + 2 * root.theme.space.xs)
  }

  FontMetrics {
    id: labelMetrics
    font.family: root.theme.font.display
    font.weight: root.theme.font.displayWeight
    font.pixelSize: root.theme.size.text
  }

  // settings.names: { "<id>": "<name>" }, from the bar.json entry (manifest default: {})
  function customName(id) {
    const names = root.settings && root.settings.names ? root.settings.names : {}
    const n = names[String(id)]
    return typeof n === "string" ? n.trim() : ""
  }

  // "eDP-1 · built-in" / "LG ULTRAWIDE · HDMI" (the port's kind: HDMI-A-1 → HDMI, DP-2 → DP)
  function monitorLabel(m) {
    if (!m) return ""
    if (/^(eDP|LVDS|DSI)-/.test(m.name)) return m.name + " · built-in"
    const o = m.lastIpcObject || {}
    const model = o.model || ""
    const kind = m.name.split("-")[0]
    return model !== "" ? model + " · " + kind : m.name
  }

  // "2560×1080": the mode (physical pixels)
  function resolution(m) {
    const o = m.lastIpcObject || {}
    return (o.width || m.width) + "×" + (o.height || m.height)
  }

  // the window the row stands for: the workspace's last focused one, else any
  function windowOf(ws) {
    root.rev
    if (!ws) return null
    const tops = ws.toplevels.values
    if (tops.length === 0) return null
    const last = (ws.lastIpcObject || {}).lastwindow
    for (let i = 0; i < tops.length; i++) {
      if (last && "0x" + tops[i].address === last) return tops[i]
    }
    return tops[0]
  }

  // short app name: class "com.mitchellh.ghostty" → "ghostty"; title when there's no class
  function windowName(t) {
    const o = t.lastIpcObject || {}
    const cls = o.class || o.initialClass || ""
    if (cls !== "") {
      const parts = cls.split(".")
      return parts[parts.length - 1]
    }
    return t.title
  }

  function refresh() {
    Hyprland.refreshToplevels()
    Hyprland.refreshWorkspaces()
    Hyprland.refreshMonitors()
    root.rev++
  }

  Component.onCompleted: refresh()

  // events that change the panel's rows but not Quickshell's own properties
  Timer {
    id: settle
    interval: 50
    onTriggered: root.refresh()
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      switch (event.name) {
      case "openwindow":
      case "closewindow":
      case "movewindowv2":
      case "activewindowv2":
      case "windowtitlev2":
      case "createworkspacev2":
      case "destroyworkspacev2":
      case "renameworkspace":
      case "moveworkspacev2":
      case "monitoraddedv2":
      case "monitorremovedv2":
      case "urgent":
        settle.restart()
      }
    }
  }

  // ------------------------------------------------------------ actions
  // one at a time; its output goes to the shell log. The panel stays open.
  function run(args) {
    if (action.running) return
    console.info("workspaces: nagi " + args.join(" "))
    action.command = [root.nagi].concat(args)
    action.running = true
  }

  Process {
    id: action
    stdout: StdioCollector { id: actionOut }
    stderr: StdioCollector { id: actionErr }
    onExited: code => {
      const out = (actionOut.text + actionErr.text).trim()
      if (out !== "") console.info("workspaces: " + out.split("\n").join(" / "))
      if (code !== 0) console.warn("workspaces: `nagi " + action.command.slice(1).join(" ") + "` exited with " + code)
    }
  }

  // ------------------------------------------------------------ workspaces
  PanelSection {
    label: "workspaces"

    Repeater {
      model: root.workspaces

      Item {
        id: wsRow

        required property HyprlandWorkspace modelData
        readonly property var ws: modelData
        readonly property bool current: !!ws && Hyprland.focusedWorkspace === ws
        readonly property bool shownElsewhere: !current && !!ws && ws.active
        readonly property bool urgent: !!ws && ws.urgent && !current
        readonly property var win: root.windowOf(ws)
        readonly property string customName: ws ? root.customName(ws.id) : ""
        readonly property color tint: urgent ? root.theme.color.active : root.theme.color.fg

        width: parent.width
        height: Math.max(nameLabel.implicitHeight, root.theme.applet.cellSize)

        property bool editing: false

        function startEdit() {
          editing = true
          nameInput.text = customName
          nameInput.selectAll()
          nameInput.forceActiveFocus()
        }

        function commitEdit() {
          if (!editing) return
          editing = false
          const name = nameInput.text.trim()
          if (ws && name !== customName) root.run(["workspace", "rename", String(ws.id)].concat(name !== "" ? [name] : []))
        }

        function cancelEdit() {
          editing = false
        }

        // the window (its workspace comes along), or the empty workspace
        function clickRow() {
          if (win) root.run(["window", "focus", "0x" + win.address])
          else clickStamp()
        }

        function clickStamp() {
          if (ws) root.run(["workspace", "go", String(ws.id)])
        }

        // hover: half the gap above and below (PanelItem's)
        Rectangle {
          x: -root.theme.space.sm
          y: -root.theme.applet.itemGap / 2
          width: parent.width + 2 * root.theme.space.sm
          height: parent.height + root.theme.applet.itemGap
          visible: rowArea.containsMouse || stampArea.containsMouse || nameArea.containsMouse || wsRow.editing
          radius: root.theme.radius.chip
          color: root.theme.color.surfaceAlt
        }

        MouseArea {
          id: rowArea
          anchors.fill: parent
          anchors.topMargin: -root.theme.applet.itemGap / 2
          anchors.bottomMargin: -root.theme.applet.itemGap / 2
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: wsRow.clickRow()
        }

        // the cell; the stamp when current
        Item {
          id: stamp
          width: root.labelColumn
          height: root.theme.applet.cellSize
          anchors.verticalCenter: parent.verticalCenter

          Rectangle {
            anchors.fill: parent
            visible: wsRow.current
            radius: root.theme.radius.chip
            color: root.theme.color.active
          }

          Label {
            id: stampLabel
            anchors.centerIn: parent
            width: Math.min(implicitWidth, root.theme.workspace.labelMaxWidth)
            elide: Text.ElideRight
            text: wsRow.ws ? root.label(wsRow.ws.id, wsRow.ws.name) : ""
            font.family: root.theme.font.display
            font.weight: root.theme.font.displayWeight
            color: wsRow.current ? root.theme.color.activeFg
                 : wsRow.urgent ? root.theme.color.active
                 : wsRow.shownElsewhere ? root.theme.color.fg
                 : root.theme.color.fgSubtle
          }

          MouseArea {
            id: stampArea
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: wsRow.clickStamp()
          }
        }

        Label {
          id: nameLabel
          visible: !wsRow.editing
          anchors.verticalCenter: parent.verticalCenter
          x: stamp.width + root.theme.applet.iconGap
          width: parent.width - x - right.implicitWidth - root.theme.applet.iconGap
          elide: Text.ElideRight
          font.pixelSize: root.theme.applet.itemSize
          text: wsRow.customName !== "" ? wsRow.customName
              : wsRow.win ? root.windowName(wsRow.win) : "empty"
          color: wsRow.urgent ? wsRow.tint
               : wsRow.customName !== "" || wsRow.win ? root.theme.color.fg : root.theme.color.off
        }

        // the name's click area: double click edits, a single click acts like the item
        MouseArea {
          id: nameArea
          visible: !wsRow.editing
          x: nameLabel.x
          width: nameLabel.width
          height: parent.height
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: singleClick.restart()
          onDoubleClicked: {
            singleClick.stop()
            wsRow.startEdit()
          }
        }

        Timer {
          id: singleClick
          interval: Qt.styleHints.mouseDoubleClickInterval
          onTriggered: wsRow.clickRow()
        }

        // the name being edited: same place and font as the label
        TextInput {
          id: nameInput
          visible: wsRow.editing
          anchors.verticalCenter: parent.verticalCenter
          x: nameLabel.x
          width: nameLabel.width
          clip: true
          maximumLength: 40
          renderType: root.theme.font.renderType
          font.family: root.theme.font.text
          font.weight: root.theme.font.textWeight
          font.pixelSize: root.theme.applet.itemSize
          color: root.theme.color.fg
          selectionColor: root.theme.color.border
          selectedTextColor: root.theme.color.fg
          selectByMouse: true
          Keys.onReturnPressed: wsRow.commitEdit()
          Keys.onEnterPressed: wsRow.commitEdit()
          Keys.onEscapePressed: event => {
            event.accepted = true
            wsRow.cancelEdit()
          }
          onActiveFocusChanged: if (!activeFocus && wsRow.editing) wsRow.cancelEdit()
        }

        Label {
          id: right
          anchors.right: parent.right
          anchors.verticalCenter: parent.verticalCenter
          text: wsRow.urgent ? "urgent"
              : root.multiMonitor && wsRow.ws.monitor ? wsRow.ws.monitor.name : ""
          font.pixelSize: root.theme.applet.metaSize
          color: wsRow.urgent ? root.theme.color.active : root.theme.color.off
        }
      }
    }
  }

  // ------------------------------------------------------------ monitors
  PanelSection {
    label: "monitors"
    divider: true

    Repeater {
      model: root.monitors

      PanelItem {
        id: monRow
        required property HyprlandMonitor modelData
        readonly property var mon: modelData
        readonly property bool focused: Hyprland.focusedMonitor === mon

        text: { root.rev; return root.monitorLabel(monRow.mon) }
        chosen: focused
        meta: { root.rev; return monRow.focused ? "focused" : root.resolution(monRow.mon) }
        onClicked: root.run(["monitor", "focus", monRow.mon.name])
      }
    }
  }
}
