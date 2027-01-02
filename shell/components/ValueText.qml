import QtQuick
import QtQuick.Effects
import qs

// A big number (font.display) painted with a gradient, `topColor` → `bottomColor` (the theme's
// color.valueTop / valueBottom; muted: valueMutedTop / valueMutedBottom). The same two colors:
// a plain Label, no effect. Used by the stacked headline (VolumeRow, the calendar's day).
// The gradient runs left to right across the text (the canvas's 100deg, nearly horizontal):
// `topColor` up to 25% of the width, then fading to `bottomColor` at 100%.
Item {
  id: root

  property alias text: label.text
  property int pixelSize: Theme.applet.headlineSize
  property int weight: Theme.font.displayBoldWeight
  // >= 0: the text is at most this wide and elides at the right
  property real maxWidth: -1
  // where along the text the gradient starts to fade (0–1), and the glyphs' extra spacing
  property real fadeStart: 0.25
  property real letterSpacing: 0
  property color topColor: Theme.color.valueTop
  property color bottomColor: Theme.color.valueBottom
  // drawn by software (`nagi applet check`, with no screen), there are no effects: the top color alone
  readonly property bool graded: !Qt.colorEqual(topColor, bottomColor) && GraphicsInfo.api !== GraphicsInfo.Software

  implicitWidth: label.width
  implicitHeight: label.implicitHeight
  baselineOffset: label.baselineOffset

  Label {
    id: label
    font.family: Theme.font.display
    font.weight: root.weight
    font.pixelSize: root.pixelSize
    font.letterSpacing: root.letterSpacing
    width: root.maxWidth >= 0 ? Math.min(implicitWidth, root.maxWidth) : implicitWidth
    elide: Text.ElideRight
    color: root.topColor
    visible: !root.graded
    layer.enabled: root.graded
  }

  Rectangle {
    id: fill
    anchors.fill: label
    visible: false
    layer.enabled: root.graded
    gradient: Gradient {
      orientation: Gradient.Horizontal
      GradientStop { position: root.fadeStart; color: root.topColor }
      GradientStop { position: 1.0; color: root.bottomColor }
    }
  }

  // only while there is a gradient: a mask left on a label whose layer went off warns
  Loader {
    anchors.fill: label
    active: root.graded

    sourceComponent: MultiEffect {
      source: fill
      maskEnabled: true
      maskSource: label
      maskThresholdMin: 0.5
      maskSpreadAtMin: 1.0
    }
  }
}
