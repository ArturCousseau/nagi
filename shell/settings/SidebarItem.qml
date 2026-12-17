import QtQuick
import qs
import qs.components

// One sidebar category: icon (off) and title (fgMuted), settings.itemHeight tall. The
// current one: color.surfaceAlt behind, title fg, the stamp square (settings.markSize,
// color.active) at the right. Hover: title fg.
Item {
  id: root

  property string icon: ""
  property string text: ""
  property bool current: false
  signal clicked()

  implicitHeight: Theme.settings.itemHeight

  Rectangle {
    anchors.fill: parent
    visible: root.current
    color: Theme.color.surfaceAlt
    radius: Theme.radius.chip
  }

  Icon {
    id: icon
    x: Theme.settings.itemPaddingX
    anchors.verticalCenter: parent.verticalCenter
    // a page without an icon: the place stays empty
    visible: root.icon !== ""
    name: root.icon || "gear"
    color: root.current ? Theme.color.fgSubtle : Theme.color.off
  }

  Label {
    anchors.left: icon.right
    anchors.leftMargin: Theme.settings.itemIconGap
    anchors.right: mark.left
    anchors.rightMargin: Theme.space.sm
    anchors.verticalCenter: parent.verticalCenter
    text: root.text
    elide: Text.ElideRight
    color: root.current || area.containsMouse ? Theme.color.fg : Theme.color.fgMuted
  }

  Rectangle {
    id: mark
    anchors.right: parent.right
    anchors.rightMargin: Theme.settings.itemPaddingX
    anchors.verticalCenter: parent.verticalCenter
    width: Theme.settings.markSize
    height: Theme.settings.markSize
    visible: root.current
    color: Theme.color.active
  }

  MouseArea {
    id: area
    anchors.fill: parent
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.clicked()
  }
}
