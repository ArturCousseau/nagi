import QtQuick
import Quickshell
import qs

// Divider line in color.border, size.dividerWidth thick.
//   vertical (default): size.dividerHeight tall, centered in its parent (the bar: only
//   after 凪 and between collapsible and fixed applets)
//   horizontal: set `horizontal: true` and a width (panels: between sections)
// At a fractional scale (1.25, 1.5) a 1 px line would cover parts of two physical pixels
// and look paler than its neighbours, so what is drawn has a whole number of them and
// starts on one (36a). The item itself keeps its logical size: nothing moves.
Item {
  id: root

  property bool horizontal: false
  // arrangement of the horizontal one (Theme.layout.divider): only space is drawn
  readonly property string layout: Theme.layout.divider

  anchors.verticalCenter: !horizontal && parent ? parent.verticalCenter : undefined
  implicitWidth: horizontal ? 0 : Theme.size.dividerWidth
  implicitHeight: horizontal ? Theme.size.dividerWidth : Theme.size.dividerHeight

  readonly property real dpr: QsWindow.window ? QsWindow.window.devicePixelRatio : 1
  readonly property real thickness: Math.max(1, Math.floor(Theme.size.dividerWidth * dpr + 0.001)) / dpr

  // position in the window: reading every ancestor's x / y keeps it a live binding
  function _offset(axis) {
    let v = 0
    for (let p = root; p; p = p.parent) v += p[axis]
    return Math.round(v * root.dpr) / root.dpr - v
  }

  Rectangle {
    x: root.horizontal ? 0 : root._offset("x")
    y: root.horizontal ? root._offset("y") : 0
    width: root.horizontal ? root.width : root.thickness
    height: root.horizontal ? root.thickness : root.height
    color: Theme.color.border
  }
}
