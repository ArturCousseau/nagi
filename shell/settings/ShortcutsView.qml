import QtQuick
import Quickshell
import qs
import qs.components
import qs.launcher
import qs.services
import "js/shortcuts.js" as Table

// The Shortcuts page (`view: "shortcuts"`): a search field, then one list of two levels that open
// and close (js/shortcuts.js GROUPS): a big group, its small ones, their shortcuts, "Reset to
// defaults…" at the end. Three columns, the same on the whole page: icon and name, key, on / off
// (a small group's box too); ↺ has a place of its own between the last two. It fills the page's
// height (PageView gives it).
// One Tab stop for the list: ↑↓ the lines; ← → close and open a group, and go between a line's cells;
// Enter / Space use the cell (a small group: its box; a big one opens); Backspace removes the key;
// / goes to the search.
FocusScope {
  id: root

  property string query: ""
  property string at: "top:apps"       // the cursor's line, by its key: it stays when the list changes
  property string cell: "keys"

  readonly property bool akane: Theme.layout.settings === "akane"
  readonly property bool narrow: width < Theme.settings.tableStackBelow
  readonly property var groups: Table.tree(Shortcuts.rows, Shortcuts.inUse)
  readonly property var shown: Table.lines(groups, Shortcuts.groups, query)
  readonly property var byKey: {
    const m = ({})
    for (const l of shown) m[l.key] = l
    return m
  }
  property int current: 0
  readonly property var line: shown[current] || null

  readonly property int keysWidth: narrow ? Theme.settings.hotkeyNarrowWidth : Theme.settings.hotkeyWidth
  readonly property int nameX: Theme.settings.tileSize + Theme.settings.itemIconGap
  readonly property int checkX: width - Theme.settings.checkSize
  readonly property int revertX: checkX - Theme.settings.tableGap - Theme.size.icon
  readonly property int keysX: revertX - Theme.settings.tableGap - keysWidth

  // the cursor stays on its line; one that is gone leaves it to the line that took its place
  onShownChanged: {
    const i = shown.findIndex(l => l.key === root.at)
    root.current = i >= 0 ? i : Math.max(0, Math.min(shown.length - 1, root.current))
    root._landed()
  }
  function _landed() {
    if (!root.line) return
    root.at = root.line.key
    root.cell = Table.cellFor(root.line, root.cell)
    if (list.activeFocus) root.showHint()
  }

  Component.onCompleted: {
    Shortcuts.load()
    Shortcuts.loadApps()
  }
  Component.onDestruction: if (root.picker) root.picker.destroy()

  function go(i) {
    if (shown.length === 0) return
    root.current = Math.max(0, Math.min(shown.length - 1, i))
    root._landed()
    list.positionViewAtIndex(root.current, ListView.Contain)
  }
  function move(d) {
    const next = Math.max(0, Math.min(shown.length - 1, current + d))
    const key = shown[next] ? shown[next].key : ""
    Shortcuts.stop()                   // may take away the row of an app that got no key
    const i = shown.findIndex(l => l.key === key)
    root.go(i >= 0 ? i : next)
  }
  function step(d) {
    if (!line) return
    if (line.kind === "top" || line.kind === "group") {
      if (query === "") Shortcuts.open(line.id, d > 0)
      return
    }
    cell = Table.stepCell(line, cell, d)
    showHint()
  }
  function showHint() {
    SettingsState.hint = Table.hint(line, cell)
  }
  // the pointer over a line says its command too; the list moving under a still pointer doesn't
  property var pointer: null
  function hover(p, l) {
    if (pointer && (pointer.x !== p.x || pointer.y !== p.y)) SettingsState.hint = Table.hint(l, "keys")
    pointer = Qt.point(p.x, p.y)
  }
  function use() {
    const l = root.line
    if (!l) return
    if (l.kind === "add") root.openPicker()
    else if (l.kind === "file") root.openFile()
    else if (l.kind === "group" && l.state !== "") Shortcuts.turnGroup(l.id, l.rows)
    else if (l.kind !== "row") root.toggleOpen(l)
    else if (cell === "keys") Shortcuts.record(l.id)
    else if (cell === "check") Shortcuts.toggle(l.row)
    else Shortcuts.reset(l.id)
  }
  function toggleOpen(l) {
    if (query === "") Shortcuts.open(l.id, !l.open)
  }
  function pick(key, c) {
    if (key !== root.at) Shortcuts.stop()
    list.forceActiveFocus()
    root.at = key
    root.current = Math.max(0, shown.findIndex(l => l.key === key))
    root.cell = Table.cellFor(root.line, c)
    root.showHint()
  }
  function openFile() {
    const dir = Quickshell.env("NAGI_HYPR_USER_DIR") || (Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config") + "/hypr"
    SettingsState.run(["open", "--editor", dir + "/user.lua"], (code, out) => { if (code !== 0) console.warn("settings: " + out) })
  }

  // ------------------------------------------------------------ search
  Item {
    id: searchBox
    width: parent.width
    height: Theme.settings.searchHeight

    Rectangle {
      anchors.fill: parent
      color: root.akane ? "transparent" : Theme.color.surfaceAlt
      radius: Theme.radius.chip
    }
    Rectangle {
      visible: root.akane
      anchors.bottom: parent.bottom
      width: parent.width
      height: Theme.size.dividerWidth
      color: input.activeFocus ? Theme.color.fgSubtle : Theme.color.barLine
    }

    Icon {
      id: glass
      x: root.akane ? 0 : Theme.settings.searchPaddingX
      anchors.verticalCenter: parent.verticalCenter
      name: "magnify"
      size: Theme.settings.searchIcon
      color: Theme.color.off
    }

    Label {
      anchors.left: input.left
      anchors.verticalCenter: parent.verticalCenter
      visible: input.text === ""
      text: "Search a name or a key…"
      font.pixelSize: Theme.settings.itemSize
      color: Theme.color.off
    }

    TextInput {
      id: input
      anchors.left: glass.right
      anchors.leftMargin: Theme.settings.searchGap
      anchors.right: parent.right
      height: parent.height
      verticalAlignment: TextInput.AlignVCenter
      clip: true
      activeFocusOnTab: true
      focus: true
      font.family: Theme.font.text
      font.weight: Theme.font.textWeight
      font.pixelSize: Theme.settings.itemSize
      color: Theme.color.fgStrong
      selectionColor: Theme.color.border
      selectedTextColor: Theme.color.fgStrong
      renderType: Theme.font.renderType
      onTextChanged: {
        root.query = text
        // the first shortcut found, not its group
        if (text.trim() !== "") root.go(Math.max(0, root.shown.findIndex(l => l.kind === "row")))
        list.positionViewAtBeginning()
      }
      Keys.onDownPressed: list.forceActiveFocus()
      Keys.onReturnPressed: list.forceActiveFocus()
      Keys.onEnterPressed: list.forceActiveFocus()
      Keys.onEscapePressed: event => {
        if (text === "") event.accepted = false
        else text = ""
      }
    }
  }

  // ------------------------------------------------------------ the list
  ListView {
    id: list
    anchors.top: searchBox.bottom
    anchors.topMargin: Theme.settings.sectionTitleGap
    anchors.bottom: parent.bottom
    x: -Theme.space.md
    width: parent.width + 2 * Theme.space.md
    clip: true
    activeFocusOnTab: true
    boundsBehavior: Flickable.StopAtBounds
    model: ScriptModel {
      values: root.shown
      objectProp: "key"
    }
    cacheBuffer: Theme.settings.tableRowHeight * 4

    onActiveFocusChanged: {
      if (activeFocus) root._landed()
      else Shortcuts.stop()
    }

    Keys.onShortcutOverride: event => { if (Shortcuts.recordingId !== "") event.accepted = true }
    Keys.onPressed: event => {
      if (Shortcuts.recordingId !== "") return Shortcuts.key(event)
      const page = Math.max(1, Math.floor(list.height / Theme.settings.tableRowHeight) - 1)
      if (event.key === Qt.Key_Up) root.move(-1)
      else if (event.key === Qt.Key_Down) root.move(1)
      else if (event.key === Qt.Key_PageUp) root.move(-page)
      else if (event.key === Qt.Key_PageDown) root.move(page)
      else if (event.key === Qt.Key_Home) root.move(-root.shown.length)
      else if (event.key === Qt.Key_End) root.move(root.shown.length)
      else if (event.key === Qt.Key_Left) root.step(-1)
      else if (event.key === Qt.Key_Right) root.step(1)
      else if (event.key === Qt.Key_Slash) {
        input.forceActiveFocus()
        input.selectAll()
      } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) root.use()
      else if ((event.key === Qt.Key_Backspace || event.key === Qt.Key_Delete) && root.line && root.line.kind === "row") {
        if (root.line.row.missing) Shortcuts.reset(root.line.id)
        else Shortcuts.remove(root.line.id)
      } else return
      event.accepted = true
    }

    delegate: ShortcutLine {
      required property var modelData
      required property int index
      width: list.width
      view: root
      line: root.byKey[modelData.key] || modelData
      cursor: list.activeFocus && modelData.key === root.at
      first: index === 0
    }

    footer: Item {
      width: list.width
      visible: root.query === ""
      height: Theme.settings.footerGap + Theme.settings.buttonHeight
      SettingsButton {
        tab: true
        anchors.right: parent.right
        anchors.rightMargin: Theme.space.md
        anchors.bottom: parent.bottom
        text: "Reset to defaults…"
        line: "nagi keys reset --all"
        onClicked: Shortcuts.askReset()
        onActiveFocusChanged: if (activeFocus) list.positionViewAtEnd()
      }
    }
  }

  Label {
    anchors.top: searchBox.bottom
    anchors.topMargin: Theme.settings.rowGap * 4 + Theme.settings.sectionTitleGap
    visible: Shortcuts.loaded && root.shown.length === 0
    text: "Nothing matches"
    color: Theme.color.off
  }

  // ------------------------------------------------------------ Add app…
  property Item picker: null

  function openPicker() {
    const overlay = QsWindow.window ? QsWindow.window.overlay : null
    const i = root.shown.findIndex(l => l.kind === "add")
    const item = i >= 0 ? list.itemAtIndex(i) : null
    if (root.picker || !overlay || !item) return
    const p = item.mapToItem(overlay, Theme.space.md + root.nameX, item.height)
    root.picker = pickerComponent.createObject(overlay, { listX: p.x, listY: p.y, boxHeight: item.height, taken: Shortcuts.byId })
    root.picker.focusField()
  }
  function closePicker() {
    if (!root.picker) return
    root.picker.destroy()
    root.picker = null
    list.forceActiveFocus()
  }
  Component {
    id: pickerComponent
    AppPicker {
      onClosed: root.closePicker()
      onPicked: app => {
        root.closePicker()
        Shortcuts.addApp({ id: app.id, name: app.title, icon: app.icon })
        root.go(Math.max(0, root.shown.findIndex(l => l.key === "row:app/" + app.id)))
      }
    }
  }
}
