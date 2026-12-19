import QtQuick
import Quickshell
import qs
import qs.components

// The hover chip over a dock icon: the app's name (color.fgMuted) and, with 2+ windows,
// "N windows" (color.off), space.xs apart, on color.bgAlt (dock.popupRadius corners, the card's border).
// A minimized window's tile, the same way: the app's name (color.fgMuted), then the window's
// title (color.off; none: only the name). Text elided past dock.tooltipMaxWidth.
// dock.tooltipHeight tall, dock.tooltipPaddingX at the sides. Centred over the icon, its
// bottom dock.tooltipGap above the card. An xdg popup of the dock window with an empty
// input mask: the pointer goes through it, so it never takes the icon's hover.
// Dock.qml shows it for DockState.tooltipId (after motion.dockTooltipDelay of hover).
PopupWindow {
  id: tip

  property Item target: null   // the DockItem
  property var entry: null     // its DockState view

  readonly property int count: entry ? entry.windows.length : 0
  readonly property string text: entry ? entry.name : ""
  // the second part: "N windows" (2+), a minimized window's title, or ""
  readonly property string detail: !entry ? "" : entry.minimized ? (entry.title || "") : (count >= 2 ? count + " windows" : "")

  readonly property real maxText: Theme.dock.tooltipMaxWidth - 2 * Theme.dock.tooltipPaddingX

  visible: target !== null && entry !== null
  color: "transparent"
  implicitWidth: Math.ceil(row.implicitWidth) + 2 * Theme.dock.tooltipPaddingX
  implicitHeight: Theme.dock.tooltipHeight
  mask: Region {}

  anchor {
    id: a
    item: tip.target
    edges: Edges.Top
    gravity: Edges.Top
    adjustment: PopupAdjustment.Slide
    rect.x: 0
    // above the card, or above the item when it has grown past the card (magnification)
    rect.y: -(Math.max(Theme.dock.paddingTop, tip.rise) + Theme.dock.tooltipGap)
    rect.width: tip.target ? tip.target.width : 1
    rect.height: 1
  }

  // magnification moves and grows the item: follow it (DockRow.layoutRev), in whole px only
  property int layoutRev: 0
  readonly property int rise: tip.target && tip.target.rise > 0 ? Math.ceil(tip.target.rise) : 0
  property string _anchorKey: ""
  onLayoutRevChanged: tip._reanchor()
  onRiseChanged: tip._reanchor()
  onTargetChanged: tip._anchorKey = ""
  function _reanchor() {
    if (!tip.visible || !tip.target) return
    const p = tip.target.mapToItem(null, 0, 0)
    const k = Math.round(p.x) + ":" + Math.round(tip.target.width) + ":" + tip.rise
    if (k === tip._anchorKey) return
    tip._anchorKey = k
    a.updateAnchor()
  }

  onImplicitWidthChanged: if (visible) a.updateAnchor()

  // the dock's popups round like its card (dock.popupRadius) and share its border
  Rectangle {
    anchors.fill: parent
    radius: Theme.dock.popupRadius
    color: Theme.color.bgAlt
    border.width: Settings.surfaceBorders ? Theme.dock.border : 0
    border.color: Theme.layout.dock === "akane" ? Theme.color.line : Theme.color.surfaceAlt
  }

  Row {
    id: row
    anchors.centerIn: parent
    spacing: Theme.space.xs

    Label {
      id: name
      width: Math.min(implicitWidth, tip.maxText)
      text: tip.text
      elide: Text.ElideRight
      color: Theme.color.fgMuted
    }

    Label {
      visible: tip.detail !== ""
      width: Math.min(implicitWidth, Math.max(0, tip.maxText - name.width - row.spacing))
      text: tip.detail
      elide: Text.ElideRight
      color: Theme.color.off
    }
  }
}
