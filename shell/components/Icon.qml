import QtQuick
import QtQuick.Shapes
import qs
import qs.icons

// Stroke icon from icons.json, drawn at size.icon logical px (14).
// Paths are in a 24×24 box; the shape is scaled down, so the stroke scales with it
// (size.iconStroke = 1.5 in icon units). CurveRenderer keeps it sharp at any scale.
Item {
  id: root

  property string name
  property color color: Theme.color.fg
  property real size: Theme.size.icon
  property real stroke: Theme.size.iconStroke   // in icon units

  implicitWidth: size
  implicitHeight: size

  Shape {
    width: 24
    height: 24
    scale: root.size / 24
    transformOrigin: Item.TopLeft
    preferredRendererType: Shape.CurveRenderer

    ShapePath {
      strokeColor: root.color
      strokeWidth: root.stroke
      fillColor: "transparent"
      capStyle: ShapePath.RoundCap
      joinStyle: ShapePath.RoundJoin
      // no name: nothing drawn (an empty column, e.g. PanelSlot)
      PathSvg { path: root.name !== "" ? Icons.path(root.name) : "" }
    }
  }
}
