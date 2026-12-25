import QtQuick
import Quickshell.Hyprland
import Quickshell.Io
import qs
import qs.components

// The Workspaces page's "Monitors" section (`view: "workspaceMonitors"`, task 47c): a line per
// workspace (1–10, and higher ones with a monitor) with the monitor it goes to now, out of the
// ones on. The chosen one off or unplugged: the line shows the one that stands in for it, and
// the chosen one again when it returns. Reads `nagi workspace monitor --json` (no serial in it);
// a pick runs `nagi workspace monitor <id> <port>` at once.
Column {
  id: root

  property var rows: []
  signal reveal(Item item)
  spacing: Theme.settings.rowSpacing

  property var read: null          // the last read
  property var picked: ({})        // id → the word picked, until the next read
  property bool stale: false       // asked again while a read was under way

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

  function pick(id, word) {
    // the one shown again: nothing to change (a stand-in would replace the chosen monitor)
    const entry = root.read.workspaces.find(w => w.id === id)
    if (!entry || word === root.valueOf(entry)) return
    const next = Object.assign({}, root.picked)
    next[id] = word
    root.picked = next
    SettingsState.run(["workspace", "monitor", String(id), word], (code, out) => {
      if (code !== 0) console.warn("settings: " + out)
      root.load()
    })
  }

  // the list is kept by id, so a new read never rebuilds the line that has the focus
  property var ids: []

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
    model: root.ids
    SettingsRow {
      id: line
      required property int modelData
      readonly property var space: root.read.workspaces.find(w => w.id === modelData) || null
      width: root.width
      // "info": the header shows its command while hovered or focused
      row: ({ id: "workspaceMonitor" + modelData, type: "info", command: "nagi workspace monitor " + modelData + " <port>",
              label: "Workspace " + modelData + (space && space.name ? " · " + space.name : "") })
      own: Component {
        SelectBox {
          row: ({ id: line.row.id, type: "select", options: root.options })
          value: line.space ? root.valueOf(line.space) : null
          // a port and a model
          menuWidth: Math.max(width, Theme.settings.controlWidth * 1.5)
          pick: v => root.pick(line.modelData, String(v))
          onActiveFocusChanged: {
            if (!activeFocus) return line.hideHint()
            line.showHint()
            root.reveal(line)
          }
        }
      }
      onReveal: x => root.reveal(x)
    }
  }
}
