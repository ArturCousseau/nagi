import QtQuick
import qs.components

// Docker: the icon and how many containers run (bar.iconGap apart); the daemon stopped:
// the icon alone in color.off. data: `nagi docker watch`
AppletWidget {
  id: root

  readonly property bool up: backendData !== null && backendData.daemon === true
  readonly property int running: up ? backendData.running : 0

  hidden: backendData === null
  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: root.theme.bar.iconGap

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: "container"
      color: root.up ? root.theme.color.fg : root.theme.color.off
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: root.running > 0
      text: root.running
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
      font.pixelSize: root.theme.size.text
    }
  }
}
