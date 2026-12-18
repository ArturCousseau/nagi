import QtQuick
import QtQuick.Effects
import qs

// A big number (font.display) painted with a vertical gradient, `topColor` → `bottomColor` (the theme's
// color.valueTop / valueBottom; muted: valueMutedTop / valueMutedBottom). The same two colors:
// a plain Label, no effect. Used by the stacked headline (VolumeRow, the calendar's day).
// The gradient spans the digits (baseline up to the cap height), not the line box.
Item {
  id: root

  property alias text: label.text
  property int pixelSize: Theme.applet.headlineSize
  property int weight: Theme.font.displayBoldWeight
  property color topColor: Theme.color.valueTop
  property color bottomColor: Theme.color.valueBottom
  readonly property bool graded: !Qt.colorEqual(topColor, bottomColor)

  implicitWidth: label.implicitWidth
  implicitHeight: label.implicitHeight
  baselineOffset: label.baselineOffset
  // the digits' height (they sit on the baseline): where the gradient starts
  readonly property real digitHeight: metrics.tightBoundingRect("0").height

  FontMetrics {
    id: metrics
    font: label.font
  }

  Label {
    id: label
    font.family: Theme.font.display
    font.weight: root.weight
    font.pixelSize: root.pixelSize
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
      // digits: from the cap height down to the baseline
      GradientStop {
        position: Math.max(0, (label.baselineOffset - root.digitHeight) / Math.max(1, label.height))
        color: root.topColor
      }
      GradientStop {
        position: Math.min(1, label.baselineOffset / Math.max(1, label.height))
        color: root.bottomColor
      }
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
