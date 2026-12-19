import QtQuick
import qs
import qs.components
import qs.greeter

// "session  Hyprland  ›": Enter, Space, → or ↓ (or a click) asks for the list (`open`).
// layout.greeter akane (44f): "Session Hyprland ⌄", greeter.sessionSize, the name color.fgStrong
// (the same words, drawn with a capital; the chevron points down, up while the list is open).
Item {
  id: root

  required property PointerGate gate
  property bool listed: false
  readonly property bool akane: Theme.layout.greeter === "akane"
  signal open()

  activeFocusOnTab: true
  width: row.width
  height: Theme.greeter.userHeight

  Keys.onReturnPressed: root.open()
  Keys.onEnterPressed: root.open()
  Keys.onSpacePressed: root.open()
  Keys.onRightPressed: root.open()
  Keys.onDownPressed: root.open()
  Keys.onUpPressed: root.open()

  GreeterRing { visible: root.activeFocus }

  Row {
    id: row
    anchors.verticalCenter: parent.verticalCenter
    spacing: root.akane ? Theme.greeter.sessionGap : Theme.greeter.itemGap

    Label {
      anchors.verticalCenter: parent.verticalCenter
      font.pixelSize: root.akane ? Theme.greeter.sessionSize : Theme.size.text
      color: root.akane ? Theme.color.item : Theme.color.fgSubtle
      text: root.akane ? "Session" : "session"
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      font.pixelSize: root.akane ? Theme.greeter.sessionSize : Theme.size.text
      color: root.akane ? Theme.color.fgStrong : Theme.color.fg
      text: Greeter.session ? Greeter.session.name : "none"
    }

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: "chevron-right"
      rotation: root.akane ? (root.listed ? -90 : 90) : root.listed ? 90 : 0
      color: area.hovered ? (root.akane ? Theme.color.fgStrong : Theme.color.fg) : root.akane ? Theme.color.item : Theme.color.fgSubtle
    }
  }

  GreeterHover {
    id: area
    anchors.fill: parent
    gate: root.gate
    onClicked: root.open()
  }
}
