import QtQuick
import qs.components

// Example applet and template for `nagi applet new`: icon + the value its backend
// prints. Reads backendData ({"cpu": 12} from backend.sh), shows "–" until the first
// value arrives. Collapsible (manifest.json), so it sits left of "‹".
AppletWidget {
  id: root

  // optional output: true hides the applet from the bar
  hidden: false

  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: root.theme.bar.iconGap

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: root.settings.icon || "container"
      color: root.theme.color.fgSubtle
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      text: root.backendData && root.backendData.cpu !== undefined ? root.backendData.cpu + "%" : "–"
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
      font.pixelSize: root.theme.size.text
      color: root.theme.color.fgSubtle
    }
  }
}
