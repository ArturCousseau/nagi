import QtQuick
import qs

// The thin line round a surface (border.surface, color.border): the last child of the
// surface's Rectangle, on top of its content, same corners. Off with Settings
// appearance.surfaceBorders (Settings > Appearance > Surface borders). Never takes input.
// The greeter's copy has no Settings (nothing there reads ~/.config): there it is on, the
// default, without a ReferenceError (40a2).
Rectangle {
  anchors.fill: parent
  radius: parent.radius
  color: "transparent"
  border.width: (typeof Settings === "undefined" || Settings.surfaceBorders) ? Theme.border.surface : 0
  border.color: Theme.color.border
  z: 1
  enabled: false
}
