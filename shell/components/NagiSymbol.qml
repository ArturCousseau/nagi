import QtQuick
import QtQuick.Shapes
import qs

// The Nagi symbol (branding/symbol.svg: 64 × 64 grid, stroke 4, square caps, mitered
// joins), drawn in `color` (color.fg: the text color) at `size` logical px, from the same
// path data as the file (tests/components/symbol.test.mjs checks they match). The stroke
// scales with the drawing, as in Icon. Used by the bar, the Settings About page.
Item {
  id: root

  property color color: Theme.color.fg
  property real size: Theme.size.symbol

  implicitWidth: size
  implicitHeight: size

  Shape {
    width: 64
    height: 64
    scale: root.size / 64
    transformOrigin: Item.TopLeft
    preferredRendererType: Shape.CurveRenderer

    ShapePath {
      strokeColor: root.color
      strokeWidth: 4
      fillColor: "transparent"
      capStyle: ShapePath.SquareCap
      joinStyle: ShapePath.MiterJoin
      PathSvg { path: "M13 54 L19 14 H43 V46 L49 52 H56 V45" }
    }

    ShapePath {
      strokeColor: root.color
      strokeWidth: 4
      fillColor: "transparent"
      capStyle: ShapePath.SquareCap
      joinStyle: ShapePath.MiterJoin
      PathSvg { path: "M25 38 H37" }
    }
  }
}
