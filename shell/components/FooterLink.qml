import QtQuick
import qs

// Underlined text link of a panel's footer: the light action on the left ("Today",
// "Clear all", "Open overview": applet.actionSize) and the settings link on the right
// (PanelFooter sets applet.linkSize). fgSubtle, hover fg.
Label {
  id: root

  signal clicked()

  font.pixelSize: Theme.applet.actionSize
  font.underline: true
  color: area.containsMouse ? Theme.color.fg : Theme.color.fgSubtle

  MouseArea {
    id: area
    anchors.fill: parent
    anchors.margins: -Theme.space.xs
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.clicked()
  }
}
