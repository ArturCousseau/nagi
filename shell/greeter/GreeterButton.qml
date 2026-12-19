import QtQuick
import qs
import qs.components

// The greeter's outline button: taller than the panels' (greeter.button*), reached by
// Tab, activated by Enter or Space.
Item {
  id: root

  property string text: ""
  required property PointerGate gate
  signal clicked()

  activeFocusOnTab: true
  implicitWidth: label.implicitWidth + 2 * Theme.greeter.buttonPaddingX
  implicitHeight: Theme.greeter.buttonHeight

  Keys.onReturnPressed: root.clicked()
  Keys.onEnterPressed: root.clicked()
  Keys.onSpacePressed: root.clicked()

  GreeterRing { visible: root.activeFocus }

  Rectangle {
    anchors.fill: parent
    color: "transparent"
    radius: Theme.radius.chip
    border.width: Theme.button.border
    border.color: area.hovered || root.activeFocus ? Theme.color.fgSubtle : Theme.color.border
  }

  Label {
    id: label
    anchors.centerIn: parent
    font.pixelSize: Theme.greeter.buttonSize
    text: root.text
  }

  GreeterHover {
    id: area
    anchors.fill: parent
    gate: root.gate
    onClicked: root.clicked()
  }
}
