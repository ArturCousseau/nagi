import QtQuick
import qs
import qs.components

// One side of a hero row (LauncherHero): a value and its unit in the display font. It never
// leaves its side: the text shrinks from launcher.heroSize to heroMinSize to stay on one line;
// at the smallest it wraps, and what doesn't fit the height either ends in "…".
Item {
  id: root

  property var side: null          // items.js heroSide(): { value, unit, unitFirst, label }
  property real room: 0            // the height it may take

  readonly property string value: side ? side.value : ""
  readonly property string unit: side ? side.unit : ""
  readonly property real gap: unit !== "" ? Theme.launcher.iconGap : 0
  // how wide it is at heroSize, and the size that fits
  readonly property real full: valueWidth.advanceWidth + unitWidth.advanceWidth
  readonly property real fit: full > 0 ? Math.floor(Theme.launcher.heroSize * (width - gap) / full) : Theme.launcher.heroSize
  readonly property real size: Math.max(Theme.launcher.heroMinSize, Math.min(Theme.launcher.heroSize, fit))
  readonly property bool wrapped: fit < Theme.launcher.heroMinSize

  implicitHeight: (wrapped ? long.height : line.height) + (label.visible ? label.implicitHeight + Theme.launcher.titleGap : 0)

  TextMetrics {
    id: valueWidth
    text: root.value
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: Theme.launcher.heroSize
  }

  TextMetrics {
    id: unitWidth
    text: root.unit
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: Theme.launcher.heroSize
  }

  Row {
    id: line
    visible: !root.wrapped
    anchors.horizontalCenter: parent.horizontalCenter
    spacing: root.gap
    // a currency in front of its value ("R$ 114,04") when the answer says so
    layoutDirection: root.side && root.side.unitFirst ? Qt.RightToLeft : Qt.LeftToRight

    Label {
      text: root.value
      textFormat: Text.PlainText
      font.family: Theme.font.display
      font.weight: Theme.font.displayWeight
      font.pixelSize: root.size
      color: Theme.color.fgStrong
    }

    Label {
      visible: root.unit !== ""
      text: root.unit
      textFormat: Text.PlainText
      font.family: Theme.font.display
      font.weight: Theme.font.displayWeight
      font.pixelSize: root.size
      color: Theme.color.fgMuted
    }
  }

  Label {
    id: long
    visible: root.wrapped
    width: parent.width
    height: Math.min(implicitHeight, root.room)
    text: !root.side ? "" : root.unit === "" ? root.value : root.side.unitFirst ? root.unit + " " + root.value : root.value + " " + root.unit
    textFormat: Text.PlainText
    horizontalAlignment: Text.AlignHCenter
    wrapMode: Text.Wrap
    elide: Text.ElideRight
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: Theme.launcher.heroMinSize
    color: Theme.color.fgStrong
  }

  Label {
    id: label
    visible: text !== ""
    anchors.bottom: parent.bottom
    anchors.horizontalCenter: parent.horizontalCenter
    width: Math.min(implicitWidth, parent.width)
    text: root.side ? root.side.label : ""
    textFormat: Text.PlainText
    elide: Text.ElideRight
    font.pixelSize: Theme.launcher.heroLabelSize
    color: Theme.color.launcherNote
  }
}
