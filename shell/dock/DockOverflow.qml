pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import qs
import qs.components

// The "⋯" item's popup (task 37a): the items that don't fit the dock (DockState.hidden), in
// a grid with the folder popover's look and cells (dock.folderColumns × folderGridSize,
// scrolling past folderMaxHeight): the icon (with its badge) over the name (a minimized
// window: its title). Left click or Enter: as the dock's left click (focus / cycle /
// launch; a minimized window: restore). Right click (or the Menu key): the item's own menu,
// over "⋯". Keys: arrows, Home/End, Esc. A click outside closes. Open while
// DockState.folderId is "overflow" (`nagi dock overflow`).
PopupWindow {
  id: pop

  property Item target: null   // the "⋯" DockItem
  property var dockWindow: null

  readonly property var entries: DockState.hidden
  property int selected: -1

  visible: target !== null && DockState.folderId === "overflow" && entries.length > 0
  color: "transparent"
  implicitWidth: Theme.dock.folderColumns * Theme.dock.folderGridSize + 2 * Theme.dock.folderPadding
  implicitHeight: grid.height + 2 * Theme.dock.folderPadding

  anchor {
    id: a
    item: pop.target
    edges: Edges.Top
    gravity: Edges.Top
    adjustment: PopupAdjustment.Slide
    rect.x: 0
    rect.y: -(Math.max(Theme.dock.paddingTop, pop.rise) + Theme.dock.tooltipGap)
    rect.width: pop.target ? pop.target.width : 1
    rect.height: 1
  }

  property int layoutRev: 0
  readonly property int rise: pop.target && pop.target.rise > 0 ? Math.ceil(pop.target.rise) : 0
  property string _anchorKey: ""
  onLayoutRevChanged: pop._reanchor()
  onTargetChanged: pop._anchorKey = ""
  function _reanchor() {
    if (!pop.visible || !pop.target) return
    const p = pop.target.mapToItem(null, 0, 0)
    const k = Math.round(p.x) + ":" + Math.round(p.y) + ":" + Math.round(pop.target.width) + ":" + pop.rise
    if (k === pop._anchorKey) return
    pop._anchorKey = k
    a.updateAnchor()
  }
  onImplicitHeightChanged: if (visible) a.updateAnchor()
  onEntriesChanged: if (selected >= entries.length) selected = entries.length - 1

  function close(why) {
    if (DockState.folderId !== "overflow") return
    console.info("dock: overflow closed (" + why + ")")
    DockState.folderId = ""
  }

  function choose(i) {
    const e = pop.entries[i]
    if (!e) return
    pop.close("chose " + e.id)
    const err = e.minimized ? DockState.restoreWindow(e.address) : DockState.activate(e.id)
    if (err) console.warn("dock: " + err)
  }

  function menu(i) {
    const e = pop.entries[i]
    if (!e) return
    pop.close("menu of " + e.id)
    DockState.menuId = e.id
  }

  function key(event) {
    if (!pop.visible) return
    const k = event.key
    const n = pop.entries.length
    const move = d => pop.selected = pop.selected < 0 ? 0 : Math.max(0, Math.min(n - 1, pop.selected + d))
    if (k === Qt.Key_Escape) pop.close("Esc")
    else if (k === Qt.Key_Right) move(1)
    else if (k === Qt.Key_Left) move(-1)
    else if (k === Qt.Key_Down) move(Theme.dock.folderColumns)
    else if (k === Qt.Key_Up) move(-Theme.dock.folderColumns)
    else if (k === Qt.Key_Home) pop.selected = 0
    else if (k === Qt.Key_End) pop.selected = n - 1
    else if (k === Qt.Key_Menu && pop.selected >= 0) pop.menu(pop.selected)
    else if ((k === Qt.Key_Return || k === Qt.Key_Enter || k === Qt.Key_Space) && pop.selected >= 0) pop.choose(pop.selected)
    else return
    event.accepted = true
    if (pop.selected >= 0) grid.positionViewAtIndex(pop.selected, GridView.Contain)
  }

  property bool grabbing: false
  onVisibleChanged: {
    selected = -1
    grabbing = false
    if (visible) grabDelay.restart()
  }
  Timer {
    id: grabDelay
    interval: 50
    onTriggered: pop.grabbing = pop.visible
  }

  HyprlandFocusGrab {
    active: pop.grabbing
    windows: pop.dockWindow ? [pop, pop.dockWindow] : [pop]
    onCleared: pop.close("click outside")
  }

  Rectangle {
    anchors.fill: parent
    radius: Theme.dock.popupRadius
    color: Theme.color.bgAlt
    border.width: Settings.surfaceBorders ? Theme.dock.border : 0
    border.color: Theme.layout.dock === "akane" ? Theme.color.line : Theme.color.surfaceAlt
  }

  GridView {
    id: grid
    x: Theme.dock.folderPadding
    y: Theme.dock.folderPadding
    width: Theme.dock.folderColumns * Theme.dock.folderGridSize
    height: Math.max(1, Math.min(Math.ceil(pop.entries.length / Theme.dock.folderColumns) * Theme.dock.folderGridSize, Theme.dock.folderMaxHeight))
    cellWidth: Theme.dock.folderGridSize
    cellHeight: Theme.dock.folderGridSize
    clip: true
    boundsBehavior: Flickable.StopAtBounds
    model: pop.visible ? pop.entries : []

    delegate: Item {
      id: cell
      required property var modelData
      required property int index
      readonly property bool isSelected: pop.selected === index
      width: Theme.dock.folderGridSize
      height: Theme.dock.folderGridSize

      Rectangle {
        anchors.fill: parent
        visible: cell.isSelected
        radius: Theme.dock.thumbRadius
        color: Theme.color.surfaceAlt
      }

      AppIcon {
        id: icon
        anchors.horizontalCenter: parent.horizontalCenter
        y: Theme.space.sm
        width: Theme.dock.folderGridIconSize
        height: Theme.dock.folderGridIconSize
        size: Theme.dock.folderGridIconSize
        source: cell.modelData.icon
        backing: false
        fallbackIcon: ""
      }

      DockBadge {
        x: icon.x + icon.width - width + Theme.dock.badgeOffset
        y: icon.y - Theme.dock.badgeOffset
        width: implicitWidth
        height: implicitHeight
        count: cell.modelData.badge
        dpr: pop.devicePixelRatio > 0 ? pop.devicePixelRatio : 1
      }

      Label {
        x: Theme.space.xs
        width: parent.width - 2 * Theme.space.xs
        anchors.bottom: parent.bottom
        anchors.bottomMargin: Theme.space.xs
        horizontalAlignment: Text.AlignHCenter
        text: cell.modelData.minimized ? cell.modelData.title || cell.modelData.name : cell.modelData.name
        elide: Text.ElideRight
        font.pixelSize: Theme.size.textSmall
        color: cell.isSelected ? Theme.color.fg : Theme.color.fgMuted
      }

      MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onContainsMouseChanged: if (containsMouse) pop.selected = cell.index
        onClicked: mouse => mouse.button === Qt.RightButton ? pop.menu(cell.index) : pop.choose(cell.index)
      }
    }
  }
}
