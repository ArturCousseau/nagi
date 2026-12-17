import QtQuick
import qs
import qs.components
import "js/presence.js" as Presence
import qs.components.thumbnails

// One minimized window in the dock: a block the size of its thumbnail (dock.thumbWidth ×
// thumbHeight, centred on the icon row), dock.thumbRadius corners, a dock.thumbBorder border in
// color.surfaceAlt, color.bg inside, and the app's icon (dock.thumbIconSize) on its
// bottom-right corner, dock.thumbIconOffset out of it (right and down). No
// mark under it (the room stays, so the row keeps one height).
// `image`: the window's still frame (components/thumbnails/Frames, taken when it was
// minimized), cropped to fill inside the border and cut to the corners; none (no capture, or before a shell
// restart): the block stays plain color.bg.
// Left click → DockState.restoreWindow (back to its origin, dock.json restoreTo), middle
// click → DockState.closeWindow (a close request: the app may ask), right click → its menu
// (Restore · Close). Hover sets DockState.hoveredId (Dock.qml: the tooltip, the window's title).
// Magnification: `mag` (DockRow, js/magnify.js) widens the tile and draws the block and its
// icon that much bigger, growing up from the block's bottom (centred). `rise` = how far the
// grown block reaches above the tile's top (the tooltip anchors above it); the click area
// grows with it.
// Coming in / going out (DockRow's PresenceList): `presence` 0 → 1 (or 1 → 0 for a ghost,
// `modelData.leaving`) over motion.dockItem, from where js/presence.js phase puts it (the
// delegate may be made again mid-way); width, size and opacity follow it. A ghost takes no
// input.
Item {
  id: root

  required property var modelData   // a DockState minimized entry
  required property int index
  property real dpr: 1
  property real mag: 1
  property real presence: 1

  // smaller with the icons when the dock is full (DockState.fit)
  readonly property real k: DockState.fit.size / Theme.dock.iconSize
  readonly property real rise: Math.max(0, Theme.dock.thumbHeight * k * mag - (art.y + Theme.dock.thumbHeight))
  property url image: Frames.frames[modelData.address] ? Frames.frames[modelData.address].url : ""

  function px(v) { return Math.round(v * dpr) / dpr }

  implicitWidth: Math.round(Theme.dock.thumbWidth * k) * mag * presence
  opacity: presence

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
  // as tall as an app tile: icon, gap, mark
  implicitHeight: Theme.dock.iconSize + Theme.dock.indicatorGap + Math.max(Theme.dock.focusHeight, Theme.dock.dashHeight)

  // the block and the app's icon, scaled about the block's bottom centre
  Item {
    id: art
    x: (root.width - width) / 2
    y: root.px(Theme.dock.iconSize - DockState.fit.size / 2 + Theme.dock.thumbHeight * (root.k / 2 - 1))
    width: Theme.dock.thumbWidth
    height: Theme.dock.thumbHeight
    scale: root.k * root.mag * root.presence
    transformOrigin: Item.Bottom

    Rectangle {
      id: block
      anchors.fill: parent
      radius: Theme.dock.thumbRadius
      color: Theme.color.bg

      RoundedImage {
        anchors.fill: parent
        anchors.margins: Theme.dock.thumbBorder
        radius: Math.max(0, Theme.dock.thumbRadius - Theme.dock.thumbBorder)
        source: root.image
      }

      // the border over the picture's edge
      Rectangle {
        anchors.fill: parent
        radius: Theme.dock.thumbRadius
        color: "transparent"
        border.width: Theme.dock.thumbBorder
        border.color: Theme.color.surfaceAlt
      }
    }

    AppIcon {
      x: block.width - width + Theme.dock.thumbIconOffset
      y: block.height - height + Theme.dock.thumbIconOffset
      width: Theme.dock.thumbIconSize
      height: Theme.dock.thumbIconSize
      size: Theme.dock.thumbIconSize
      source: root.modelData.icon
      backing: false
      fallbackIcon: ""
    }
  }

  MouseArea {
    enabled: !root.modelData.leaving
    anchors.fill: parent
    anchors.topMargin: -root.rise
    acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onContainsMouseChanged: {
      if (containsMouse) DockState.hoveredId = root.modelData.id
      else if (DockState.hoveredId === root.modelData.id) DockState.hoveredId = ""
    }
    onClicked: mouse => {
      DockState.tooltipId = ""
      DockState.folderId = ""
      if (mouse.button === Qt.RightButton) {
        DockState.menuId = DockState.menuId === root.modelData.id ? "" : root.modelData.id
        return
      }
      DockState.menuId = ""
      const err = mouse.button === Qt.MiddleButton ? DockState.closeWindow(root.modelData.address)
                                                   : DockState.restoreWindow(root.modelData.address)
      if (err) console.warn("dock: " + err)
    }
  }
}
