import QtQuick
import qs
import qs.components

// A line of text with the stretches the search matched underlined in color.active.
// Elides at its width; underlines past the cut aren't drawn.
Item {
  id: root

  property string text: ""
  property var ranges: []       // [[from, to], …]
  property color color: Theme.color.fg
  property real pixelSize: Theme.size.text

  implicitWidth: Math.ceil(label.implicitWidth)
  implicitHeight: label.implicitHeight

  Label {
    id: label
    width: root.width
    elide: Text.ElideRight
    text: root.text
    textFormat: Text.PlainText
    color: root.color
    font.pixelSize: root.pixelSize
  }

  FontMetrics {
    id: metrics
    font: label.font
  }

  Repeater {
    model: root.ranges

    Rectangle {
      required property var modelData
      // re-measured when the font arrives or changes
      readonly property string face: label.font.family + label.font.pixelSize
      readonly property real from: face ? metrics.advanceWidth(root.text.slice(0, modelData[0])) : 0
      readonly property real to: face ? metrics.advanceWidth(root.text.slice(0, modelData[1])) : 0

      x: from
      y: label.baselineOffset + Theme.menu.matchGap
      width: Math.max(0, Math.min(to, label.contentWidth) - from)
      height: Theme.menu.matchHeight
      color: Theme.color.active
    }
  }
}
