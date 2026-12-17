import QtQuick
import qs
import qs.components
import "js/presence.js" as Presence

// One app tile: its own icon (AppIcon, dock.iconSize, nothing behind it), the mark under
// it (DockIndicator, dock.indicatorGap below), the notification badge on the icon's
// top-right corner (DockBadge, dock.badgeOffset out of it).
// Left click → DockState.activate (focus / cycle / launch), middle click →
// DockState.newWindow, right click → the menu (DockState.menuId). A folder (modelData.folder,
// the theme's folder / trash icon, no mark, no badge): left click opens or closes its popover
// (DockState.folderId), middle click does nothing. Hover sets
// DockState.hoveredId (Dock.qml shows the tooltip after motion.dockTooltipDelay).
// Magnification: `mag` (DockRow, js/magnify.js) widens the tile and draws the icon and its
// badge that much bigger, growing up from the icon row's bottom (centred); the mark stays on
// the card's baseline, centred under it. `rise` = how far the grown icon reaches above the
// tile's top (popups anchor above it); the click area grows with it.
// Coming in / going out (DockRow's PresenceList): `presence` 0 → 1 (or 1 → 0 for a ghost,
// `modelData.leaving`) over motion.dockItem, from where js/presence.js phase puts it (the
// delegate may be made again mid-way); width, size and opacity follow it. A ghost takes no
// input.
// Size: DockState.fit.size (smaller when the dock is full), on the icon row's baseline.
// "⋯" (modelData.overflow): three squares; left click opens or closes its popup.
// Drag (apps and folders): past the system's drag distance the press becomes a drag
// (DockState.dragger); the tile leaves the row (`collapsed`) and its neighbours open room
// (`lead` / `trail`, motion.dockDrag) where it would land.
Item {
  id: root

  required property var modelData   // a DockState entry
  required property int index
  property real dpr: 1
  property real mag: 1
  property real presence: 1

  readonly property int size: DockState.fit.size
  readonly property real rise: Math.max(0, size * mag - Theme.dock.iconSize)
  readonly property bool overflow: modelData.overflow === true

  readonly property var drag: DockState.drag
  readonly property bool dragged: drag !== null && drag.id === modelData.id
  readonly property bool collapsed: dragged && drag.collapsed
  property real lead: drag !== null && drag.before === modelData.id ? drag.space : 0
  property real trail: drag !== null && drag.after === modelData.id ? drag.space : 0
  Behavior on lead {
    enabled: DockState.dragAnimate && Theme.motion.enabled
    NumberAnimation { duration: Theme.motion.dockDrag; easing.type: Easing.OutCubic }
  }
  Behavior on trail {
    enabled: DockState.dragAnimate && Theme.motion.enabled
    NumberAnimation { duration: Theme.motion.dockDrag; easing.type: Easing.OutCubic }
  }

  function px(v) { return Math.round(v * dpr) / dpr }

  readonly property real tileWidth: size * mag * presence
  // zero wide, the row leaves it out (its spacing too); it stays alive, holding the press
  implicitWidth: collapsed ? 0 : lead + tileWidth + trail
  opacity: dragged ? 0 : presence

  Component.onCompleted: {
    const p = Presence.phase(root.modelData, Date.now(), Theme.motion.enabled ? Theme.motion.dockItem : 0)
    root.presence = p.from
    if (p.ms <= 0) return
    presenceAnim.from = p.from
    presenceAnim.to = p.to
    presenceAnim.duration = p.ms
    presenceAnim.easing.type = p.to > p.from ? Easing.OutCubic : Easing.InCubic
    presenceAnim.start()
  }

  NumberAnimation {
    id: presenceAnim
    target: root
    property: "presence"
  }
  implicitHeight: Theme.dock.iconSize + Theme.dock.indicatorGap + mark.implicitHeight

  // the icon and its badge, scaled about the icon's bottom centre
  Item {
    id: art
    x: root.lead + (root.tileWidth - width) / 2
    y: Theme.dock.iconSize - height
    width: root.size
    height: root.size
    scale: root.mag * root.presence
    transformOrigin: Item.Bottom

    AppIcon {
      id: icon
      width: root.size
      height: root.size
      size: root.size
      visible: !root.overflow
      source: root.modelData.icon
      backing: false
      fallbackIcon: ""
    }

    Row {
      visible: root.overflow
      anchors.centerIn: parent
      spacing: Theme.dock.overflowDotGap
      Repeater {
        model: 3
        Rectangle {
          width: Theme.dock.overflowDot
          height: Theme.dock.overflowDot
          color: Theme.color.fgMuted
        }
      }
    }

    DockBadge {
      x: root.px(icon.width - width + Theme.dock.badgeOffset)
      y: -Theme.dock.badgeOffset
      width: implicitWidth
      height: implicitHeight
      count: root.modelData.badge
      dpr: root.dpr
    }
  }

  DockIndicator {
    id: mark
    x: root.lead
    y: Theme.dock.iconSize + Theme.dock.indicatorGap
    width: root.tileWidth
    height: implicitHeight
    mark: root.modelData.mark
    dashes: root.modelData.dashes
    dpr: root.dpr
  }

  MouseArea {
    id: area
    enabled: !root.modelData.leaving
    anchors.fill: parent
    anchors.topMargin: -root.rise
    acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
    hoverEnabled: true
    preventStealing: true
    cursorShape: root.dragged ? Qt.ClosedHandCursor : Qt.PointingHandCursor

    property point pressedAt: Qt.point(0, 0)
    property bool dragging: false
    property bool wasDrag: false

    onPressed: mouse => {
      pressedAt = mapToItem(null, mouse.x, mouse.y)
      dragging = false
      wasDrag = false
    }
    onPositionChanged: mouse => {
      if (!(mouse.buttons & Qt.LeftButton) || root.overflow || !DockState.dragger) return
      const p = mapToItem(null, mouse.x, mouse.y)
      if (!dragging) {
        if (wasDrag || Math.hypot(p.x - pressedAt.x, p.y - pressedAt.y) < Qt.styleHints.startDragDistance) return
        dragging = DockState.dragger.start(root.modelData.id, p.x, p.y)
        wasDrag = dragging
        if (!dragging) return
      }
      DockState.dragger.update(p.x, p.y)
    }
    onReleased: if (dragging) {
      dragging = false
      DockState.dragger.drop()
    }
    onCanceled: if (dragging) {
      dragging = false
      DockState.dragger.cancel()
    }
    onContainsMouseChanged: {
      if (containsMouse) DockState.hoveredId = root.modelData.id
      else if (DockState.hoveredId === root.modelData.id) DockState.hoveredId = ""
    }
    onClicked: mouse => {
      if (wasDrag) return
      DockState.tooltipId = ""
      const id = root.modelData.id
      if (root.overflow) {
        DockState.menuId = ""
        if (mouse.button !== Qt.LeftButton) return
        DockState.folderId = DockState.folderId === id ? "" : id
        console.info("dock: overflow " + (DockState.folderId ? "opened" : "closed"))
        return
      }
      if (mouse.button === Qt.RightButton) {
        DockState.folderId = ""
        DockState.menuId = DockState.menuId === id ? "" : id
        return
      }
      DockState.menuId = ""
      if (root.modelData.folder) {
        if (mouse.button === Qt.LeftButton) DockState.folderId = DockState.folderId === id ? "" : id
        return
      }
      DockState.folderId = ""
      const err = mouse.button === Qt.MiddleButton ? DockState.newWindow(root.modelData.id) : DockState.activate(root.modelData.id)
      if (err) console.warn("dock: " + err)
    }
  }
}
