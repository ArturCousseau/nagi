import QtQuick
import Quickshell.Io
import qs
import qs.components
import "js/applets.js" as Applets

// The Bar page (`view: "bar"`): the applets that can leave the bar, in a list per part of it
// (Left, Center, Right), in the bar's order; the ones that are off last, in the part they would
// go to; the extras (work in progress) in their own list, last (js/applets.js). The switch runs
// `nagi applet enable <id> <its manifest's section>` / `disable <id>`; dragging an applet, or its
// Move up / Move down, `nagi applet move <id> <section> <n>`: also into another part (47a), which
// stays in the list with nothing in it. Its line: what it is, or why it
// can't load. Read from `nagi applet list --json`, again when bar.json changes.
Column {
  id: root

  property real pageWidth: width
  signal reveal(Item item)

  property var applets: []
  property int pending: 0           // changes not written yet: a list read now is an old one
  property string message: ""       // why the last change was refused
  readonly property var lines: Applets.lines(applets)

  function load() {
    if (root.pending === 0 && !listProc.running) listProc.running = true
  }

  // `next`: the list as it will be, shown at once; the one read after the command says how it went
  function change(args, next) {
    root.message = ""
    root.applets = next
    root.pending++
    SettingsState.run(["applet"].concat(args), (code, out) => {
      root.pending--
      if (code !== 0) root.message = out.replace(/^nagi: /, "")
      root.load()
    })
  }

  function toggleArgs(a) {
    return a.section ? ["disable", a.id] : ["enable", a.id, a.defaultSection]
  }
  function toggle(a) {
    root.change(root.toggleArgs(a), Applets.toggled(root.applets, a.id))
  }

  function reorder(id, to) {
    const e = root.lines.find(x => x.id === id)
    const m = e ? e.moves[to] : null
    if (m) root.change(["move", id, m.section, String(m.position)], Applets.moved(root.applets, id, m.section, m.position))
  }

  Component.onCompleted: root.load()

  Connections {
    target: SettingsState
    function onChangesChanged() { root.load() }
  }

  Process {
    id: listProc
    command: [SettingsState.nagi, "applet", "list", "--json"]
    stdout: StdioCollector { id: listOut }
    onExited: code => {
      if (root.pending > 0) return   // read again when it is written
      let list = null
      try { list = JSON.parse(listOut.text) } catch (e) {}
      if (code === 0 && Array.isArray(list)) root.applets = list
      else console.warn("settings: `nagi applet list --json` failed (" + code + ")")
    }
  }

  Label {
    visible: text !== ""
    width: parent.width
    wrapMode: Text.WordWrap
    bottomPadding: Theme.settings.sectionTitleGap
    text: root.message
    font.pixelSize: Theme.settings.detailSize
    color: Theme.color.warning
  }

  ReorderList {
    width: parent.width
    spacing: 0     // two lines each: they stand apart by themselves
    visible: root.applets.length > 0
    entries: root.lines
    onMoved: (id, to) => root.reorder(id, to)
    onReveal: item => root.reveal(item)

    // a part's title, or the line of a part with nothing in it
    head: Column {
      id: head
      property var entry: ({ id: "", places: [] })
      property int at: 0

      ListSection {
        visible: !!head.entry.head
        width: parent.width
        pageWidth: root.pageWidth
        title: head.entry.title || ""
        first: head.at === 0
      }
      Label {
        visible: !!head.entry.empty
        height: visible ? Theme.settings.listRowHeight : 0
        verticalAlignment: Text.AlignVCenter
        text: "No applets: drag one here"
        font.pixelSize: Theme.settings.detailSize
        color: Theme.color.off
      }
    }

    row: ListItem {
      id: tile
      property var entry: ({ id: "", name: "", section: null, places: [], moves: ({}) })
      property int at: 0
      readonly property bool on: !!entry.section

      clickable: false
      text: entry.name
      detail: Applets.detail(entry)
      warning: Applets.trouble(entry) !== ""
      line: "nagi applet " + root.toggleArgs(entry).join(" ")
      lead: TileIcon {
        icon: tile.entry.icon || "apps"
        tint: tile.entry.tint || "neutral"
      }

      MoveButtons {
        anchors.verticalCenter: parent.verticalCenter
        at: tile.at
        places: tile.entry.places
        shown: tile.engaged
        line: to => {
          const m = tile.entry.moves[to]
          return m ? "nagi applet move " + tile.entry.id + " " + m.section + " " + m.position : ""
        }
        onMoveTo: to => root.reorder(tile.entry.id, to)
      }

      PixelSwitch {
        anchors.verticalCenter: parent.verticalCenter
        applet: true
        wide: Theme.settings.switchWidth
        tall: Theme.settings.switchHeight
        checked: tile.on
        activeFocusOnTab: true
        onActiveFocusChanged: activeFocus ? tile.showHint() : tile.hideHint()
        Keys.onSpacePressed: root.toggle(tile.entry)
        Keys.onReturnPressed: root.toggle(tile.entry)
        Keys.onEnterPressed: root.toggle(tile.entry)
        onToggled: root.toggle(tile.entry)
        FocusRing { shown: parent.activeFocus }
      }
    }
  }
}
