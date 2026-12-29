import QtQuick
import qs

// A fixed column at the right of a panel item (35b): applet.columnWidth wide, the icon at
// its right edge, so the same icon lines up from row to row (Wi-Fi: × · lock · signal).
// Empty `icon`: the column keeps its room. `clickable`: a button (fgSubtle, hover fg;
// `destructive` hover danger); `color` overrides the resting color (the login, amber).
// `size`: the icon's (the × is applet.closeSize).
Item {
  id: root

  property string icon: ""
  property bool clickable: false
  property bool destructive: false
  property color color: Theme.color.fgSubtle
  property real size: Theme.size.icon
  signal clicked()

  implicitWidth: Theme.applet.columnWidth
  implicitHeight: Theme.size.icon

  Icon {
    visible: root.icon !== ""
    anchors.right: parent.right
    anchors.rightMargin: (Theme.size.icon - root.size) / 2
    anchors.verticalCenter: parent.verticalCenter
    name: root.icon
    size: root.size
    color: root.clickable && area.containsMouse ? (root.destructive ? Theme.color.danger : Theme.color.fg)
                                                 : root.color
  }

  MouseArea {
    id: area
    x: parent.width - Theme.size.icon - Theme.space.xs
    y: -Theme.space.xs
    width: Theme.size.icon + 2 * Theme.space.xs
    height: parent.height + 2 * Theme.space.xs
    enabled: root.clickable && root.icon !== ""
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.clicked()
  }
}
