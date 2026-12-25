import QtQuick
import qs
import qs.components

// One page in the sidebar: its icon (TileIcon) and title, settings.itemHeight tall.
// layout.settings plain: title fg; the current one on color.surfaceAlt, the stamp square at
// the right. akane: title fgMuted; the current one fgStrong with the glowing stamp after its
// name, no band. Hover: the title as the current one's.
Item {
  id: root

  property string icon: ""
  property string tint: "neutral"
  property string text: ""
  property bool current: false
  signal clicked()

  readonly property bool akane: Theme.layout.settings === "akane"
  readonly property real room: width - label.x - Theme.settings.itemPaddingX - Theme.settings.markGap - stamp.width

  implicitHeight: Theme.settings.itemHeight

  Rectangle {
    anchors.fill: parent
    visible: root.current && !root.akane
    color: Theme.color.surfaceAlt
    radius: Theme.radius.chip
  }

  TileIcon {
    id: icon
    x: Theme.settings.itemPaddingX
    anchors.verticalCenter: parent.verticalCenter
    // a page without an icon: the place stays empty
    visible: root.icon !== ""
    icon: root.icon
    tint: root.tint
  }

  Label {
    id: label
    x: icon.x + icon.width + Theme.settings.itemIconGap
    width: Math.min(implicitWidth, root.room)
    anchors.verticalCenter: parent.verticalCenter
    text: root.text
    elide: Text.ElideRight
    font.pixelSize: Theme.settings.itemSize
    color: root.current || area.containsMouse ? Theme.color.fgStrong
         : root.akane ? Theme.color.fgMuted : Theme.color.fg
  }

  StampMark {
    id: stamp
    x: root.akane ? label.x + label.width + Theme.settings.markGap : root.width - Theme.settings.itemPaddingX - width
    anchors.verticalCenter: parent.verticalCenter
    visible: root.current
  }

  MouseArea {
    id: area
    anchors.fill: parent
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.clicked()
  }
}
