import QtQuick
import qs.components

// Agents: the icon and how many sessions are open; none: the icon alone in color.off.
// data: `nagi agents status`
AppletWidget {
  id: root

  readonly property int active: backendData !== null ? backendData.active : 0

  hidden: backendData === null
  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: root.theme.bar.iconGap

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: "agent"
      color: root.active > 0 ? root.theme.color.fg : root.theme.color.off
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: root.active > 0
      text: root.active
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
      font.pixelSize: root.theme.size.text
    }
  }
}
