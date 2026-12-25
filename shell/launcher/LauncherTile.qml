pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components

// One item of a grid command: its picture (or icon) over its title. The selected one is
// framed in color.active, with the stamp after its title (layout.focus square).
Item {
  id: root

  property var entry: null
  property bool selected: false
  signal hovered()
  signal clicked()

  readonly property var node: entry ? entry.item : null
  // `thumbnails`: the small one, once there is one (the empty frame until then); "" with an item
  // that has a picture: it can't be drawn, the icon is
  readonly property bool small: Launcher.command !== null && Launcher.command.thumbnails
  readonly property string made: !node ? "" : node.thumb || LauncherThumbs.ready[node.image] || ""
  readonly property bool broken: small && node !== null && node.image !== "" && node.thumb === "" && LauncherThumbs.ready[node.image] === ""
  readonly property string picture: !node ? "" : small ? made : node.image

  Rectangle {
    id: frame
    width: parent.width
    height: Launcher.tileHeight
    color: Theme.color.bg
    border.width: Launcher.line
    border.color: root.selected ? Theme.color.active : Theme.color.barLine

    Image {
      id: shown
      // whole, but a picture of the tile's own shape (give or take a pixel) covers it: no sliver beside it
      readonly property bool same: implicitHeight > 0 && height > 0 && Math.abs(implicitWidth / implicitHeight / (width / height) - 1) < 0.02
      anchors.fill: parent
      anchors.margins: Launcher.line
      visible: root.picture !== ""
      source: root.picture !== "" ? "file://" + root.picture : ""
      fillMode: Launcher.command && Launcher.command.fit === "contain" && !same ? Image.PreserveAspectFit : Image.PreserveAspectCrop
      asynchronous: true
      // real pixels: Qt doesn't scale sourceSize
      sourceSize.width: Launcher.tilePixels.width
      sourceSize.height: Launcher.tilePixels.height
      clip: same
    }

    // a text tile (Emoji): the glyph in the system's emoji font, which the text falls back to
    Label {
      anchors.centerIn: parent
      visible: root.node !== null && root.node.image === "" && !!root.node.glyph
      text: root.node && root.node.glyph ? root.node.glyph : ""
      textFormat: Text.PlainText
      font.pixelSize: Theme.launcher.emojiSize
    }

    LauncherIcon {
      anchors.centerIn: parent
      visible: root.node !== null && (root.node.image === "" || root.broken) && !root.node.glyph
      icon: root.node ? root.node.icon : null
    }
  }

  Row {
    anchors.top: frame.bottom
    height: Theme.launcher.gridLabelHeight
    spacing: Theme.launcher.titleGap

    LauncherMarked {
      anchors.verticalCenter: parent.verticalCenter
      width: Math.min(implicitWidth, root.width - (stamp.visible ? stamp.width + Theme.launcher.titleGap : 0))
      text: root.node ? root.node.title : ""
      ranges: root.entry ? root.entry.ranges : []
      pixelSize: Theme.launcher.sectionSize
      color: root.selected ? Theme.color.fgStrong : Theme.color.fgSubtle
    }

    StampMark {
      id: stamp
      anchors.verticalCenter: parent.verticalCenter
      visible: root.selected && Theme.layout.focus === "square"
    }
  }

  MouseArea {
    anchors.fill: parent
    hoverEnabled: true
    onPositionChanged: mouse => {
      if (Launcher.pointerMoved(mapToItem(null, mouse.x, mouse.y))) root.hovered()
    }
    onClicked: root.clicked()
  }

  LauncherDragSource {
    item: root.node
    ready: root.selected
  }
}
