import QtQuick
import QtQuick.Shapes
import qs

// Battery from the canvas spec (icons.json "_battery"): viewBox 0 0 26 14 drawn at 22×12.
// Outline rect x0.75 y0.75 w21.5 h12.5 rx3.5 stroke 1.3 (inner edge x1.4–21.6,
// y1.4–12.6); level rect x3 y3 h8 rx1.6, width = 17 × level, so at 100 % it fills the
// outline with the same 1.6 gap on every side; nub x23.5 y4.5 w1.8 h5 rx0.9 filled.
// charging: a bolt in the middle of the body, filled with `color`, outlined in
// `knockout` (the background behind the icon) so it stands out over the level too.
Item {
  id: root

  property real level: 0 // 0–1
  property color color: Theme.color.fg
  property bool charging: false
  property color knockout: Theme.color.bgAlt

  // drawn size from the spec (22×12 logical)
  implicitWidth: 22
  implicitHeight: 12

  Shape {
    width: 26
    height: 14
    preferredRendererType: Shape.CurveRenderer
    transform: Scale { xScale: root.width / 26; yScale: root.height / 14 }

    ShapePath {
      strokeColor: root.color
      strokeWidth: 1.3
      fillColor: "transparent"
      PathRectangle { x: 0.75; y: 0.75; width: 21.5; height: 12.5; radius: 3.5 }
    }
    ShapePath {
      strokeWidth: -1
      fillColor: root.color
      PathRectangle { x: 3; y: 3; width: 17 * Math.max(0, Math.min(1, root.level)); height: 8; radius: 1.6 }
    }
    ShapePath {
      strokeWidth: -1
      fillColor: root.color
      PathRectangle { x: 23.5; y: 4.5; width: 1.8; height: 5; radius: 0.9 }
    }
  }

  // bolt, centred on the body (inner x 1.4–21.6, y 1.4–12.6). Its own Shape, present
  // only while charging: a transparent path still left marks on the level.
  Shape {
    visible: root.charging
    width: 26
    height: 14
    preferredRendererType: Shape.CurveRenderer
    transform: Scale { xScale: root.width / 26; yScale: root.height / 14 }

    ShapePath {
      strokeColor: root.knockout
      strokeWidth: 1.0
      joinStyle: ShapePath.MiterJoin
      fillColor: root.color
      startX: 13.7; startY: 2.0
      PathLine { x: 7.4; y: 8.0 }
      PathLine { x: 11.0; y: 8.0 }
      PathLine { x: 9.5; y: 12.0 }
      PathLine { x: 15.8; y: 6.0 }
      PathLine { x: 12.2; y: 6.0 }
      PathLine { x: 13.7; y: 2.0 }
    }
  }
}
