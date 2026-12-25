import QtQuick
import Quickshell.Hyprland
import Quickshell.Io
import qs
import qs.components

// The Workspaces page's "Monitors" section (`view: "workspaceMonitors"`, task 47c): a line per
// workspace with the monitor it goes to now, out of the ones on, and × (remove); with the custom
// labels, its label is written there too. Then "Add workspace". The chosen monitor off or
// unplugged: the line shows the one that stands in for it, and the chosen one again when it
// returns. Reads `nagi workspace monitor --json` (no serial in it); each change runs its `nagi
// workspace monitor | label | add | remove` at once. `rows` (`label1`–`label10`) are what search and
// `nagi settings` know the labels by.
Column {
  id: root

  property var rows: []
  signal reveal(Item item)
  spacing: Theme.settings.rowSpacing

  property var read: null          // the last read
  property var picked: ({})        // id → the word picked, until the next read
  property bool stale: false       // asked again while a read was under way
  // where the focus goes once the lines are made again: { id, part } (part: "main" | "remove")
  property var next: null

  property real boxWidth: 0        // the widest monitor: the labels' fields line up
  // what a small window leaves it, beside "Workspace 10", the label's field and ×
  readonly property real boxRoom: width - Theme.settings.controlWidth * (custom ? 1 : 0.5)
                                  - Theme.size.icon - Theme.space.lg - 2 * Theme.space.md
  readonly property bool custom: !!read && read.custom === true

  function load() {
    if (reader.running) root.stale = true
    else reader.running = true
  }

  readonly property var options: root.read
    ? root.read.monitors.map(m => ({ value: m.port, label: [m.port, m.model].filter(Boolean).join(" · ") })) : []

  // null ("Not set"): no main display was ever chosen, so it opens wherever the person is
  function valueOf(entry) {
    return root.picked[entry.id] !== undefined ? root.picked[entry.id] : entry.port || null
  }

  function run(args) {
    SettingsState.run(["workspace"].concat(args), (code, out) => {
      if (code !== 0) console.warn("settings: " + out)
      root.load()
    })
  }

  function pick(id, word) {
    // the one shown again: nothing to change (a stand-in would replace the chosen monitor)
    const entry = root.read.workspaces.find(w => w.id === id)
    if (!entry || word === root.valueOf(entry)) return
    const next = Object.assign({}, root.picked)
    next[id] = word
    root.picked = next
    root.run(["monitor", String(id), word])
  }

  function add() {
    let id = 1
    while (root.ids.indexOf(id) >= 0) id++
    root.next = { id: id, part: "main" }
    root.run(["add", String(id)])
  }

  function remove(id) {
    const i = root.ids.indexOf(id)
    root.next = { id: root.ids[i + 1] || root.ids[i - 1], part: "remove" }
    root.run(["remove", String(id)])
  }

  // the list is kept by id, so a new read never rebuilds the line that has the focus
  property var ids: []
  onIdsChanged: if (root.next) Qt.callLater(root.land)
  function land() {
    if (!root.next) return
    const line = lines.itemAt(root.ids.indexOf(root.next.id))
    if (line && line.controls) line.controls.take(root.next.part)
    root.next = null
  }

  Component.onCompleted: root.load()
  Connections {
    target: SettingsState
    function onChangesChanged() { root.load() }
  }
  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name.startsWith("monitoradded") || event.name.startsWith("monitorremoved")
          || event.name === "configreloaded") root.load()
    }
  }

  Process {
    id: reader
    command: [SettingsState.nagi, "workspace", "monitor", "--json"]
    stdout: StdioCollector { id: out }
    stderr: StdioCollector { id: err }
    onExited: code => {
      let got = null
      try { got = JSON.parse(out.text) } catch (e) {}
      if (code === 0 && got) {
        root.read = got
        root.picked = ({})
        const ids = got.workspaces.map(w => w.id)
        if (JSON.stringify(ids) !== JSON.stringify(root.ids)) root.ids = ids
      } else console.warn("settings: `nagi workspace monitor` failed: " + err.text.trim())
      if (root.stale) {
        root.stale = false
        root.load()
      }
    }
  }

  Repeater {
    id: lines
    model: root.ids
    SettingsRow {
      id: line
      required property int modelData
      readonly property var space: root.read.workspaces.find(w => w.id === modelData) || null
      readonly property string monitorLine: "nagi workspace monitor " + modelData + " <port>"
      property Item controls: null
      width: root.width
      // "info": the header shows its command while hovered or focused
      row: ({ id: "label" + modelData, type: "info", command: monitorLine,
              label: "Workspace " + modelData + (space && space.name && !root.custom ? " · " + space.name : "") })
      function focused(on, text) {
        SettingsState.hint = on ? text : ""
        if (on) root.reveal(line)
      }
      own: Component {
        Row {
          id: controls
          readonly property int workspace: line.modelData
          spacing: Theme.space.md
          Component.onCompleted: line.controls = controls
          function take(part) {
            const at = part === "remove" && removeButton.visible ? removeButton : field.visible ? field : box
            at.forceActiveFocus()
          }

          EntryBox {
            id: field
            readonly property string saved: line.space ? line.space.label : ""
            visible: root.custom
            width: Theme.settings.controlWidth / 2
            maxLength: 32
            placeholder: String(line.modelData)
            // the saved label comes into the field unless it is being edited
            onSavedChanged: if (!field.editing) field.text = field.saved
            Component.onCompleted: field.text = field.saved
            function commit() {
              if (field.text.trim() !== field.saved) root.run(["label", String(line.modelData), field.text.trim()])
            }
            onAccepted: field.commit()
            onLeaving: field.commit()
            cancel: event => {
              if (field.text === field.saved) return
              field.text = field.saved
              event.accepted = true
            }
            onEditingChanged: line.focused(field.editing, "nagi workspace label " + line.modelData + " <text>")
          }

          SelectBox {
            id: box
            width: Math.min(Math.max(implicitWidth, root.boxWidth), root.boxRoom)
            onImplicitWidthChanged: root.boxWidth = Math.max(root.boxWidth, implicitWidth)
            row: ({ id: line.row.id, type: "select", options: root.options })
            value: line.space ? root.valueOf(line.space) : null
            // a port and a model
            menuWidth: Math.max(width, Theme.settings.controlWidth * 1.5)
            pick: v => root.pick(line.modelData, String(v))
            onActiveFocusChanged: line.focused(activeFocus, line.monitorLine)
          }

          IconAction {
            id: removeButton
            anchors.verticalCenter: parent.verticalCenter
            visible: root.ids.length > 1
            icon: "close"
            line: "nagi workspace remove " + controls.workspace
            onClicked: root.remove(controls.workspace)
            onActiveFocusChanged: if (activeFocus) root.reveal(controls)
          }
        }
      }
      onReveal: x => root.reveal(x)
    }
  }

  Item {
    visible: root.read !== null && root.ids.length < 99
    width: parent.width
    height: addButton.height + Theme.space.sm

    SettingsButton {
      id: addButton
      tab: true
      text: "Add workspace"
      line: "nagi workspace add"
      onClicked: root.add()
    }
  }
}
