pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.dialogs
import qs.services

// The shortcuts, for the Shortcuts page and General's hotkeys (docs/agents/settings.md):
// the rows of `nagi keys list --json` and the changes made to them, every one a `nagi`
// command (queued with the settings' others). The key recorder is services/KeyRecorder.
//   load()                read the rows again
//   record(id) / stop()   record a key for a row; key(event) feeds it
//   remove(id) reset(id) toggle(row) alias(id, text) askReset()
Singleton {
  id: root

  property var rows: []
  property var byId: ({})
  property bool loaded: false
  property var messages: ({})          // id → why the last change or key was refused
  property string _recordingId: ""
  readonly property string recordingId: KeyRecorder.owner === "settings" ? _recordingId : ""

  function load() {
    if (listProc.running) listProc.again = true
    else listProc.running = true
  }

  function _say(id, text) {
    const m = Object.assign({}, root.messages)
    if (text) m[id] = text
    else delete m[id]
    root.messages = m
  }

  function _change(id, args) {
    SettingsState.run(args, (code, out) => {
      if (code !== 0) root._say(id, out.replace(/^nagi: (keys: |launcher: )?/, "").replace(new RegExp("^" + id + ": "), ""))
      root.load()
    })
  }

  // ---------------------------------------------------------------- changes
  function record(id) {
    const row = root.byId[id]
    if (!row || !row.editable) return
    root.messages = ({})
    root._recordingId = id
    KeyRecorder.start("settings")
  }

  function stop() {
    KeyRecorder.stop("settings")
  }

  // every key while recording is the answer (Esc cancels, Backspace removes)
  function key(event) {
    const m = event.modifiers
    const r = KeyRecorder.read((m & Qt.ControlModifier) !== 0, (m & Qt.AltModifier) !== 0,
                               (m & Qt.MetaModifier) !== 0, (m & Qt.ShiftModifier) !== 0, event.key)
    event.accepted = true
    if (r.wait) return
    const id = root.recordingId
    if (r.error) {
      root._say(id, r.error)
      return
    }
    root.stop()
    if (r.cancel) root._say(id, "")
    else root.set(id, r.remove ? "none" : r.combo)
  }

  function set(id, keys) {
    root._say(id, "")
    root._change(id, ["keys", "set", id, keys])
  }
  function remove(id) {
    const row = root.byId[id]
    if (row && row.editable && row.keys !== "") root.set(id, "none")
  }
  function reset(id) {
    const row = root.byId[id]
    if (!row || !row.editable || !row.changed) return
    root._say(id, "")
    root._change(id, ["keys", "reset", id])
  }
  // on / off keeps the key; a row without one has nothing to turn on
  function toggle(row) {
    if (!row.editable || row.keys === "") return
    root._say(row.id, "")
    root._change(row.id, ["keys", row.enabled ? "off" : "on", row.id])
  }
  function alias(id, text) {
    const row = root.byId[id]
    const value = text.trim()
    if (!row || value === row.alias) return
    root._say(id, "")
    root._change(id, ["launcher", "config", "alias", id, value === "" ? "none" : value])
  }

  function askReset() {
    const err = Dialogs.ask({
      title: "Reset Nagi's shortcuts to their defaults?",
      button: "Reset",
      detail: "Every Nagi and launcher hotkey goes back to its default key. Aliases and user.lua are left as they are."
    }, () => root._change("", ["keys", "reset", "--all"]))
    if (err) console.warn("settings: " + err)
  }

  // ---------------------------------------------------------------- reading
  Process {
    id: listProc
    property bool again: false
    command: [SettingsState.nagi, "keys", "list", "--json"]
    stdout: StdioCollector { id: listOut }
    stderr: StdioCollector { id: listErr }
    onExited: code => {
      let list = null
      try { list = JSON.parse(listOut.text) } catch (e) {}
      if (code === 0 && Array.isArray(list)) {
        const by = ({})
        for (const r of list) by[r.id] = r
        root.byId = by
        root.rows = list
      } else console.warn("settings: `nagi keys list` failed (" + code + "): " + listErr.text.trim().split("\n")[0])
      root.loaded = true
      if (again) {
        again = false
        running = true
      }
    }
  }

  Connections {
    target: SettingsState
    function onChangesChanged() { if (root.loaded) root.load() }
    function onPageChanged() {
      root.stop()
      root.messages = ({})
    }
    function onOpenChanged() {
      if (SettingsState.open) return
      root.stop()
      root.messages = ({})
    }
  }
}
