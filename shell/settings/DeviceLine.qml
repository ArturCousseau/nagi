import QtQuick
import qs
import qs.components

// One device of the Bluetooth page (BluetoothView): its type's icon, the name (fgMuted), the
// stamp while connected, the detail after it (textSmall off: "Connected · 80%", "Not
// connected", "Connecting…", "Pairing… confirm the code 482 913 on the device"; a refusal in
// color.warning), and at the right × (a paired one, on hover: forget) and the outline
// Button (Connect / Disconnect / Pair / Cancel; waiting: greyed, no click). Nameless:
// "Unknown device", all of it greyed (the Button too, still usable). Hover: surfaceAlt.
// `line` / `forgetLine`: the `nagi` lines shown in the header while hovered.
Item {
  id: root

  property var lineState: ({})        // Lists.btRow
  property string line: ""
  property string forgetLine: ""

  signal pressed()
  signal forget()

  readonly property bool hovered: hover.hovered

  implicitHeight: Theme.settings.listRowHeight

  function showHint(text) { SettingsState.hint = text }
  function hideHint(text) { if (SettingsState.hint === text) SettingsState.hint = "" }

  HoverHandler {
    id: hover
    onHoveredChanged: hovered ? root.showHint(root.line) : root.hideHint(root.line)
  }

  Rectangle {
    anchors.fill: parent
    anchors.leftMargin: -Theme.space.md
    anchors.rightMargin: -Theme.space.md
    visible: root.hovered
    radius: Theme.radius.chip
    color: Theme.color.surfaceAlt
  }

  Row {
    anchors.left: parent.left
    anchors.right: actions.left
    anchors.rightMargin: Theme.space.lg
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.space.sm
    clip: true

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: root.lineState.icon || "bluetooth"
      color: root.lineState.dim ? Theme.color.border : Theme.color.fgSubtle
    }

    Item { width: Theme.space.xs; height: 1 }

    Label {
      id: name
      anchors.verticalCenter: parent.verticalCenter
      width: Math.min(implicitWidth, parent.width / 2)
      elide: Text.ElideRight
      text: root.lineState.label || ""
      color: root.lineState.dim ? Theme.color.off : Theme.color.fgMuted
    }

    Rectangle {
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
      color: root.lineState.warning ? Theme.color.warning
           : root.lineState.dim ? Theme.color.border : Theme.color.off
    }
  }

  Row {
    id: actions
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

    Item {
      id: buttonBox
      anchors.verticalCenter: parent.verticalCenter
      width: button.implicitWidth
      height: button.implicitHeight
      activeFocusOnTab: !!root.lineState.buttonEnabled
      Keys.onSpacePressed: root.pressed()
      Keys.onReturnPressed: root.pressed()
      Keys.onEnterPressed: root.pressed()

      Button {
        id: button
        text: root.lineState.button || ""
        enabled: !!root.lineState.buttonEnabled
        dim: !!root.lineState.dim
        // the focus ring only comes with the keyboard (Tab): a click doesn't take focus
        focused: buttonBox.activeFocus && enabled
        onClicked: root.pressed()
      }
    }
  }
}
