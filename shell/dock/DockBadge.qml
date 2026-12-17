import QtQuick
import qs
import qs.components
import "js/badges.js" as Badges

// An app's notification count on its dock icon: a stamp square (color.active, square
// corners) dock.badgeSize wide, the count in color.activeFg (font.display,
// dock.badgeTextSize) centred; "9+" past nine (the square widens to fit it). DockItem puts
// its top-right corner on the icon's, dock.badgeOffset out of it. Hidden at 0.
Rectangle {
  id: root

  property int count: 0
  property real dpr: 1

  readonly property string text: Badges.label(count)

  visible: text !== ""
  implicitWidth: Math.max(Theme.dock.badgeSize, Math.ceil(label.implicitWidth) + 2 * Theme.space.xs)
  implicitHeight: Theme.dock.badgeSize
  radius: Theme.radius.panel
  color: Theme.color.active

  Label {
    id: label
    anchors.centerIn: parent
    text: root.text
    font.family: Theme.font.display
    font.weight: Theme.font.displayBoldWeight
    font.pixelSize: Theme.dock.badgeTextSize
    color: Theme.color.activeFg
  }
}
