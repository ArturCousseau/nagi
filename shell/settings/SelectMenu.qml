import QtQuick
import qs
import qs.components

// SelectBox's menu, made in the window's overlay (fills it: a click outside the list closes
// it). The list sits under the box (above it when there's no room), as wide, color.surface
// with a color.border outline; rows settings.menuRowHeight, size.textSmall fgMuted; the
// highlighted one (hover, ↑↓) color.surfaceAlt and fg; the chosen one has the stamp square.
// At most settings.menuMaxRows rows show; more scroll.
FocusScope {
  id: root

  property Item box: null
  property real listX: 0
  property real listY: 0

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

  MouseArea {
    anchors.fill: parent
    onPressed: root.box.closeMenu()
  }

  Rectangle {
    id: list
    readonly property int rows: Math.min(root.options.length, Theme.settings.menuMaxRows)
    x: root.listX
    width: root.box ? root.box.width : 0
    height: rows * Theme.settings.menuRowHeight + 2 * Theme.button.border
    y: root.listY + Theme.space.xs + height <= root.height ? root.listY + Theme.space.xs
       : root.listY - (root.box ? root.box.height : 0) - Theme.space.xs - height
    color: Theme.color.surface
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
          visible: item.lit
          color: Theme.color.surfaceAlt
        }

        Label {
          anchors.left: parent.left
          anchors.leftMargin: Theme.settings.controlPaddingX
          anchors.right: mark.left
          anchors.rightMargin: Theme.space.sm
          anchors.verticalCenter: parent.verticalCenter
          text: item.modelData.label
          elide: Text.ElideRight
          font.pixelSize: Theme.size.textSmall
          color: item.lit ? Theme.color.fg : Theme.color.fgMuted
        }

        Rectangle {
          id: mark
          anchors.right: parent.right
          anchors.rightMargin: Theme.settings.controlPaddingX
          anchors.verticalCenter: parent.verticalCenter
          width: Theme.settings.markSize
          height: Theme.settings.markSize
          visible: item.chosen
          color: Theme.color.active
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
