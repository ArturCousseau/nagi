import QtQuick
import qs.components
import qs.services

// The bell. Click: the history panel (Panel.qml).
//   hasNew → size.dot color.active square in the top-right corner: an unread notification
//            (Notifications.hasUnread), or the simulated settings.hasNew
//   dnd    → bell-off in color.off: Do not disturb (Notifications.dnd), or the simulated
//            settings.dnd
AppletWidget {
  id: root

  readonly property bool hasNew: Notifications.hasUnread || settings.hasNew === true
  readonly property bool dnd: Notifications.dnd || settings.dnd === true

  implicitWidth: bell.implicitWidth
  implicitHeight: bell.implicitHeight

  Icon {
    id: bell
    name: root.dnd ? "bell-off" : "bell"
    color: root.dnd ? root.theme.color.off : root.theme.color.fg
  }

  // "new" dot: 5×5 square, top-right corner
  Rectangle {
    visible: root.hasNew
    anchors.top: parent.top
    anchors.right: parent.right
    width: root.theme.size.dot
    height: root.theme.size.dot
    radius: root.theme.radius.chip
    color: root.theme.color.active
  }
}
