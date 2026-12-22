import QtQuick
import Quickshell
import qs
import qs.components
import "js/nav.js" as Nav

// A section of the Sound page (`view: "audio"`), drawing the section's rows marked `inView`:
// the level (LevelControl), the devices as a list (the one in use with the stamp; a click or
// Enter switches) and then the mute toggle. A row that can't be used (a missing tool, no
// device, a failing read) is drawn as any other row, which says why.
Column {
  id: root

  property var rows: []
  readonly property var device: rows.find(r => r.type === "select") || null
  readonly property var level: rows.find(r => r.type === "slider") || null
  readonly property var mute: rows.find(r => r.type === "toggle") || null
  signal reveal(Item item)

  readonly property bool muted: !!mute && SettingsState.valueOf(mute) === "on"
  readonly property bool secondary: !!level && level.id.indexOf("input") === 0

  function usable(row) {
    if (!row) return false
    const e = SettingsState.values[row.id]
    return Nav.rowState(row, e) === "" && !(e && e.error !== undefined)
  }
  readonly property var devices: usable(device) ? Nav.withOptions(device, SettingsState.values[device.id]).options || [] : []

  // the level
  Loader {
    width: root.width
    active: root.usable(root.level)
    visible: active
    sourceComponent: LevelControl {
      row: root.level
      muted: root.muted
      secondary: root.secondary
    }
  }
  SettingsRow {
    visible: !!root.level && !root.usable(root.level)
    width: root.width
    row: visible ? root.level : null
  }

  // the devices
  Repeater {
    model: ScriptModel { values: root.devices; objectProp: "value" }
    ListItem {
      required property var modelData
      width: root.width
      text: modelData.label
      stamp: String(modelData.value) === String(SettingsState.valueOf(root.device))
      line: Nav.rowCommand(SettingsState.current, root.device, modelData.value)
      onActivated: SettingsState.set(root.device, modelData.value)
    }
  }
  SettingsRow {
    visible: !!root.device && !root.usable(root.device)
    width: root.width
    row: visible ? root.device : null
  }
  Label {
    visible: !!root.device && !!SettingsState.errors[root.device.id]
    text: visible ? SettingsState.errors[root.device.id] : ""
    font.pixelSize: Theme.settings.detailSize
    color: Theme.color.warning
  }

  // mute
  SettingsRow {
    visible: !!root.mute
    width: root.width
    row: root.mute
  }
}
