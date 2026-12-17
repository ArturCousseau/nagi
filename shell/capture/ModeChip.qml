import QtQuick
import qs
import qs.components

// One choice of the mode bar: icon and label, filled when selected. `mark`: an on/off
// square after the label (stamp red when on). `numeric`: the label is a number.
Rectangle {
  id: root

  property string icon
  property string text
  property bool selected: false
  property bool available: true
  property bool mark: false
  property bool marked: false
  property bool numeric: false
  signal clicked()

  readonly property color ink: !available ? Theme.color.offMuted : selected || area.containsMouse ? Theme.color.fg : Theme.color.fgMuted

  width: content.width + 2 * Theme.capture.chipPaddingX
  height: Theme.capture.chipHeight
  radius: Theme.radius.chip
  color: selected ? Theme.color.surfaceAlt : "transparent"

  Row {
    id: content
    x: Theme.capture.chipPaddingX
    height: parent.height
    spacing: Theme.capture.chipGap

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: root.icon
      color: root.ink
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      text: root.text
      color: root.ink
      font.family: root.numeric ? Theme.font.display : Theme.font.text
      font.weight: root.numeric ? Theme.font.displayWeight : Theme.font.textWeight
    }

    Rectangle {
      visible: root.mark
      anchors.verticalCenter: parent.verticalCenter
      width: Theme.capture.markSize
      height: Theme.capture.markSize
      color: root.marked ? Theme.color.active : "transparent"
      border.width: root.marked ? 0 : Theme.capture.markBorder
      border.color: root.available ? Theme.color.off : Theme.color.offMuted
    }
  }

  MouseArea {
    id: area
    anchors.fill: parent
    enabled: root.available
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.clicked()
  }
}
