import QtQuick
import qs.components

// GitHub: the branch icon, a size.dot color.active square in its corner while there are
// unread notifications or reviews asked of me; color.off when no query of `gh` answers.
// data: `nagi github status`
AppletWidget {
  id: root

  readonly property bool failed: backendData !== null && backendData.error !== undefined

  hidden: backendData === null
  implicitWidth: icon.implicitWidth
  implicitHeight: icon.implicitHeight

  Icon {
    id: icon
    name: "branch"
    color: root.failed ? root.theme.color.off : root.theme.color.fg
  }

  Rectangle {
    visible: root.backendData !== null && (root.backendData.unread > 0 || root.backendData.review.length > 0)
    anchors.top: parent.top
    anchors.right: parent.right
    width: root.theme.size.dot
    height: root.theme.size.dot
    radius: root.theme.radius.chip
    color: root.theme.color.active
  }
}
