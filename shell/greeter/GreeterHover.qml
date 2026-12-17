import QtQuick
import qs.components

// A click area that lights up only once the pointer really moves (PointerGate): what
// appears under a resting pointer isn't hovered.
MouseArea {
  id: root

  required property PointerGate gate
  property bool hovered: false
  signal pointed()

  hoverEnabled: true
  cursorShape: Qt.PointingHandCursor
  onPositionChanged: mouse => {
    if (!root.gate.moved(root, mouse.x, mouse.y)) return
    root.hovered = true
    root.pointed()
  }
  onExited: root.hovered = false
}
