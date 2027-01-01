import QtQuick
import Quickshell
import qs
import qs.components
import "js/nav.js" as Nav

// The Layouts section of Keyboard & input (`view: "layouts"`), drawing the section's rows
// marked `inView`: the layouts by name in their order (the first is the default) with Move up,
// Move down and Remove (not on the last one left), "Add layout…" (LayoutPicker; none past the
// four XKB holds), the login screen's note, then Switch layout. The list is the `layout` row's
// detail (`nagi keyboard list --json`); every change is a `nagi keyboard …` command.
Column {
  id: root

  property var rows: []
  signal reveal(Item item)
  spacing: Theme.settings.rowSpacing

  readonly property var layout: rows.find(r => r.id === "layout") || null
  readonly property var switchRow: rows.find(r => r.id === "switchKey") || null
  readonly property var entry: layout ? SettingsState.values[layout.id] : undefined
  readonly property var info: {
    try { return JSON.parse(entry.detail) } catch (e) { return null }
  }
  readonly property var layouts: info ? info.layouts.map(l => Object.assign({ id: l.layout + ":" + l.variant }, l)) : []
  property string message: ""        // why the last change was refused
  property bool acting: false        // a change is being written
  property var focusOn: null         // { id, action }: the button the focus goes to after a change

  function words(l) {
    return l.variant ? [l.layout, l.variant] : [l.layout]
  }

  function change(args, focus) {
    if (root.acting) return
    root.acting = true
    root.focusOn = focus
    root.message = ""
    SettingsState.run(["keyboard"].concat(args), (code, out) => {
      root.acting = false
      if (code !== 0) {
        root.message = out.replace(/^nagi: (keyboard: )?/, "")
        root.focusOn = null
      }
      SettingsState.loadValues()
    })
  }

  // the list came back changed: the focus goes on from where it was
  onLayoutsChanged: if (root.focusOn) Qt.callLater(root.refocus)
  function refocus() {
    const want = root.focusOn
    if (!want || root.acting) return
    root.focusOn = null
    const at = root.layouts.findIndex(l => l.id === want.id)
    const item = at >= 0 ? list.itemAt(at) : null
    if (item && item.focusButton(want.action)) return
    if (addButton.visible) addButton.forceActiveFocus()
    else if (list.count > 0) list.itemAt(list.count - 1).focusButton("up")
  }

  Repeater {
    id: list
    model: ScriptModel { values: root.layout ? root.layouts : []; objectProp: "id" }
    ListItem {
      id: item
      required property var modelData
      required property int index
      readonly property int count: root.layouts.length

      function press(button, args, next) {
        root.change(args, button.activeFocus ? next : null)
      }
      function focusButton(action) {
        const wanted = action === "up" ? up : action === "down" ? down : remove
        const b = [wanted, down, up, remove].find(x => x.visible)
        if (b) b.forceActiveFocus()
        return !!b
      }

      width: root.width
      clickable: false
      wrap: true
      text: modelData.name
      detail: index === 0 ? "Default" : ""
      line: "nagi keyboard list"

      over: [
        SettingsButton {
          id: up
          tab: true
          visible: item.index > 0
          text: "Move up"
          line: "nagi keyboard move " + root.words(item.modelData).join(" ") + " up"
          onClicked: item.press(up, ["move"].concat(root.words(item.modelData), "up"), { id: item.modelData.id, action: "up" })
        },
        SettingsButton {
          id: down
          tab: true
          visible: item.index < item.count - 1
          text: "Move down"
          line: "nagi keyboard move " + root.words(item.modelData).join(" ") + " down"
          onClicked: item.press(down, ["move"].concat(root.words(item.modelData), "down"), { id: item.modelData.id, action: "down" })
        }
      ]

      SettingsButton {
        id: remove
        tab: true
        visible: item.count > 1
        text: "Remove"
        line: "nagi keyboard remove " + root.words(item.modelData).join(" ")
        onClicked: {
          const next = root.layouts[item.index + 1] || root.layouts[item.index - 1]
          item.press(remove, ["remove"].concat(root.words(item.modelData)), { id: next ? next.id : "", action: "remove" })
        }
      }
    }
  }

  // while the list is read, and when nothing answers
  Item {
    visible: !!root.layout && root.layouts.length === 0
    width: parent.width
    height: Theme.settings.listRowHeight
    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: SettingsState.valuesLoaded
      text: "The layouts can't be read"
      font.pixelSize: Theme.settings.rowSize
      color: Theme.color.off
    }
  }

  Item {
    visible: !!root.layout
    width: parent.width
    height: Theme.settings.listRowHeight

    SettingsButton {
      id: addButton
      anchors.verticalCenter: parent.verticalCenter
      tab: true
      visible: !!root.info && root.layouts.length < root.info.max
      text: "Add layout…"
      line: "nagi keyboard add <layout> [variant]"
      onClicked: root.openPicker()
    }
    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: !!root.info && !addButton.visible
      text: root.info ? "At most " + root.info.max + " layouts" : ""
      font.pixelSize: Theme.settings.detailSize
      color: Theme.color.off
    }
  }

  Label {
    visible: text !== ""
    width: parent.width
    wrapMode: Text.WordWrap
    bottomPadding: Theme.settings.rowGap
    text: root.message
    font.pixelSize: Theme.settings.detailSize
    color: Theme.color.warning
  }

  Label {
    visible: text !== ""
    width: parent.width
    wrapMode: Text.WordWrap
    bottomPadding: Theme.settings.rowGap
    text: root.info ? root.info.note : ""
    font.pixelSize: Theme.settings.detailSize
    color: Theme.layout.settings === "akane" ? Theme.color.off : Theme.color.fgSubtle
  }

  SettingsRow {
    visible: !!root.switchRow
    width: root.width
    row: root.switchRow
    onReveal: item => root.reveal(item)
  }

  // ------------------------------------------------------------ the picker
  property Item picker: null

  function openPicker() {
    const overlay = QsWindow.window ? QsWindow.window.overlay : null
    if (root.picker || !overlay) return
    const p = addButton.mapToItem(overlay, 0, addButton.height)
    root.picker = pickerComponent.createObject(overlay, { listX: p.x, listY: p.y, boxHeight: addButton.height, pairs: root.layouts })
    root.picker.focusField()
  }

  function closePicker() {
    if (!root.picker) return
    root.picker.destroy()
    root.picker = null
    addButton.forceActiveFocus()
  }

  // the window was resized: the button is somewhere else
  Connections {
    target: root.picker ? root.picker.parent : null
    function onWidthChanged() { root.closePicker() }
    function onHeightChanged() { root.closePicker() }
  }

  Component.onDestruction: if (root.picker) root.picker.destroy()

  Component {
    id: pickerComponent
    LayoutPicker {
      onClosed: root.closePicker()
      onPicked: l => {
        root.closePicker()
        root.change(["add"].concat(root.words(l)), { id: "", action: "" })
      }
    }
  }
}
