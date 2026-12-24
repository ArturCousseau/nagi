import QtQuick
import Quickshell
import qs

// A list whose items are put in order by dragging them (the Bar page's applets, the dock's
// pinned apps). `entries`: [{ id, lo, hi, … }], `lo`–`hi` the indexes an item can take (the same:
// it can't be dragged). `row`: what draws one, with `property var entry` and `property int at`
// (its index); a button in it takes its own clicks. `moved(id, to)`: dropped at another index;
// the owner puts `entries` in the new order at once. The others make room while an item is
// dragged (motion.dockDrag); the drag ends if the list changes under it.
Column {
  id: root

  property var entries: []
  property Component row: null
  signal moved(string id, int to)
  signal reveal(Item item)

  property string dragged: ""
  property int from: -1
  property int to: -1
  property real offset: 0

  spacing: Theme.settings.rowSpacing
  z: dragged !== "" ? 1 : 0

  function itemAt(i) {
    const slot = list.itemAt(i)
    return slot ? slot.content : null
  }

  function cancel() {
    root.dragged = ""
    root.offset = 0
    root.from = root.to = -1
  }

  // the pointer moved `by` px since the press: where the item is, and the place it would take
  // (it passes a neighbour when its edge reaches the neighbour's middle)
  function drag(by) {
    const own = list.itemAt(root.from)
    const e = root.entries[root.from]
    const first = list.itemAt(e.lo), last = list.itemAt(e.hi)
    root.offset = Math.max(first.y - own.y, Math.min(last.y + last.height - own.y - own.height, by))
    let to = root.from
    for (let i = root.from + 1; i <= e.hi; i++)
      if (list.itemAt(i).y + list.itemAt(i).height / 2 < own.y + root.offset + own.height) to = i
    for (let i = root.from - 1; i >= e.lo; i--)
      if (list.itemAt(i).y + list.itemAt(i).height / 2 > own.y + root.offset) to = i
    root.to = to
  }

  function drop() {
    const id = root.dragged, to = root.to, stayed = root.to === root.from
    root.cancel()
    if (id !== "" && !stayed) root.moved(id, to)
  }

  onEntriesChanged: if (dragged !== "" && (!entries[from] || entries[from].id !== dragged)) cancel()

  Repeater {
    id: list
    model: ScriptModel { values: root.entries.map(e => e.id) }

    Item {
      id: slot
      required property string modelData
      required property int index
      readonly property var found: root.entries.find(e => e.id === slot.modelData)
      property var entry: null    // the last one found: it stays while the item leaves
      onFoundChanged: if (found) entry = found
      readonly property Item content: body.item
      readonly property bool held: root.dragged === modelData
      readonly property bool movable: !!entry && entry.hi > entry.lo

      width: root.width
      height: body.item ? body.item.implicitHeight : 0
      z: held ? 1 : 0

      Item {
        id: carrier
        width: parent.width
        height: parent.height
        y: slot.held ? root.offset
         : root.dragged === "" ? 0
         : slot.index > root.from && slot.index <= root.to ? -(root.spacing + list.itemAt(root.from).height)
         : slot.index < root.from && slot.index >= root.to ? root.spacing + list.itemAt(root.from).height : 0
        Behavior on y {
          enabled: root.dragged !== "" && !slot.held && Theme.motion.enabled
          NumberAnimation { duration: Theme.motion.dockDrag; easing.type: Easing.OutCubic }
        }

        Rectangle {
          anchors.fill: parent
          anchors.leftMargin: -Theme.space.md
          anchors.rightMargin: -Theme.space.md
          visible: slot.held
          radius: Theme.radius.chip
          color: Theme.color.surfaceAlt
        }

        // under the item's own controls
        MouseArea {
          property real pressedAt: 0
          anchors.fill: parent
          enabled: slot.movable
          preventStealing: true     // the page would scroll with it
          cursorShape: slot.held ? Qt.ClosedHandCursor : Qt.OpenHandCursor
          onPressed: mouse => pressedAt = mapToItem(root, mouse.x, mouse.y).y
          onPositionChanged: mouse => {
            const by = mapToItem(root, mouse.x, mouse.y).y - pressedAt
            if (root.dragged === "") {
              if (Math.abs(by) < Qt.styleHints.startDragDistance) return
              root.from = root.to = slot.index
              root.dragged = slot.modelData
            }
            if (!slot.held) return
            root.drag(by)
            root.reveal(carrier)
          }
          onReleased: if (slot.held) root.drop()
          onCanceled: if (slot.held) root.cancel()
        }

        Loader {
          id: body
          width: parent.width
          sourceComponent: slot.entry ? root.row : null
          onLoaded: {
            item.entry = Qt.binding(() => slot.entry)
            item.at = Qt.binding(() => slot.index)
          }
        }
      }
    }
  }
}
