import QtQuick
import Quickshell.Io
import qs
import qs.components
import "js/applets.js" as Applets

// The Bar page (`view: "bar"`): the applets that can leave the bar, in a list per part of it
// (Left, Center, Right), in the bar's order; the ones that are off last, in the part they would
// go to; the extras (work in progress) in their own list, last (js/applets.js). The switch runs
// `nagi applet enable <id> <its manifest's section>` / `disable <id>`; dragging an applet, or its
// Move up / Move down, `nagi applet move <id> <section> <n>`. Its line: what it is, or why it
// can't load. Read from `nagi applet list --json`, again when bar.json changes.
Column {
  id: root

  property real pageWidth: width
  signal reveal(Item item)

  property var applets: []
  property int pending: 0           // changes not written yet: a list read now is an old one
  property string message: ""       // why the last change was refused
  readonly property var groups: Applets.groups(applets)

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

  function reorder(items, id, to) {
    const position = Applets.positionFor(items, id, to)
    const a = items.find(x => x.id === id)
    if (position > 0) root.change(["move", id, a.section, String(position)], Applets.moved(root.applets, id, position))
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

  Repeater {
    model: Applets.PARTS.concat([{ id: "extras", title: "Extras" }])

    Column {
      id: part
      required property var modelData
      readonly property var items: {
        const g = root.groups.find(g => g.id === modelData.id)
        return g ? g.items : []
      }
      width: root.width
      visible: items.length > 0

      ListSection {
        width: parent.width
        pageWidth: root.pageWidth
        title: part.modelData.title
        first: root.groups.length > 0 && root.groups[0].id === part.modelData.id
      }

      ReorderList {
        width: parent.width
        spacing: 0     // two lines each: they stand apart by themselves
        entries: part.items
        onMoved: (id, to) => root.reorder(part.items, id, to)
        onReveal: item => root.reveal(item)
        row: ListItem {
          id: tile
          property var entry: ({ id: "", name: "", section: null, lo: 0, hi: 0 })
          property int at: 0
          readonly property bool on: !!entry.section

          clickable: false
          text: entry.name
          detail: Applets.detail(entry)
          warning: Applets.trouble(entry) !== ""
          line: "nagi applet " + root.toggleArgs(entry).join(" ")
          lead: PageIcon {
            icon: tile.entry.icon || "apps"
            tint: tile.entry.tint || "neutral"
          }

          MoveButtons {
            anchors.verticalCenter: parent.verticalCenter
            at: tile.at
            lo: tile.entry.lo
            hi: tile.entry.hi
            shown: tile.engaged
            command: "nagi applet move " + tile.entry.id + " " + tile.entry.section
            position: to => Applets.positionFor(part.items, tile.entry.id, to)
            onMoveTo: to => root.reorder(part.items, tile.entry.id, to)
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
  }
}
