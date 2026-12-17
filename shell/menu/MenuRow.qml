pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import qs
import qs.components

// One item of the menu's list: icon, title, dim subtitle; at the right a command or an
// extension's detail (mono), how many a category holds and ›, "Application" or a note. The
// selected one has only a surfaceAlt background. The pointer moving over it selects it,
// a click runs its first action.
Item {
  id: root

  property var entry: null        // a view.js item row
  property bool selected: false
  signal hovered()
  signal clicked()

  readonly property var node: entry ? entry.item : null
  readonly property bool isApp: node !== null && node.kind === "app"
  readonly property bool isCategory: node !== null && node.kind === "category"
  readonly property string note: node ? node.right : ""
  readonly property real inner: Theme.menu.listPadding + Theme.menu.rowPaddingX

  height: Theme.menu.rowHeight

  Rectangle {
    x: Theme.menu.listPadding
    width: root.width - 2 * Theme.menu.listPadding
    height: root.height
    radius: Theme.radius.chip
    color: root.selected ? Theme.color.surfaceAlt : "transparent"
  }

  Item {
    id: iconBox
    x: root.inner
    anchors.verticalCenter: parent.verticalCenter
    width: Theme.menu.iconSize
    height: Theme.menu.iconSize

    Loader {
      anchors.centerIn: parent
      sourceComponent: root.isApp ? appIcon : glyph
    }

    Component {
      id: glyph
      Icon {
        name: root.node && root.node.icon ? root.node.icon : "apps"
        size: Theme.menu.iconSize
        color: Theme.color.fgSubtle
      }
    }

    Component {
      id: appIcon
      AppIcon {
        size: Theme.menu.appIconSize
        glyph: Theme.menu.iconSize
        backing: false
        fallbackIcon: "apps"
        source: !root.node || !root.node.appIcon ? ""
              : root.node.appIcon.charAt(0) === "/" ? "file://" + root.node.appIcon
              : Quickshell.iconPath(root.node.appIcon, true)
      }
    }
  }

  // title and subtitle share what the right side leaves
  Item {
    id: texts
    anchors.left: iconBox.right
    anchors.leftMargin: Theme.menu.iconGap
    anchors.right: trailing.left
    anchors.rightMargin: Theme.menu.trailingGap
    anchors.top: parent.top
    anchors.bottom: parent.bottom
    clip: true

    MenuMarked {
      id: title
      anchors.verticalCenter: parent.verticalCenter
      width: Math.min(implicitWidth, texts.width)
      text: root.node ? root.node.title : ""
      ranges: root.entry ? root.entry.ranges : []
      pixelSize: Theme.menu.titleSize
    }

    MenuMarked {
      anchors.verticalCenter: parent.verticalCenter
      x: title.width + Theme.menu.subtitleGap
      width: Math.max(0, Math.min(implicitWidth, texts.width - x))
      visible: text !== "" && width > 0
      text: root.entry ? root.entry.subtitle : ""
      ranges: root.entry ? root.entry.subtitleRanges : []
      color: Theme.color.off
    }
  }

  Row {
    id: trailing
    anchors.right: parent.right
    anchors.rightMargin: root.inner
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.menu.trailingGap

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: root.node !== null && root.node.rightMono && root.note !== ""
      width: Math.min(implicitWidth, root.width / 2)
      elide: Text.ElideMiddle
      text: root.note
      textFormat: Text.PlainText
      font.family: Theme.font.monoSmall
      font.pixelSize: Theme.size.monoSmall
      color: root.selected ? Theme.color.off : Theme.color.offMuted
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: root.node !== null && !root.node.rightMono && root.note !== ""
      width: Math.min(implicitWidth, root.width / 2)
      elide: Text.ElideRight
      text: root.note
      textFormat: Text.PlainText
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.off
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: root.isCategory && root.node.count >= 0
      text: visible ? String(root.node.count) : ""
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.off
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: root.isCategory
      text: "›"
      font.pixelSize: Theme.menu.titleSize
      color: Theme.color.off
    }
  }

  MouseArea {
    anchors.fill: parent
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    // moving, not entering: a list scrolling or appearing under a resting pointer leaves
    // the selection alone (Menu.pointerMoved)
    onPositionChanged: mouse => {
      if (Menu.pointerMoved(mapToItem(null, mouse.x, mouse.y))) root.hovered()
    }
    onClicked: root.clicked()
  }
}
