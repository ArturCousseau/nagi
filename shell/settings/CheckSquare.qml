import QtQuick
import qs
import qs.components

// The Shortcuts table's on / off: a small square, filled when on, outlined when off. `dim`:
// nothing to turn (read only, or no key).
Item {
  id: root

  property bool checked: false
  property bool dim: false
  property bool ring: false
  signal toggled()

  implicitWidth: Theme.settings.checkSize
  implicitHeight: Theme.settings.checkSize
  opacity: dim ? Theme.settings.offOpacity : 1

  Rectangle {
    anchors.fill: parent
    color: root.checked ? Theme.color.fg : "transparent"
    border.width: root.checked ? 0 : Theme.button.border
    border.color: Theme.color.border
  }

  MouseArea {
    anchors.fill: parent
    anchors.margins: -Theme.space.xs
    enabled: !root.dim
    cursorShape: Qt.PointingHandCursor
    onClicked: root.toggled()
  }

  FocusRing { shown: root.ring }
}
