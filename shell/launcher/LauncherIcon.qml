import QtQuick
import qs
import qs.components
import qs.services

// An item's icon: a glyph of Nagi's (icons.json), an app's icon from the icon theme (the
// dock's resolver, AppIcons) or a picture file. layout.launcher akane: a glyph sits in a
// tile (tileTop → tileBottom, tileRadius, a light top edge); an app's icon is drawn as is,
// the tile's size. plain: the glyph alone in fgSubtle. A mark (45d2, "mark:凪") is one character in
// the display font, in the same tile.
Item {
  id: root

  property var icon: null        // items.js icon(): { kind: glyph | mark | theme | path, name }
  property real size: Theme.launcher.tileSize
  property real glyph: Theme.launcher.glyphSize
  property real radius: Theme.launcher.tileRadius

  readonly property bool akane: Theme.layout.launcher === "akane"
  readonly property string kind: icon ? icon.kind : "glyph"

  implicitWidth: size
  implicitHeight: size

  Rectangle {
    anchors.fill: parent
    visible: root.akane && (root.kind === "glyph" || root.kind === "mark")
    radius: root.radius
    gradient: Gradient {
      GradientStop { position: 0; color: Theme.color.tileTop }
      GradientStop { position: 1; color: Theme.color.tileBottom }
    }

    Rectangle {
      x: root.radius
      width: parent.width - 2 * root.radius
      height: Theme.launcher.border
      color: Theme.color.sheen
    }
  }

  Icon {
    anchors.centerIn: parent
    visible: root.kind === "glyph"
    name: root.kind === "glyph" && root.icon ? root.icon.name : "apps"
    size: root.glyph
    color: root.akane ? Theme.color.fgMuted : Theme.color.fgSubtle
  }

  Label {
    anchors.centerIn: parent
    visible: root.kind === "mark"
    text: root.kind === "mark" ? root.icon.name : ""
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: root.glyph
    color: root.akane ? Theme.color.fgMuted : Theme.color.fgSubtle
  }

  AppIcon {
    anchors.centerIn: parent
    visible: root.kind !== "glyph" && root.kind !== "mark"
    size: root.akane ? root.size : Theme.launcher.appIconSize
    glyph: root.glyph
    backing: false
    fallbackIcon: "apps"
    source: root.kind === "theme" ? AppIcons.url(root.icon.name)
          : root.kind === "path" ? "file://" + root.icon.name : ""
  }
}
