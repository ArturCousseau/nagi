pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import qs
import qs.components
import "js/titles.js" as Titles

// A dock app's right-click menu: color.bgAlt, dock.popupRadius corners, the card's border,
// dock.menuWidth wide, dock.menuPaddingY above and below, rows dock.menuItemHeight tall
// with dock.menuPaddingX at the sides. Two groups, dock.menuGroupGap apart (space only):
//   New window · Pin to dock / Unpin from dock
//   Windows N (a title: "Windows" in off, N in font.display fgSubtle) · one row per
//   window, its title (elided), a click focuses it · Close all
//   A minimized window's row says "minimized" (size.textSmall, off) at its right, before
//   the selection mark; a click restores it (services/Windows.qml)
// The second group shows only when the app has a window.
// A minimized window's tile: Restore · Close (a close request: the app may ask), one group.
// A folder: Open in Files · Unpin from dock, one group.
// The trash: Open Trash (all of them) · Unpin from dock · Empty All (with items; the
// confirmation dialog). With a disk's trash besides the home one, a second group: one row
// per trash, its name, its count (font.display fgSubtle) and "Empty" at the right (its own
// dialog; an empty one can't be chosen), then Empty All.
// Windows with the same title say their workspace too, and an index when that ties
// (js/titles.js): "title · 二 · 2"; the suffix is never elided.
// Rows in fgMuted; the selected one (hover, or the arrow keys) in fg with the stamp square
// (dock.menuMarkSize, color.active) at its right. Keys: ↑/↓ (Tab / Shift+Tab), Home/End,
// Enter or Space chooses, Esc closes. A click outside closes (Hyprland focus grab).
// Centred over the icon, its bottom dock.tooltipGap above the card. Dock.qml shows it for
// DockState.menuId.
PopupWindow {
  id: menu

  property Item target: null   // the DockItem
  property var entry: null     // its DockState view
  property var dockWindow: null

  readonly property var rows: {
    const e = menu.entry
    if (!e) return []
    if (e.minimized) return [
      { kind: "action", action: "restore", text: "Restore", group: 0 },
      { kind: "action", action: "close-window", text: "Close", group: 0 }
    ]
    if (e.folder) {
      const f = [
        { kind: "action", action: "files", text: e.trash ? "Open Trash" : "Open in Files", group: 0 },
        { kind: "action", action: "unpin-folder", text: "Unpin from dock", group: 0 }
      ]
      if (!e.trash) return f
      const disks = DockState.trashLocations.some(l => l.id !== "home")
      if (disks) for (const l of DockState.trashLocations) f.push({ kind: "trash", disk: l.id, text: l.name, count: l.count, group: 1 })
      if (DockState.trashCount > 0) f.push({ kind: "action", action: "empty-trash", text: "Empty All", group: disks ? 1 : 0 })
      return f
    }
    const r = [
      { kind: "action", action: "new", text: "New window", group: 0 },
      { kind: "action", action: "pin", text: e.pinned ? "Unpin from dock" : "Pin to dock", group: 0 }
    ]
    if (e.windows.length > 0) {
      r.push({ kind: "title", text: "Windows", count: e.windows.length, group: 1 })
      const suffixes = Titles.suffixes(e.windows.map(w => ({ title: w.title || e.name, workspace: w.workspace })))
      e.windows.forEach((w, i) => r.push({ kind: "window", address: w.address, text: w.title || e.name, suffix: suffixes[i], minimized: w.minimized === true, group: 1 }))
      r.push({ kind: "action", action: "close", text: "Close all", group: 1 })
    }
    return r
  }
  // indexes of the rows that can be chosen (not the title)
  readonly property var choosable: rows.map((r, i) => r.kind === "title" || (r.kind === "trash" && r.count === 0) ? -1 : i).filter(i => i >= 0)
  property int selected: -1

  visible: target !== null && entry !== null
  color: "transparent"
  implicitWidth: Theme.dock.menuWidth
  implicitHeight: column.implicitHeight + 2 * Theme.dock.menuPaddingY

  onVisibleChanged: {
    selected = -1
    grabbing = false
    if (visible) grabDelay.restart()
  }
  onEntryChanged: if (selected >= rows.length) selected = -1

  anchor {
    id: a
    item: menu.target
    edges: Edges.Top
    gravity: Edges.Top
    adjustment: PopupAdjustment.Slide
    rect.x: 0
    // above the card, or above the item when it has grown past the card (magnification)
    rect.y: -(Math.max(Theme.dock.paddingTop, menu.rise) + Theme.dock.tooltipGap)
    rect.width: menu.target ? menu.target.width : 1
    rect.height: 1
  }

  // magnification moves and grows the item: follow it (DockRow.layoutRev), in whole px only
  property int layoutRev: 0
  readonly property int rise: menu.target && menu.target.rise > 0 ? Math.ceil(menu.target.rise) : 0
  property string _anchorKey: ""
  onLayoutRevChanged: menu._reanchor()
  onRiseChanged: menu._reanchor()
  onTargetChanged: menu._anchorKey = ""
  function _reanchor() {
    if (!menu.visible || !menu.target) return
    const p = menu.target.mapToItem(null, 0, 0)
    const k = Math.round(p.x) + ":" + Math.round(p.y) + ":" + Math.round(menu.target.width) + ":" + menu.rise
    if (k === menu._anchorKey) return
    menu._anchorKey = k
    a.updateAnchor()
  }

  onImplicitHeightChanged: if (visible) a.updateAnchor()

  function close(why) {
    if (DockState.menuId !== "") console.info("dock: menu closed (" + why + ")")
    DockState.menuId = ""
  }

  function choose(i) {
    const r = menu.rows[i]
    const id = menu.entry ? menu.entry.id : ""
    if (!r || !id) return
    let err = ""
    if (r.kind === "trash") {
      if (r.count === 0) return
      err = DockState.confirmEmptyTrash(r.disk)
    } else if (r.kind === "window") err = r.minimized ? DockState.restoreWindow(r.address) : DockState.focusWindow(r.address)
    else if (r.action === "restore") err = DockState.restoreWindow(menu.entry.address)
    else if (r.action === "close-window") err = DockState.closeWindow(menu.entry.address)
    else if (r.action === "new") err = DockState.newWindow(id)
    else if (r.action === "pin") err = DockState.togglePin(id)
    else if (r.action === "close") err = DockState.closeAll(id)
    else if (r.action === "files") err = DockState.openInFiles(id)
    else if (r.action === "unpin-folder") err = DockState.unpinFolder(id)
    else if (r.action === "empty-trash") err = DockState.confirmEmptyTrash("")
    if (err) console.warn("dock: " + err)
    menu.close("chose " + (r.action || "window"))
  }

  // a key from the popup or from the dock window (Hyprland gives the keyboard to the
  // dock's layer, not to its popup: Dock.qml forwards it here)
  function key(event) {
    if (!menu.visible) return
    const k = event.key
    if (k === Qt.Key_Escape) menu.close("Esc")
    else if (k === Qt.Key_Down || (k === Qt.Key_Tab && !(event.modifiers & Qt.ShiftModifier))) menu.step(1)
    else if (k === Qt.Key_Up || k === Qt.Key_Backtab || (k === Qt.Key_Tab && (event.modifiers & Qt.ShiftModifier))) menu.step(-1)
    else if (k === Qt.Key_Home) menu.selected = menu.choosable.length > 0 ? menu.choosable[0] : -1
    else if (k === Qt.Key_End) menu.selected = menu.choosable.length > 0 ? menu.choosable[menu.choosable.length - 1] : -1
    else if ((k === Qt.Key_Return || k === Qt.Key_Enter || k === Qt.Key_Space) && menu.selected >= 0) menu.choose(menu.selected)
    else return
    event.accepted = true
  }

  function step(d) {
    const c = menu.choosable
    if (c.length === 0) return
    const at = c.indexOf(menu.selected)
    menu.selected = at < 0 ? (d > 0 ? c[0] : c[c.length - 1]) : c[(at + d + c.length) % c.length]
  }

  // The grab starts a moment after the popup shows (as PanelHost: started together, the
  // popup's surface doesn't exist yet and every click inside counts as outside)
  property bool grabbing: false
  Timer {
    id: grabDelay
    interval: 50
    onTriggered: menu.grabbing = menu.visible
  }

  HyprlandFocusGrab {
    active: menu.grabbing
    windows: menu.dockWindow ? [menu, menu.dockWindow] : [menu]
    onCleared: menu.close("click outside")
  }

  // the dock's popups round like its card (dock.popupRadius) and share its border
  Rectangle {
    anchors.fill: parent
    radius: Theme.dock.popupRadius
    color: Theme.color.bgAlt
    border.width: Settings.surfaceBorders ? Theme.dock.border : 0
    border.color: Theme.layout.dock === "akane" ? Theme.color.line : Theme.color.surfaceAlt
  }

  Item {
    anchors.fill: parent
    focus: true

    Keys.onPressed: event => menu.key(event)

    Column {
      id: column
      x: 0
      y: Theme.dock.menuPaddingY
      width: parent.width

      Repeater {
        model: menu.rows

        Item {
          id: rowItem
          required property var modelData
          required property int index

          readonly property bool isTitle: modelData.kind === "title"
          readonly property bool isTrash: modelData.kind === "trash"
          readonly property bool isSelected: menu.selected === index && !isTitle
          // the group gap above the first row of the second group
          readonly property real gapAbove: index > 0 && menu.rows[index - 1].group !== modelData.group ? Theme.dock.menuGroupGap : 0

          width: column.width
          height: Theme.dock.menuItemHeight + gapAbove

          Item {
            x: Theme.dock.menuPaddingX
            y: rowItem.gapAbove
            width: parent.width - 2 * Theme.dock.menuPaddingX
            height: Theme.dock.menuItemHeight

            Row {
              id: textRow
              anchors.verticalCenter: parent.verticalCenter
              width: parent.width - (rowItem.isTitle ? 0 : Theme.dock.menuMarkSize + Theme.space.md)
              spacing: Theme.space.xs

              Label {
                // what the suffix, the count and the tag leave
                readonly property real room: textRow.width
                  - (suffix.visible ? suffix.implicitWidth + textRow.spacing : 0)
                  - (tag.visible ? tag.implicitWidth + Theme.space.md : 0)
                  - (count.visible ? count.implicitWidth + textRow.spacing : 0)
                width: rowItem.isTitle ? implicitWidth
                     : rowItem.modelData.suffix || rowItem.isTrash ? Math.min(implicitWidth, room) : room
                text: rowItem.modelData.text
                elide: Text.ElideRight
                color: rowItem.isTitle ? Theme.color.off : rowItem.isSelected ? Theme.color.fg : Theme.color.fgMuted
              }

              Label {
                id: suffix
                visible: !!rowItem.modelData.suffix
                text: rowItem.modelData.suffix ? rowItem.modelData.suffix.trim() : ""
                color: rowItem.isSelected ? Theme.color.fg : Theme.color.fgMuted
              }

              Label {
                id: count
                visible: rowItem.isTitle || rowItem.isTrash
                text: visible ? String(rowItem.modelData.count) : ""
                font.family: Theme.font.display
                font.weight: Theme.font.displayWeight
                color: Theme.color.fgSubtle
              }
            }

            Label {
              id: tag
              visible: rowItem.modelData.minimized === true || (rowItem.isTrash && rowItem.modelData.count > 0)
              anchors.right: textRow.right
              anchors.verticalCenter: parent.verticalCenter
              text: rowItem.isTrash ? "Empty" : "minimized"
              font.pixelSize: Theme.size.textSmall
              color: rowItem.isTrash && rowItem.isSelected ? Theme.color.fg : Theme.color.off
            }

            Rectangle {
              visible: rowItem.isSelected
              anchors.right: parent.right
              anchors.verticalCenter: parent.verticalCenter
              width: Theme.dock.menuMarkSize
              height: Theme.dock.menuMarkSize
              color: Theme.color.active
            }
          }

          MouseArea {
            anchors.fill: parent
            anchors.topMargin: rowItem.gapAbove
            enabled: !rowItem.isTitle && !(rowItem.isTrash && rowItem.modelData.count === 0)
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onContainsMouseChanged: if (containsMouse) menu.selected = rowItem.index
            onClicked: menu.choose(rowItem.index)
          }
        }
      }
    }
  }
}
