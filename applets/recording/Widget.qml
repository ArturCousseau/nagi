import QtQuick
import qs.components
import qs.services

// The recording chip: only while a recording runs (services/Recording), first on the
// bar's right, before the applets ("fixed": the bar draws it itself). A size.chip tall
// color.surface chip: the stamp (color.active; paused: color.off) and the time recorded
// (font.display). A click opens the panel (Panel.qml).
AppletWidget {
  id: root

  hidden: !Recording.active

  implicitWidth: chip.width
  implicitHeight: chip.height

  Rectangle {
    id: chip
    width: row.width + 2 * root.theme.recording.chipPaddingX
    height: root.theme.size.chip
    color: root.panelOpen ? root.theme.color.surfaceAlt : root.theme.color.surface
    radius: root.theme.radius.chip

    Row {
      id: row
      anchors.centerIn: parent
      spacing: root.theme.recording.chipGap

      Rectangle {
        anchors.verticalCenter: parent.verticalCenter
        width: root.theme.recording.markSize
        height: width
        radius: root.theme.radius.chip
        color: Recording.paused ? root.theme.color.off : root.theme.color.active
      }

      Label {
        anchors.verticalCenter: parent.verticalCenter
        text: Recording.elapsedText
        font.family: root.theme.font.display
        font.weight: root.theme.font.displayWeight
        font.pixelSize: root.theme.size.text
        color: Recording.paused ? root.theme.color.fgSubtle : root.theme.color.fg
      }
    }
  }
}
