import QtQuick
import qs
import qs.components
import qs.services

// An item's icon: a glyph of Nagi's (icons.json), an app's icon from the icon theme (the
// dock's resolver, AppIcons) or a picture file. layout.launcher akane: a glyph sits in a
// square of its tint (TileIcon, as in Settings: 47b); an app's icon is drawn as is, the
// tile's size. plain: the glyph alone in fgSubtle. A mark (45d2, "mark:凪") is one character
// in the display font, in the same square.
Item {
  id: root

  property var icon: null        // items.js icon(): { kind: glyph | mark | theme | path, name, tint }
  property real size: Theme.launcher.tileSize
  property real glyph: Theme.launcher.glyphSize
  property real radius: Theme.launcher.tileRadius

  readonly property bool akane: Theme.layout.launcher === "akane"
  readonly property string kind: icon ? icon.kind : "glyph"

  implicitWidth: size
  implicitHeight: size

  readonly property bool own: kind === "glyph" || kind === "mark"

  TileIcon {
    anchors.centerIn: parent
    visible: root.akane && root.own
    icon: !root.own ? "" : !root.icon ? "apps" : (root.kind === "mark" ? "mark:" : "") + root.icon.name
    tint: root.icon ? root.icon.tint || "neutral" : "neutral"
    size: root.size
    radius: root.radius
    glyph: root.glyph
  }

  Icon {
    anchors.centerIn: parent
    visible: !root.akane && root.kind === "glyph"
    name: root.kind === "glyph" && root.icon ? root.icon.name : "apps"
    size: root.glyph
    color: Theme.color.fgSubtle
  }

  Label {
    anchors.centerIn: parent
    visible: !root.akane && root.kind === "mark"
    text: root.kind === "mark" ? root.icon.name : ""
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: root.glyph
    color: Theme.color.fgSubtle
  }

  AppIcon {
    anchors.centerIn: parent
    visible: !root.own
    size: root.akane ? root.size : Theme.launcher.appIconSize
    glyph: root.glyph
    backing: false
    fallbackIcon: "apps"
    source: root.kind === "theme" ? AppIcons.url(root.icon.name)
          : root.kind === "path" ? "file://" + root.icon.name : ""
  }
}
