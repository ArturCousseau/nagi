import QtQuick
import Quickshell
import qs
import qs.components

// The Workspaces page's custom labels (`view: "labels"`), drawing its section's rows
// (`label1`–`label10`): the ones with a text, then "Add label…", a menu with the other numbers,
// which adds an empty line to write in. A label emptied, or left empty, takes its line out.
Column {
  id: root

  property var rows: []
  signal reveal(Item item)
  spacing: Theme.settings.rowSpacing

  property string adding: ""        // the row being added (its text is still empty)

  function textOf(row) {
    const v = SettingsState.valueOf(row)
    return v === null ? "" : String(v)
  }

  readonly property var free: rows.filter(r => root.textOf(r) === "" && r.id !== root.adding)

  // reached from search: a label that isn't there yet shows, empty
  function land() {
    const id = SettingsState.flashRow
    if (id !== "" && SettingsState.valuesLoaded && root.free.some(r => r.id === id)) root.adding = id
  }
  Component.onCompleted: root.land()
  Connections {
    target: SettingsState
    function onFlashRowChanged() { root.land() }
    function onValuesLoadedChanged() { root.land() }
  }

  // the line that had the focus is gone: it goes on from "Add label…"
  function catchFocus() {
    const f = Window.activeFocusItem
    let lost = !f || !f.visible     // Qt leaves it on the field that was hidden
    for (let p = root; p && !lost; p = p.parent) lost = p === f
    if (lost) (add.visible ? button : list.itemAt(0)).forceActiveFocus()
  }

  Repeater {
    id: list
    model: root.rows
    SettingsRow {
      id: item
      required property var modelData
      property bool held: false     // its field has, or just had, the focus
      readonly property string label: root.textOf(modelData)
      // written: it stays by its text, and goes when that is erased
      onLabelChanged: if (label !== "" && root.adding === modelData.id) root.adding = ""
      width: root.width
      visible: label !== "" || root.adding === modelData.id
      row: modelData
      onReveal: x => root.reveal(x)
      onControlFocusedChanged: {
        if (controlFocused) held = true
        else Qt.callLater(() => {
          if (item.controlFocused) return
          item.held = false
          if (root.adding === item.modelData.id) root.adding = ""
        })
      }
      onVisibleChanged: if (!visible && held) Qt.callLater(root.catchFocus)
    }
  }

  Item {
    id: add
    // what SelectMenu asks of its box
    property var row: ({ options: root.free.map(r => ({ value: r.id, label: r.label })) })
    property var value: null
    readonly property real menuWidth: Theme.settings.controlWidth
    property Item menu: null

    visible: root.free.length > 0
    width: parent.width
    height: button.height + Theme.space.sm

    function openMenu() {
      const overlay = QsWindow.window ? QsWindow.window.overlay : null
      if (add.menu || !overlay) return
      const p = add.mapToItem(overlay, 0, add.height)
      add.menu = menuComponent.createObject(overlay, { box: add, listX: p.x, listY: p.y })
      add.menu.forceActiveFocus()
    }

    function closeMenu() {
      if (!add.menu) return
      add.menu.destroy()
      add.menu = null
      if (root.adding === "") button.forceActiveFocus()
    }

    function choose(id) {
      root.adding = id
      const i = root.rows.findIndex(r => r.id === id)
      Qt.callLater(() => { if (list.itemAt(i)) list.itemAt(i).focusControl() })
    }

    Component.onDestruction: if (add.menu) add.menu.destroy()

    Component {
      id: menuComponent
      SelectMenu {}
    }

    SettingsButton {
      id: button
      tab: true
      text: "Add label…"
      line: "nagi workspace label <1-10> <text>"
      onClicked: add.openMenu()
    }
  }

  Label {
    width: parent.width
    wrapMode: Text.WordWrap
    text: "A workspace without a label shows its number"
    font.pixelSize: Theme.settings.detailSize
    color: Theme.layout.settings === "akane" ? Theme.color.off : Theme.color.fgSubtle
  }
}
