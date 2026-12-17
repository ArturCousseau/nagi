import QtQuick
import qs
import qs.components
import "js/lists.js" as Lists

// One network of the Network page (NetworkView): its name (fgMuted; the active one fg and
// the stamp), the detail after it (textSmall off: "Connected · <IP>", "Saved",
// "Connecting…"; a refusal in color.warning), and at the right × (a saved one, on hover:
// forget) or the outline Disconnect button (the active one, on hover), the lock (secured)
// and the signal. Weak: name off, icons border. Hover:
// surfaceAlt behind it. `open`: the password field under it (dots; Enter = Connect, Esc =
// Cancel) with Connect (destructive, red) and Cancel. The password goes from the field to
// `submit(text)` and the field is emptied: it is never kept here.
// `line` / `forgetLine` / `disconnectLine`: the `nagi` lines shown in the header while hovered.
Item {
  id: root

  property var network: null
  property var lineState: ({})        // Lists.wifiRow
  property string click: ""           // Lists.wifiClick: "connect", "password", ""
  property bool open: false
  property string line: ""
  property string forgetLine: ""
  property string disconnectLine: ""

  signal activated()
  signal forget()
  signal disconnect()
  signal submit(string password)
  signal cancel()

  readonly property bool hovered: hover.hovered
  readonly property color iconColor: root.lineState.dim ? Theme.color.border
                                   : root.network && root.network.active ? Theme.color.fg : Theme.color.fgSubtle

  implicitHeight: Theme.settings.listRowHeight + (root.open ? field.height + Theme.space.md : 0)
  activeFocusOnTab: root.click !== ""
  Keys.onSpacePressed: root.activated()
  Keys.onReturnPressed: root.activated()
  Keys.onEnterPressed: root.activated()

  function showHint(text) { SettingsState.hint = text }
  function hideHint(text) { if (SettingsState.hint === text) SettingsState.hint = "" }

  onOpenChanged: if (root.open) Qt.callLater(() => input.forceActiveFocus())

  HoverHandler {
    id: hover
    onHoveredChanged: hovered ? root.showHint(root.line) : root.hideHint(root.line)
  }

  Rectangle {
    anchors.fill: parent
    anchors.leftMargin: -Theme.space.md
    anchors.rightMargin: -Theme.space.md
    visible: root.hovered || root.open
    radius: Theme.radius.chip
    color: Theme.color.surfaceAlt
  }

  FocusRing { shown: root.activeFocus }

  MouseArea {
    anchors.fill: parent
    enabled: root.click !== ""
    cursorShape: Qt.PointingHandCursor
    onClicked: root.activated()
  }

  // ---------------------------------------------------------- the line
  Item {
    id: top
    width: parent.width
    height: Theme.settings.listRowHeight

    Row {
      anchors.left: parent.left
      anchors.right: icons.left
      anchors.rightMargin: Theme.space.lg
      anchors.verticalCenter: parent.verticalCenter
      spacing: Theme.space.sm
      clip: true

      Label {
        id: name
        anchors.verticalCenter: parent.verticalCenter
        width: Math.min(implicitWidth, parent.width - (stamp.visible ? stamp.width + parent.spacing : 0))
        elide: Text.ElideRight
        text: root.network ? root.network.ssid : ""
        color: root.lineState.dim ? Theme.color.off
             : root.network && root.network.active ? Theme.color.fg : Theme.color.fgMuted
      }

      Rectangle {
        id: stamp
        anchors.verticalCenter: parent.verticalCenter
        visible: !!root.lineState.stamp
        width: Theme.size.dot
        height: width
        radius: Theme.radius.chip
        color: Theme.color.active
      }

      Label {
        anchors.verticalCenter: parent.verticalCenter
        visible: text !== ""
        text: root.lineState.detail || ""
        font.pixelSize: Theme.size.textSmall
        color: root.lineState.warning ? Theme.color.warning : Theme.color.off
      }
    }

    Row {
      id: icons
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      spacing: Theme.space.lg

      Item {
        anchors.verticalCenter: parent.verticalCenter
        visible: !!root.lineState.forget && root.hovered
        width: Theme.size.icon
        height: Theme.size.icon
        IconButton {
          icon: "close"
          destructive: true
          onClicked: root.forget()
        }
        HoverHandler {
          onHoveredChanged: hovered ? root.showHint(root.forgetLine) : root.showHint(root.line)
        }
      }

      // the active one: Disconnect (no dialog: nothing is lost)
      Button {
        anchors.verticalCenter: parent.verticalCenter
        visible: !!root.lineState.disconnect && root.hovered
        text: "Disconnect"
        onClicked: root.disconnect()
        HoverHandler {
          onHoveredChanged: hovered ? root.showHint(root.disconnectLine) : root.showHint(root.line)
        }
      }

      Icon {
        anchors.verticalCenter: parent.verticalCenter
        visible: !!root.lineState.locked
        name: "lock"
        color: root.iconColor
      }

      SignalIcon {
        anchors.verticalCenter: parent.verticalCenter
        level: root.network ? Lists.signalIcon(root.network) : ""
        color: root.iconColor
      }
    }
  }

  // ---------------------------------------------------------- the password
  Row {
    id: field
    visible: root.open
    y: top.height
    width: parent.width
    height: Theme.settings.controlHeight
    spacing: Theme.space.md

    Item {
      width: parent.width - connectButton.width - cancelButton.width - 2 * parent.spacing
      height: parent.height

      Rectangle {
        anchors.fill: parent
        color: "transparent"
        radius: Theme.radius.chip
        border.width: Theme.button.border
        border.color: input.activeFocus ? Theme.color.fgSubtle : Theme.color.border
      }

      Label {
        anchors.verticalCenter: parent.verticalCenter
        x: Theme.settings.controlPaddingX
        visible: input.text === ""
        text: "password"
        font.pixelSize: Theme.size.textSmall
        color: Theme.color.off
      }

      TextInput {
        id: input
        anchors.fill: parent
        anchors.leftMargin: Theme.settings.controlPaddingX
        anchors.rightMargin: Theme.settings.controlPaddingX
        verticalAlignment: TextInput.AlignVCenter
        clip: true
        echoMode: TextInput.Password
        passwordCharacter: "•"
        font.family: Theme.font.text
        font.weight: Theme.font.textWeight
        font.pixelSize: Theme.size.text
        color: Theme.color.fg
        selectionColor: Theme.color.surfaceAlt
        selectedTextColor: Theme.color.fg
        renderType: Theme.font.renderType
        activeFocusOnTab: root.open
        Keys.onReturnPressed: event => { event.accepted = true; root._send() }
        Keys.onEnterPressed: event => { event.accepted = true; root._send() }
        Keys.onEscapePressed: event => { event.accepted = true; root._cancel() }
      }
    }

    Button {
      id: connectButton
      anchors.verticalCenter: parent.verticalCenter
      text: "Connect"
      variant: "destructive"
      enabled: input.text !== ""
      onClicked: root._send()
    }

    Button {
      id: cancelButton
      anchors.verticalCenter: parent.verticalCenter
      text: "Cancel"
      onClicked: root._cancel()
    }
  }

  function _send() {
    if (input.text === "") return
    const p = input.text
    input.text = ""
    root.submit(p)
  }

  function _cancel() {
    input.text = ""
    root.cancel()
  }
}
