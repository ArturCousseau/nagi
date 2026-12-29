import QtQuick
import qs

// "↻ searching…" for a panel's header (Bluetooth, Wi-Fi; 35b): the refresh icon turning
// once per applet.spin ms (still when motion is off) + the text, applet.metaSize, fgSubtle.
// Not `active`: "Scan" with a still icon; a click is `clicked` (start a scan).
Item {
  id: root

  property bool active: false
  property bool clickable: true
  signal clicked()

  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: Theme.space.xs

    Icon {
      id: spinner
      anchors.verticalCenter: parent.verticalCenter
      name: "refresh"
      size: Theme.applet.metaSize
      color: text.color

      // not an Animator: starting one held the shell for some 0.3 s
      RotationAnimation on rotation {
        running: root.active && Theme.motion.enabled
        from: 0
        to: 360
        duration: Theme.applet.spin
        loops: Animation.Infinite
        onRunningChanged: if (!running) spinner.rotation = 0
      }
    }

    Label {
      id: text
      anchors.verticalCenter: parent.verticalCenter
      text: root.active ? "searching…" : "Scan"
      font.pixelSize: Theme.applet.metaSize
      color: area.containsMouse && !root.active ? Theme.color.fg : Theme.color.fgSubtle
    }
  }

  MouseArea {
    id: area
    anchors.fill: parent
    anchors.margins: -Theme.space.xs
    enabled: root.clickable && !root.active
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.clicked()
  }
}
