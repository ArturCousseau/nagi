pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components
import "js/search.js" as Search

// One item of the launcher's list: icon, title, dim subtitle; at the right its accessories
// (text, key caps). The focus follows the theme's rule (layout.focus): square, the stamp
// after the title and the title in fgStrong (others in item); marker, a surfaceAlt band.
// The pointer moving over it selects it, a click runs its first action; an item with
// something to drag can be dragged out (LauncherDragSource).
Item {
  id: root

  property var entry: null        // a view.js item row
  property bool selected: false
  signal hovered()
  signal clicked()

  readonly property var node: entry ? entry.item : null
  readonly property bool square: Theme.layout.focus === "square"

  height: Launcher.px(Theme.launcher.rowHeight)

  Rectangle {
    anchors.fill: parent
    anchors.leftMargin: Theme.launcher.bandInset
    anchors.rightMargin: Theme.launcher.bandInset
    visible: root.selected && !root.square
    color: Theme.color.surfaceAlt
  }

  // the item's alias (45f), discreet, before its accessories
  readonly property string alias: node ? LauncherExtensions.alias(Search.aliasKey(node)) : ""

  LauncherIcon {
    id: icon
    x: Theme.launcher.paddingX
    anchors.verticalCenter: parent.verticalCenter
    // an item with a `glyph` (an emoji) shows it in place of the icon
    visible: !(root.node && root.node.glyph)
    icon: root.node ? root.node.icon : null
  }

  Label {
    anchors.centerIn: icon
    visible: !icon.visible
    text: visible ? root.node.glyph : ""
    textFormat: Text.PlainText
    font.pixelSize: Theme.launcher.accessoryIcon
  }

  Row {
    id: trailing
    anchors.right: parent.right
    anchors.rightMargin: Theme.launcher.paddingX
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.launcher.accessoryGap

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: root.alias !== ""
      text: root.alias
      textFormat: Text.PlainText
      font.family: Theme.font.monoSmall
      font.pixelSize: Theme.launcher.accessorySize
      color: Theme.color.launcherNote
    }

    Repeater {
      model: root.node ? root.node.accessories : []

      Row {
        id: acc
        required property var modelData
        anchors.verticalCenter: parent ? parent.verticalCenter : undefined
        spacing: Theme.launcher.accessoryGap

        Label {
          anchors.verticalCenter: parent.verticalCenter
          visible: acc.modelData.text !== ""
          text: acc.modelData.text
          textFormat: Text.PlainText
          font.family: acc.modelData.mono ? Theme.font.monoSmall : Theme.font.text
          font.pixelSize: Theme.launcher.accessorySize
          color: Theme.color.launcherNote
        }

        // a glyph of Nagi's (the chevron of a row that opens a list)
        Icon {
          anchors.verticalCenter: parent.verticalCenter
          visible: acc.modelData.icon !== ""
          name: acc.modelData.icon !== "" ? acc.modelData.icon : "chevron-right"
          size: Theme.launcher.accessoryIcon
          color: Theme.color.launcherNote
        }

        KeyCaps {
          anchors.verticalCenter: parent.verticalCenter
          visible: acc.modelData.keys.length > 0
          keys: acc.modelData.keys
        }
      }
    }
  }

  Item {
    id: texts
    anchors.left: icon.right
    anchors.leftMargin: Theme.launcher.iconGap
    anchors.right: trailing.left
    anchors.rightMargin: Theme.launcher.accessoryGap
    anchors.top: parent.top
    anchors.bottom: parent.bottom
    clip: true

    LauncherMarked {
      id: title
      anchors.verticalCenter: parent.verticalCenter
      width: Math.min(implicitWidth, texts.width - (stamp.visible ? stamp.width + Theme.launcher.titleGap : 0))
      text: root.node ? root.node.title : ""
      ranges: root.entry ? root.entry.ranges : []
      color: root.selected ? Theme.color.fgStrong : Theme.color.item
    }

    StampMark {
      id: stamp
      anchors.verticalCenter: parent.verticalCenter
      x: title.width + Theme.launcher.titleGap
      visible: root.selected && root.square
    }

    LauncherMarked {
      anchors.verticalCenter: parent.verticalCenter
      x: (stamp.visible ? stamp.x + stamp.width : title.width) + Theme.launcher.titleGap
      width: Math.max(0, Math.min(implicitWidth, texts.width - x))
      visible: text !== "" && width > 0
      text: root.node ? root.node.subtitle : ""
      ranges: root.entry ? root.entry.subtitleRanges : []
      pixelSize: Theme.launcher.subtitleSize
      color: Theme.color.launcherNote
    }
  }

  MouseArea {
    anchors.fill: parent
    hoverEnabled: true
    acceptedButtons: Qt.LeftButton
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
