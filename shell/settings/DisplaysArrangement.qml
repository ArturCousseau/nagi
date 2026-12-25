import QtQuick
import qs
import qs.components
import "../js/monitors.js" as M

// The Displays page's arrangement (canvas: "Configurações — telas"): the monitors that are
// on as rectangles in proportion, fitted in a color.bg box displays.arrangeHeight tall
// (displays.arrangePadding around the group). Each: its number (font.display,
// displays.numberSize, fg) over its label (textSmall, fgMuted); border color.border
// (displays.border), the selected one color.surfaceAlt with a color.active border
// (displays.selectedBorder). A click selects; a drag moves it, and the place it would
// snap to (M.snapPosition, displays.snap px on screen) shows as a dashed outline (fgSubtle);
// on release it goes there, or back when there is none. Monitors that are off are listed
// in the box's bottom-left corner ("2 HEADLESS-2 · off", off), a click selects them.
// moved(index, x, y): the new logical position.
Item {
  id: root

  property var draft: []
  property int selected: 0
  property bool editable: true
  signal picked(int index)
  signal moved(int index, int x, int y)

  implicitHeight: Theme.displays.arrangeHeight

  readonly property var view: M.fitView(root.draft, root.width, root.height, Theme.displays.arrangePadding)
  property int dragging: -1
  property var ghost: null                 // { x, y } logical, while dragging

  Rectangle {
    anchors.fill: parent
    color: Theme.color.bg
  }

  Repeater {
    model: root.draft

    Rectangle {
      id: box
      required property var modelData
      required property int index
      readonly property var r: M.rectOf(modelData)
      readonly property bool chosen: root.selected === index
      readonly property bool held: root.dragging === index

      visible: modelData.enabled !== false && root.view.scale > 0
      // a drag moves the box itself (the binding breaks); release binds it again
      x: Math.round(root.view.ox + r.x * root.view.scale)
      y: Math.round(root.view.oy + r.y * root.view.scale)
      width: Math.round(r.w * root.view.scale)
      height: Math.round(r.h * root.view.scale)
      z: held ? 2 : chosen ? 1 : 0
      color: chosen ? Theme.color.surfaceAlt : Theme.color.bg
      radius: Theme.radius.chip
      border.width: chosen ? Theme.displays.selectedBorder : Theme.displays.border
      border.color: chosen ? Theme.color.active : area.containsMouse ? Theme.color.fgSubtle : Theme.color.border

      activeFocusOnTab: visible
      Keys.onSpacePressed: root.picked(box.index)
      Keys.onReturnPressed: root.picked(box.index)
      Keys.onEnterPressed: root.picked(box.index)
      FocusRing { shown: box.activeFocus }

      Column {
        anchors.centerIn: parent
        width: parent.width - 2 * Theme.space.sm
        spacing: Theme.space.xs
        Label {
          width: parent.width
          horizontalAlignment: Text.AlignHCenter
          text: String(box.modelData.number)
          font.family: Theme.font.display
          font.pixelSize: Theme.displays.numberSize
          color: Theme.color.fg
        }
        Label {
          width: parent.width
          horizontalAlignment: Text.AlignHCenter
          elide: Text.ElideRight
          text: M.displayLabel(box.modelData)
          font.pixelSize: Theme.size.textSmall
          color: Theme.color.fgMuted
        }
      }

      MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: root.editable ? (pressed ? Qt.ClosedHandCursor : Qt.OpenHandCursor) : Qt.PointingHandCursor
        drag.target: root.editable ? box : null
        drag.threshold: Theme.space.xs
        onPressed: root.picked(box.index)
        onPositionChanged: {
          if (!area.drag.active) return
          root.dragging = box.index
          root.ghost = root._snap(box)
        }
        onReleased: {
          if (root.dragging !== box.index) return
          const g = root._snap(box)
          root.dragging = -1
          root.ghost = null
          // back to its binding either way: the draft says where it is
          box.x = Qt.binding(() => Math.round(root.view.ox + box.r.x * root.view.scale))
          box.y = Qt.binding(() => Math.round(root.view.oy + box.r.y * root.view.scale))
          if (g && (g.x !== box.modelData.x || g.y !== box.modelData.y)) root.moved(box.index, g.x, g.y)
        }
      }
    }
  }

  // where the dragged monitor would go
  DashedFrame {
    visible: root.ghost !== null && root.dragging >= 0
    readonly property var o: root.dragging >= 0 ? root.draft[root.dragging] : null
    readonly property var r: o ? M.rectOf(o) : null
    x: r && root.ghost ? Math.round(root.view.ox + root.ghost.x * root.view.scale) : 0
    y: r && root.ghost ? Math.round(root.view.oy + root.ghost.y * root.view.scale) : 0
    width: r ? Math.round(r.w * root.view.scale) : 0
    height: r ? Math.round(r.h * root.view.scale) : 0
    z: 3
    color: Theme.color.fgSubtle
    lineWidth: Theme.displays.border
  }

  // the dragged box's top-left, in logical px, snapped
  function _snap(box) {
    const s = root.view.scale
    if (s <= 0) return null
    return M.snapPosition(root.draft, box.index, (box.x - root.view.ox) / s, (box.y - root.view.oy) / s, Theme.displays.snap / s)
  }

  // monitors that are off
  Row {
    anchors.left: parent.left
    anchors.bottom: parent.bottom
    anchors.margins: Theme.space.md
    spacing: Theme.space.lg
    Repeater {
      model: root.draft.filter(o => o.enabled === false)
      Item {
        id: off
        required property var modelData
        implicitWidth: offLabel.implicitWidth
        implicitHeight: offLabel.implicitHeight
        activeFocusOnTab: true
        Keys.onSpacePressed: root.picked(off.modelData.number - 1)
        Keys.onReturnPressed: root.picked(off.modelData.number - 1)
        Keys.onEnterPressed: root.picked(off.modelData.number - 1)
        FocusRing { shown: off.activeFocus }
        Label {
          id: offLabel
          text: off.modelData.number + "  " + M.displayLabel(off.modelData) + " · off"
          font.pixelSize: Theme.size.textSmall
          color: root.draft[root.selected] && root.draft[root.selected].name === off.modelData.name ? Theme.color.fg
               : offArea.containsMouse ? Theme.color.fgMuted : Theme.color.off
        }
        MouseArea {
          id: offArea
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: root.picked(off.modelData.number - 1)
        }
      }
    }
  }
}
