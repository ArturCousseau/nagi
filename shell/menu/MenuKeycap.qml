import QtQuick
import qs
import qs.components

// A key in a box: "↵", "ctrl K". font.monoSmall.
Rectangle {
  id: root

  property alias text: label.text
  property color fill: "transparent"

  implicitHeight: Theme.menu.keyHeight
  implicitWidth: Math.max(implicitHeight, Math.ceil(label.implicitWidth) + 2 * Theme.menu.keyPaddingX)
  color: fill
  border.width: Theme.menu.border
  border.color: Theme.color.border

  Label {
    id: label
    anchors.centerIn: parent
    font.family: Theme.font.monoSmall
    font.pixelSize: Theme.size.monoSmall
    color: Theme.color.fgSubtle
  }
}
