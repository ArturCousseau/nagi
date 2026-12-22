import QtQuick
import qs

// One key cap (the launcher's and Settings'): "↵", "Ctrl", "K", "HYPR". layout.launcher akane: filled with a vertical
// gradient (keyTop → keyBottom) and a light top edge; plain: an outline in color.border.
Rectangle {
  id: root

  property alias text: label.text
  readonly property bool akane: Theme.layout.launcher === "akane"

  implicitHeight: Theme.launcher.keyHeight
  implicitWidth: Math.max(implicitHeight, Math.ceil(label.implicitWidth) + 2 * Theme.launcher.keyPaddingX)
  border.width: akane ? 0 : Theme.launcher.border
  border.color: Theme.color.border
  gradient: Gradient {
    GradientStop { position: 0; color: root.akane ? Theme.color.keyTop : "transparent" }
    GradientStop { position: 1; color: root.akane ? Theme.color.keyBottom : "transparent" }
  }

  Rectangle {
    visible: root.akane
    width: parent.width
    height: Theme.launcher.border
    color: Theme.color.sheen
  }

  Label {
    id: label
    anchors.centerIn: parent
    font.pixelSize: Theme.launcher.keySize
    color: Theme.color.item
  }
}
