import QtQuick
import qs
import "js/magnify.js" as Magnify

// The dock's card: color.bgAlt, dock.radius corners, a dock.border border in
// color.surfaceAlt (layout.dock akane, 44e: color.line, the dividers the card's whole height). Three sections: apps (pinned, then open: one row, dock.gap apart),
// minimized windows, folders. A thin divider (dock.dividerWidth × dividerHeight,
// color.border, centred on the icon row) between two sections that both show, with
// dock.dividerGap each side; an empty section takes no room and brings no divider. Icons
// inside a section dock.gap apart. Padding dock.paddingX at the sides, dock.paddingTop
// above the icons, dock.paddingBottom under the marks.
// Magnification (Dock.qml sets `peak`, `range`, `pointer` and `presence`; js/magnify.js): the
// items grow by the wave (apps, minimized tiles, folders: wider in the row and drawn bigger,
// growing up from the icon row's bottom); dividers keep their width and move along; the card
// follows the row's width (Dock.qml keeps it centred). implicitHeight never changes.
// `restWidth` is the card's width at rest.
// Overflow (task 37a): what shows is DockState.shown*; the icons are DockState.fit.size,
// on the baseline of the dock.iconSize row (the card keeps its height).
// Items come in and go out (PresenceList, js/presence.js): an entry new in its section grows
// from nothing (width, size and opacity) over motion.dockItem; one that left stays in the
// row as a ghost, shrinking out, then goes. Every list below is the shown one (ghosts
// included), so the wave's slots and the items agree.
Rectangle {
  id: root

  property real dpr: 1

  property real peak: 1
  property real range: 0
  property real pointer: 0      // the damped pointer, in the resting row's coordinates
  property real presence: 0     // 0 = no wave (nothing is computed)

  PresenceList { id: pinnedList; source: DockState.shownPinned }
  PresenceList { id: openList; source: DockState.shownOpen }
  PresenceList { id: minimizedList; source: DockState.shownMinimized }
  PresenceList { id: folderList; source: DockState.folderEntries }
  // what moved into "⋯" goes at once: only what left the dock shrinks away
  function _present(list) { return list.filter(e => !(e.leaving && DockState.isHidden(e.id))) }
  readonly property var pinnedShown: _present(pinnedList.shown)
  readonly property var openShown: _present(openList.shown)
  readonly property var minimizedShown: _present(minimizedList.shown)
  readonly property var folderShown: folderList.shown

  readonly property bool hasApps: pinnedShown.length + openShown.length > 0
  readonly property bool hasMinimized: minimizedShown.length > 0
  readonly property bool hasFolders: folderShown.length > 0

  color: Theme.color.bgAlt
  radius: Theme.dock.radius
  border.width: Settings.surfaceBorders ? Theme.dock.border : 0
  border.color: Theme.layout.dock === "akane" ? Theme.color.line : Theme.color.surfaceAlt
  implicitWidth: sections.implicitWidth + 2 * Theme.dock.paddingX
  readonly property real restWidth: Magnify.restWidth(slots) + 2 * Theme.dock.paddingX

  // the row as js/magnify.js sees it: items and dividers, left to right, as the sections
  // below lay them out (a divider between two sections that both show, dividerGap each side)
  readonly property var slots: {
    const out = []
    const base = Theme.dock.iconSize
    const size = DockState.fit.size
    const k = size / base
    const thumbTop = base - size / 2 - Theme.dock.thumbHeight * k / 2
    let sectionStart = false
    const add = (kind, width, top, bottom, id) => {
      const gap = out.length === 0 ? 0 : (sectionStart || kind === "divider" ? Theme.dock.dividerGap : Theme.dock.gap)
      out.push({ kind: kind, width: width, gap: gap, top: top, bottom: bottom, id: id || "" })
      sectionStart = false
    }
    const section = (list, add1) => {
      if (list.length === 0) return
      if (out.length > 0) {
        add("divider", Theme.dock.dividerWidth, 0, base)
        sectionStart = true
      }
      for (const e of list) add1(e)
    }
    const icon = e => add("item", size, base - size - (e.badge > 0 ? Theme.dock.badgeOffset : 0), base, e.id)
    section(root.pinnedShown.concat(root.openShown), icon)
    section(root.minimizedShown, e => add("item", Math.round(Theme.dock.thumbWidth * k), thumbTop, thumbTop + Theme.dock.thumbHeight * k, e.id))
    section(root.folderShown, icon)
    return out
  }

  // the wave now (null: none)
  readonly property var lay: root.presence > 0 && root.peak > 1
    ? Magnify.layout(root.slots, root.pointer, { peak: root.peak, range: root.range, presence: root.presence })
    : null
  readonly property var scales: root.lay ? root.lay.items.map(i => i.scale) : []
  // what sticks out above the card (row coordinates, js/magnify.js artRect), or null
  readonly property var artRect: root.lay ? Magnify.artRect(root.slots, root.lay, Theme.dock.paddingTop) : null
  // bumped whenever the items move (popups anchored to one re-anchor)
  readonly property int layoutRev: _rev
  property int _rev: 0
  onLayChanged: _rev++
  function moved() { _rev++ }
  implicitHeight: Theme.dock.paddingTop + sections.implicitHeight + Theme.dock.paddingBottom

  // the items are made again with each list change and get their place a moment later:
  // popups anchored to one follow then
  Row {
    id: sections
    onPositioningComplete: Qt.callLater(root.moved)
    x: Theme.dock.paddingX
    y: Theme.dock.paddingTop
    spacing: Theme.dock.dividerGap

    Row {
      visible: root.hasApps
      spacing: Theme.dock.gap

      Section { entries: root.pinnedShown; dpr: root.dpr; scales: root.scales; base: 0; onPositioningComplete: Qt.callLater(root.moved) }
      Section { entries: root.openShown; dpr: root.dpr; scales: root.scales; base: root.pinnedShown.length; onPositioningComplete: Qt.callLater(root.moved) }
    }

    SectionDivider { visible: root.hasApps && (root.hasMinimized || root.hasFolders) }

    Row {
      id: minimizedSection
      visible: root.hasMinimized
      spacing: Theme.dock.gap

      Repeater {
        model: root.minimizedShown
        MinimizedTile {
          dpr: root.dpr
          mag: root.scales.length > 0 ? root.scales[root.pinnedShown.length + root.openShown.length + index] || 1 : 1
        }
      }
    }

    SectionDivider { visible: root.hasMinimized && root.hasFolders }

    Section {
      onPositioningComplete: Qt.callLater(root.moved)
      entries: root.folderShown
      dpr: root.dpr
      scales: root.scales
      base: root.pinnedShown.length + root.openShown.length + root.minimizedShown.length
    }
  }

  // the resting centre of item `id` in row coordinates (the wave reads the pointer there), or
  // NaN
  function restCenterOf(id) {
    const i = root.slots.findIndex(s => s.kind === "item" && s.id === id)
    return i < 0 ? NaN : Magnify.restCenters(root.slots)[i]
  }

  // the DockItem (or MinimizedTile) showing `id`, or null (popups anchor to it)
  function itemFor(id) {
    if (!id) return null
    return root._find(sections, id)
  }

  function _find(item, id) {
    for (const c of item.children) {
      if (c.modelData && c.modelData.id === id && !c.modelData.leaving) return c
      const f = root._find(c, id)
      if (f) return f
    }
    return null
  }

  component Section: Row {
    id: section
    property var entries: []
    property real dpr: 1
    property var scales: []   // every item's scale (DockRow.scales); [] = no wave
    property int base: 0      // this section's first item in it
    visible: entries.length > 0
    spacing: Theme.dock.gap

    Repeater {
      model: section.entries
      DockItem {
        dpr: section.dpr
        mag: section.scales.length > 0 ? section.scales[section.base + index] || 1 : 1
      }
    }
  }

  // centred on the icon row; layout.dock akane (44e): the card's whole height, color.line
  component SectionDivider: Item {
    readonly property bool full: Theme.layout.dock === "akane"
    width: Theme.dock.dividerWidth
    height: Theme.dock.iconSize

    Rectangle {
      anchors.centerIn: parent
      anchors.verticalCenterOffset: (Theme.dock.iconSize - DockState.fit.size) / 2
      visible: !parent.full
      width: Theme.dock.dividerWidth
      height: Theme.dock.dividerHeight
      color: Theme.color.border
    }

    Rectangle {
      visible: parent.full
      y: -Theme.dock.paddingTop
      width: Theme.dock.dividerWidth
      height: root.height
      color: Theme.color.line
    }
  }
}
