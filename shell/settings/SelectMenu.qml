import QtQuick
import qs
import qs.components
import qs.services

// SelectBox's menu, made in the window's overlay (fills it: a click outside the list closes
// it). The list sits under the box (above it when there's no room), ending where it ends,
// SelectBox.menuWidth wide, color.raised with a color.border outline; rows
// settings.menuRowHeight, fgMuted; the highlighted one (hover, ↑↓) fgStrong, on
// color.surfaceAlt (layout.settings akane: no band). The chosen one has the stamp square: at
// the right, akane after its name.
// An option with an `icon` (an app) shows it before its name.
// At most settings.menuMaxRows rows show; more scroll.
FocusScope {
  id: root

  property Item box: null
  property real listX: 0
  property real listY: 0

  readonly property bool akane: Theme.layout.settings === "akane"
  readonly property var options: box && box.row ? box.row.options : []
  property int highlighted: Math.max(0, options.findIndex(o => box && String(o.value) === String(box.value)))

  anchors.fill: parent

  function pick(i) {
    const o = root.options[i]
    const b = root.box
    if (!o || !b) return
    b.choose(String(o.value))
    b.closeMenu()
  }

  Keys.onUpPressed: root.highlighted = Math.max(0, root.highlighted - 1)
  Keys.onDownPressed: root.highlighted = Math.min(root.options.length - 1, root.highlighted + 1)
  Keys.onReturnPressed: root.pick(root.highlighted)
  Keys.onEnterPressed: root.pick(root.highlighted)
  Keys.onSpacePressed: root.pick(root.highlighted)
  Keys.onEscapePressed: root.box.closeMenu()
  Keys.onTabPressed: root.box.closeMenu()
  Keys.onBacktabPressed: root.box.closeMenu()

  MouseArea {
    anchors.fill: parent
    onPressed: root.box.closeMenu()
  }

  Rectangle {
    id: list
    readonly property int rows: Math.min(root.options.length, Theme.settings.menuMaxRows)
    x: root.listX
    width: root.box ? root.box.menuWidth : 0
    height: rows * Theme.settings.menuRowHeight + 2 * Theme.button.border
    y: root.listY + Theme.space.xs + height <= root.height ? root.listY + Theme.space.xs
       : root.listY - (root.box ? root.box.height : 0) - Theme.space.xs - height
    color: Theme.color.raised
    radius: Theme.radius.chip
    border.width: Theme.button.border
    border.color: Theme.color.border

    ListView {
      id: view
      anchors.fill: parent
      anchors.margins: Theme.button.border
      clip: true
      model: root.options
      currentIndex: root.highlighted
      boundsBehavior: Flickable.StopAtBounds
      delegate: Item {
        id: item
        required property var modelData
        required property int index
        readonly property bool lit: index === root.highlighted
        readonly property bool chosen: root.box && String(modelData.value) === String(root.box.value)
        width: view.width
        height: Theme.settings.menuRowHeight

        Rectangle {
          anchors.fill: parent
          visible: item.lit && !root.akane
          color: Theme.color.surfaceAlt
        }

        AppIcon {
          id: picture
          visible: item.modelData.icon !== undefined
          x: Theme.settings.controlPaddingX
          anchors.verticalCenter: parent.verticalCenter
          size: Theme.settings.appIcon
          source: visible ? AppIcons.url(item.modelData.icon) : ""
          backing: false
          fallbackIcon: ""
        }

        Label {
          id: name
          x: Theme.settings.controlPaddingX + (picture.visible ? picture.width + Theme.space.sm : 0)
          width: Math.min(implicitWidth, item.width - x - Theme.settings.controlPaddingX - Theme.settings.markGap - mark.width)
          anchors.verticalCenter: parent.verticalCenter
          text: item.modelData.label
          elide: Text.ElideRight
          font.pixelSize: Theme.settings.controlSize
          color: item.lit || (root.akane && item.chosen) ? Theme.color.fgStrong : Theme.color.fgMuted
        }

        StampMark {
          id: mark
          x: root.akane ? name.x + name.width + Theme.settings.markGap : item.width - Theme.settings.controlPaddingX - width
          anchors.verticalCenter: parent.verticalCenter
          visible: item.chosen
        }

        MouseArea {
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onEntered: root.highlighted = item.index
          onClicked: root.pick(item.index)
        }
      }
    }
  }
}
