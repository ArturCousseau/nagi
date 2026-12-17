import QtQuick
import qs
import "js/drag.js" as Drag
import "js/magnify.js" as Magnify

// Dragging a dock item (task 37a): DockItem calls start / update / drop / cancel with
// points in the dock window; what a place means is js/drag.js, read in the row as it was
// when the drag began. The state the views draw is DockState.drag; the dragged icon is
// DockDragGhost; the drop runs `nagi dock pin|unpin|move|move-folder` (DockState.drop).
// The row keeps its gap until dock.json comes back changed (or 2 s). Not drawn.
Item {
  id: root
  visible: false

  property var win: null
  property var row: null

  property var _opts: null
  property var _plan: null
  property real _x0: 0
  property real _y0: 0
  property real _space: 0
  property bool _settling: false

  function _geometry(id) {
    const slots = root.row.slots
    const centers = Magnify.restCenters(slots)
    const at = {}
    slots.forEach((s, i) => { if (s.kind === "item") at[s.id] = { id: s.id, center: centers[i], width: s.width } })
    const pick = (list, section) => list.filter(e => !e.leaving && at[e.id])
      .map(e => Object.assign({ section: section, trash: e.trash === true }, at[e.id]))
    const apps = pick(root.row.pinnedShown, "pinned").concat(pick(root.row.openShown, "open"))
    const folders = pick(root.row.folderShown, "folder")
    const mine = apps.concat(folders).find(i => i.id === id)
    if (!mine) return null
    return { section: mine.section, id: id, apps: apps, folders: folders, width: mine.width,
             rowWidth: root.row.restWidth - 2 * Theme.dock.paddingX, paddingX: Theme.dock.paddingX,
             gap: Theme.dock.gap, out: Theme.dock.dragOut }
  }

  // an item's centre in the dock window (tests: dockDebugDrag), or null
  function centerOf(id) {
    root.win.restMagnify()
    const c = root.row.restCenterOf(id)
    if (isNaN(c)) return null
    return Qt.point(Math.round((root.win.width - root.win.cardWidth) / 2) + Theme.dock.paddingX + c,
                    root.win.headroom + Theme.dock.paddingTop + Theme.dock.iconSize / 2)
  }

  function start(id, x, y) {
    if (DockState.drag !== null) return false
    DockState.menuId = ""
    DockState.folderId = ""
    DockState.tooltipId = ""
    // the wave goes before the row is measured
    root.win.restMagnify()
    const g = root._geometry(id)
    if (!g) return false
    root._opts = g
    root._settling = false
    root._x0 = Math.round((root.win.width - root.win.cardWidth) / 2) + Theme.dock.paddingX
    root._y0 = root.win.headroom
    root._space = g.width + Theme.dock.gap
    console.info("dock: drag " + id)
    root.update(x, y)
    Qt.callLater(() => DockState.dragAnimate = DockState.drag !== null)
    return true
  }

  function update(x, y) {
    if (root._opts === null || root._settling) return
    const o = root._opts
    const p = Drag.plan(o, x - root._x0, y - root._y0)
    const gap = Drag.gap(o, p)
    root._plan = p
    DockState.dragPoint = Qt.point(x, y)
    DockState.drag = {
      id: o.id, section: o.section, action: p.action, over: p.over, space: root._space,
      before: gap.before, after: gap.after,
      // the dragged tile leaves the row only when its room shows somewhere else (or nowhere)
      collapsed: p.action === "unpin" || gap.before !== "" || gap.after !== "",
      dropped: false
    }
  }

  function drop() {
    if (root._opts === null || root._settling) return
    const n = Drag.neighbours(root._opts, root._plan)
    console.info("dock: drop " + root._opts.id + " → " + root._plan.action
                 + (root._plan.index >= 0 ? " " + root._plan.index : "") + (root._plan.over ? " (" + root._plan.over + ")" : ""))
    const changed = DockState.drop(root._opts.id, root._opts.section, root._plan.action, n.before, n.after)
    if (!changed) {
      root.finish()
      return
    }
    root._settling = true
    DockState.drag = Object.assign({}, DockState.drag, { dropped: true })
    settle.restart()
  }

  function cancel() {
    if (root._opts === null || root._settling) return
    console.info("dock: drag cancelled")
    root.finish()
  }

  function finish() {
    settle.stop()
    root._opts = null
    root._settling = false
    DockState.dragAnimate = false
    DockState.drag = null
  }

  Timer {
    id: settle
    interval: 2000
    onTriggered: {
      console.warn("dock: dock.json didn't change after the drop")
      root.finish()
    }
  }

  // the drop reached dock.json: after the entries have followed it, and the dragged icon
  // has had its time to go
  Timer {
    id: applied
    interval: Theme.motion.enabled ? Theme.motion.dockDrag : 0
    onTriggered: root.finish()
  }
  Connections {
    target: DockConfig
    function onPinnedChanged() { if (root._settling) applied.restart() }
    function onFoldersChanged() { if (root._settling) applied.restart() }
  }
}
