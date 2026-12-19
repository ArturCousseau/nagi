import QtQuick
import QtQuick.Effects
import qs
import qs.components

// One choice of the mode bar: icon and label, filled when selected. `mark`: an on/off
// square after the label (stamp red when on). `numeric`: the label is a number.
// layout.capture akane (44e): no fill when selected, the name in fgStrong with the stamp
// (StampMark) after it; an option's red square glows; labels start with a capital (only drawn so).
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

  readonly property bool akane: Theme.layout.capture === "akane"
  readonly property color ink: !available ? Theme.color.offMuted
    : selected ? (akane ? Theme.color.fgStrong : Theme.color.fg)
    : area.containsMouse ? Theme.color.fg : Theme.color.fgMuted

  width: content.width + 2 * Theme.capture.chipPaddingX
  height: Theme.capture.chipHeight
  radius: Theme.radius.chip
  color: selected && !akane ? Theme.color.surfaceAlt : "transparent"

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
      text: root.akane && !root.numeric ? root.text.charAt(0).toUpperCase() + root.text.slice(1) : root.text
      font.pixelSize: Theme.capture.labelSize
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

      layer.enabled: root.akane && root.marked && Theme.applet.markGlow > 0
      layer.effect: MultiEffect {
        autoPaddingEnabled: true
        shadowEnabled: true
        shadowColor: Theme.color.active
        shadowOpacity: Theme.applet.markGlowOpacity
        shadowBlur: Math.min(1, Theme.applet.markGlow / 16)
      }
    }

    // Akane: the chosen mode's stamp
    StampMark {
      visible: root.akane && root.selected && !root.mark && !root.numeric
      anchors.verticalCenter: parent.verticalCenter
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
