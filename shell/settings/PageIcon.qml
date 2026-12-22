import QtQuick
import qs
import qs.components

// A page's icon in the sidebar, a small rounded square (settings.tile*). `icon`: a name of
// icons.json, or "mark:凪" (a character in the display font). `tint`: the page's color
// (color.tint*, never the stamp red).
//   layout.settings plain: the square filled with the tint, the glyph in color.bg
//   akane: the launcher's tile (TileFace), the glyph in the tint, its right and bottom edges
//          lit by it (settings.tileEdge)
Item {
  id: root

  property string icon: ""
  property string tint: "neutral"

  readonly property bool akane: Theme.layout.settings === "akane"
  readonly property bool mark: icon.indexOf("mark:") === 0
  readonly property color shade: tint === "blue" ? Theme.color.tintBlue
    : tint === "cyan" ? Theme.color.tintCyan
    : tint === "purple" ? Theme.color.tintPurple
    : tint === "green" ? Theme.color.tintGreen
    : tint === "orange" ? Theme.color.tintOrange
    : tint === "yellow" ? Theme.color.tintYellow : Theme.color.tintNeutral
  readonly property color ink: akane ? shade : Theme.color.bg

  implicitWidth: Theme.settings.tileSize
  implicitHeight: Theme.settings.tileSize

  Rectangle {
    anchors.fill: parent
    radius: Theme.settings.tileRadius
    color: root.akane ? Qt.tint(Theme.color.tileBottom, Qt.alpha(root.shade, Theme.settings.tileEdge)) : root.shade
  }

  TileFace {
    visible: root.akane
    width: parent.width - Theme.size.dividerWidth
    height: parent.height - Theme.size.dividerWidth
    radius: Theme.settings.tileRadius
  }

  Icon {
    anchors.centerIn: parent
    visible: !root.mark
    name: root.mark ? "" : root.icon
    size: Theme.settings.tileGlyph
    stroke: Theme.settings.tileStroke
    color: root.ink
  }

  Label {
    anchors.centerIn: parent
    visible: root.mark
    text: root.mark ? root.icon.slice(5) : ""
    font.family: Theme.font.display
    font.weight: Theme.font.displayBoldWeight
    font.pixelSize: Theme.settings.tileGlyph
    color: root.ink
  }
}
