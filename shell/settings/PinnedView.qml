import QtQuick
import Quickshell
import qs
import qs.components
import qs.dock
import qs.services

// The Dock page's pinned apps (`view: "pinned"`), in the dock's order: dragging one, or its Move
// up / Move down, runs `nagi dock move <id> <n>`; Unpin, `nagi dock unpin <id>` (no dialog: the
// app can be pinned again from the dock). The list is dock.json's as the dock reads it
// (DockConfig), so a change made on the dock shows here at once. A pin whose app isn't
// installed is listed by its id (the dock leaves it out).
Column {
  id: root

  property var rows: []
  property real pageWidth: width
  signal reveal(Item item)

  property var order: null          // the list as it will be, while a change is written
  property string message: ""       // why the last change was refused
  readonly property var ids: order || DockConfig.pinned.filter((id, i, all) => all.indexOf(id) === i)
  readonly property var items: {
    void DesktopEntries.applications.values.length   // again when the apps are scanned
    return ids.map(id => {
      const d = DesktopEntries.byId(id) || DesktopEntries.heuristicLookup(id)
      return { id: id, name: d && d.name ? d.name : id, icon: d ? d.icon : "", missing: !d, lo: 0, hi: root.ids.length - 1 }
    })
  }

  Connections {
    target: DockConfig
    function onPinnedChanged() { root.order = null }
  }

  function change(args, next) {
    root.message = ""
    root.order = next
    SettingsState.run(["dock"].concat(args), (code, out) => {
      if (code === 0) return
      root.message = out.replace(/^nagi: /, "")
      root.order = null
    })
  }

  // the position nagi takes counts every pin written in dock.json, a repeated one too
  function positionFor(id, to) {
    const all = DockConfig.pinned.filter(x => x !== id)
    const rest = root.ids.filter(x => x !== id)
    return to < rest.length ? all.indexOf(rest[to]) + 1 : all.length + 1
  }
  function reorder(id, to) {
    const next = root.ids.filter(x => x !== id)
    next.splice(to, 0, id)
    root.change(["move", id, String(root.positionFor(id, to))], next)
  }

  // `keys`: the focus goes to the next one's Unpin, or, the last one gone, to the control before
  // the list. Not in the button: its line is gone by then.
  function unpin(id, at, keys) {
    root.change(["unpin", id], root.ids.filter(x => x !== id))
    if (keys) Qt.callLater(root.focusAt, at)
  }
  function focusAt(at) {
    const next = list.itemAt(Math.min(at, root.ids.length - 1)) || root.nextItemInFocusChain(false)
    if (next.focusUnpin) next.focusUnpin()
    else next.forceActiveFocus()
  }

  Label {
    width: parent.width
    wrapMode: Text.WordWrap
    bottomPadding: Theme.settings.sectionTitleGap
    text: root.items.length > 0 ? "To pin an app, open its menu in the dock (right click)"
                                : "No pinned apps. To pin one, open its menu in the dock (right click)"
    font.pixelSize: Theme.settings.detailSize
    color: Theme.layout.settings === "akane" ? Theme.color.off : Theme.color.fgSubtle
  }

  ReorderList {
    id: list
    width: parent.width
    entries: root.items
    onMoved: (id, to) => root.reorder(id, to)
    onReveal: item => root.reveal(item)
    row: ListItem {
      id: tile
      property var entry: ({ id: "", name: "", icon: "", missing: false, lo: 0, hi: 0 })
      property int at: 0

      function focusUnpin() { unpin.forceActiveFocus() }

      clickable: false
      text: entry.name
      detail: entry.missing ? "Not installed: the dock leaves it out" : ""
      warning: entry.missing
      line: "nagi dock list"
      lead: AppIcon {
        size: Theme.settings.appIcon
        source: AppIcons.url(tile.entry.icon)
        backing: false
        fallbackIcon: ""
      }

      MoveButtons {
        at: tile.at
        lo: tile.entry.lo
        hi: tile.entry.hi
        shown: tile.engaged
        command: "nagi dock move " + tile.entry.id
        position: to => root.positionFor(tile.entry.id, to)
        onMoveTo: to => root.reorder(tile.entry.id, to)
      }

      SettingsButton {
        id: unpin
        tab: true
        text: "Unpin"
        line: "nagi dock unpin " + tile.entry.id
        onClicked: root.unpin(tile.entry.id, tile.at, unpin.activeFocus)
      }
    }
  }

  Label {
    visible: text !== ""
    width: parent.width
    wrapMode: Text.WordWrap
    topPadding: Theme.settings.rowGap
    text: root.message
    font.pixelSize: Theme.settings.detailSize
    color: Theme.color.warning
  }
}
