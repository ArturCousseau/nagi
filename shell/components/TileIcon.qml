import QtQuick
import qs

// Nagi's own icon in a small rounded square: a settings page's, an applet's and, in the
// akane launcher, a command's, a menu item's and the footer's 凪. `icon`: a name of
// icons.json, or "mark:凪" (a character in the display font). `tint`: its color
// (color.tint*, never the stamp red). The square is filled with the tint, the glyph is in
// color.bg, in every theme. The sizes are the settings' unless given (launcher.tile*).
Item {
  id: root

  property string icon: ""
  property string tint: "neutral"
  property real size: Theme.settings.tileSize
  property real radius: Theme.settings.tileRadius
  property real glyph: Theme.settings.tileGlyph

  readonly property bool mark: icon.indexOf("mark:") === 0
  readonly property color shade: tint === "blue" ? Theme.color.tintBlue
    : tint === "cyan" ? Theme.color.tintCyan
    : tint === "purple" ? Theme.color.tintPurple
    : tint === "green" ? Theme.color.tintGreen
    : tint === "orange" ? Theme.color.tintOrange
    : tint === "yellow" ? Theme.color.tintYellow : Theme.color.tintNeutral

  implicitWidth: size
  implicitHeight: size

  Rectangle {
    anchors.fill: parent
    radius: root.radius
    color: root.shade
  }

  Icon {
    anchors.centerIn: parent
    visible: !root.mark
    name: root.mark ? "" : root.icon
    size: root.glyph
    stroke: Theme.settings.tileStroke
    color: Theme.color.bg
  }

  Label {
    anchors.centerIn: parent
    visible: root.mark
    text: root.mark ? root.icon.slice(5) : ""
    font.family: Theme.font.display
    font.weight: Theme.font.displayBoldWeight
    font.pixelSize: root.glyph
    color: Theme.color.bg
  }
}
