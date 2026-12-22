import QtQuick
import Quickshell.Io
import qs
import qs.components
import "js/nav.js" as Nav
import "../js/battery.js" as Words

// The Power page's battery (`view: "battery"`): its rows marked `inView` (level, state,
// health; `nagi settings get power.level`… still answer) as one row, "Battery", with the
// battery panel's words under it: charge · time left · health, only what there is. Read from
// `nagi battery info --json` with the page's values.
Column {
  id: root

  property var rows: []
  readonly property var first: rows.length ? rows[0] : null
  property var battery: null

  function load() {
    if (!proc.running) proc.running = true
  }

  Connections {
    target: SettingsState
    function onValuesChanged() { root.load() }
    function onFlashRowChanged() {
      if (root.rows.some(r => r.id === SettingsState.flashRow && r !== root.first)) SettingsState.flashRow = root.first.id
    }
  }
  Component.onCompleted: {
    root.load()
    if (root.rows.some(r => r.id === SettingsState.flashRow)) SettingsState.flashRow = root.first.id
  }

  Process {
    id: proc
    command: [SettingsState.nagi, "battery", "info", "--json"]
    stdout: StdioCollector { id: out }
    stderr: StdioCollector {}
    onExited: code => {
      let b = null
      try { b = JSON.parse(out.text) } catch (e) {}
      root.battery = code === 0 ? b : null
    }
  }

  SettingsRow {
    visible: !!root.first
    width: root.width
    row: root.first ? Object.assign({}, root.first, { label: "Battery", detail: "" }) : null
    ownDetail: Words.summary(root.battery)
    own: Item {}
  }
}
