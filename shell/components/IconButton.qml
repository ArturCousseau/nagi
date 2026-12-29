import QtQuick
import qs

// A small clickable icon for panel rows: fgSubtle, hover fg (destructive: hover danger;
// warning: always color.warning, e.g. Wi-Fi's captive-portal login).
// size.icon square; the click area reaches space.xs past it.
Item {
  id: root

  property string icon
  property bool destructive: false
  property bool warning: false
  signal clicked()

  anchors.verticalCenter: parent ? parent.verticalCenter : undefined
  implicitWidth: Theme.size.icon
  implicitHeight: Theme.size.icon

  Icon {
    name: root.icon
    color: root.warning ? Theme.color.warning
         : area.containsMouse ? (root.destructive ? Theme.color.danger : Theme.color.fg)
         : Theme.color.fgSubtle
  }

  MouseArea {
    id: area
    anchors.fill: parent
    anchors.margins: -Theme.space.xs
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.clicked()
  }
}
