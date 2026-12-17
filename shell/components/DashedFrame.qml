import QtQuick
import QtQuick.Shapes

// A dashed rectangle outline, square corners, inside the item (the overview's drop target).
//   color, lineWidth, dash (px of line, then px of gap)
Shape {
  id: root

  property color color: "transparent"
  property real lineWidth: 1
  property real dash: 4

  readonly property real _h: lineWidth / 2

  ShapePath {
    strokeColor: root.color
    strokeWidth: root.lineWidth
    fillColor: "transparent"
    strokeStyle: ShapePath.DashLine
    dashPattern: [root.dash / Math.max(root.lineWidth, 1), root.dash / Math.max(root.lineWidth, 1)]
    capStyle: ShapePath.FlatCap
    joinStyle: ShapePath.MiterJoin

    startX: root._h
    startY: root._h
    PathLine { x: root.width - root._h; y: root._h }
    PathLine { x: root.width - root._h; y: root.height - root._h }
    PathLine { x: root._h; y: root.height - root._h }
    PathLine { x: root._h; y: root._h }
  }
}
