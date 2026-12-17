import QtQuick
import qs

// A panel's footer line: the light action (the default property's items, FooterLink, 12 px)
// on the LEFT, the settings link (hidden when `linkText` is empty) on the RIGHT, always on
// one line. `applet`: the settings link at applet.linkSize (13); dialogs keep textSmall.
Item {
  id: root

  property bool applet: false
  property string linkText: ""
  signal linkClicked()

  default property alias content: extra.data

  height: Math.max(link.visible ? link.implicitHeight : 0, extra.implicitHeight)

  Row {
    id: extra
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.space.md
  }

  FooterLink {
    id: link
    visible: root.linkText !== ""
    anchors.verticalCenter: parent.verticalCenter
    anchors.right: parent.right
    text: root.linkText
    font.pixelSize: root.applet ? Theme.applet.linkSize : Theme.size.textSmall
    onClicked: root.linkClicked()
  }
}
