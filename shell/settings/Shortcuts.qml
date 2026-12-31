pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import qs
import qs.dialogs
import qs.services
import "js/shortcuts.js" as Table

// The shortcuts, for the Shortcuts page and General's hotkeys (docs/agents/settings.md):
// the rows of `nagi keys list --json` and the changes made to them, every one a `nagi`
// command (queued with the settings' others). The key recorder is services/KeyRecorder.
//   load()                read the rows again
//   record(id) / stop()   record a key for a row; key(event) feeds it
//   remove(id) reset(id) toggle(row) turnGroup(id, rows) askReset()
//   addApp({ id, name, icon })   a row for an app without a key, recording it; it goes away unless
//                         a key is saved
//   loadApps()            the default apps in use (`inUse`), for the page
//   groups                what is open on the page, until the window closes
Singleton {
  id: root

  property var _read: []               // as `nagi keys list` gave them
  property var pending: null           // the row of an app being given its first key
  property var _over: ({})             // id → on / off just asked for, until the rows are read again
  readonly property var rows: {
    const list = root._read.map(r => root._over[r.id] === undefined || r.enabled === root._over[r.id] ? r
                                                                      : Object.assign({}, r, { enabled: root._over[r.id], changed: true }))
    return root.pending && !root._read.some(r => r.id === root.pending.id) ? list.concat([root.pending]) : list
  }
  readonly property var byId: {
    const by = ({})
    for (const r of root.rows) by[r.id] = r
    return by
  }
  property var inUse: ({})
  property var groups: Table.openAtFirst()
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
      const why = out.replace(/^nagi: (keys: )?/, "")
      if (code !== 0) root._say(id, why.indexOf(id + ": ") === 0 ? why.slice(id.length + 2) : why)
      root._saving = ""
      root.load()
    })
  }

  // ---------------------------------------------------------------- changes
  function record(id) {
    const row = root.byId[id]
    if (!row || !row.editable) return
    if (root.pending && root.pending.id !== id) root.pending = null
    root.messages = ({})
    root._recordingId = id
    KeyRecorder.start("settings")
  }

  function stop() {
    KeyRecorder.stop("settings")
    root._forget()
  }

  // an app that got no key leaves no row; one that was refused stays until the cursor moves on
  property string _saving: ""
  function _forget() {
    if (root.pending && root._saving !== root.pending.id) root.pending = null
  }
  // the recorder gave up by itself (60 s)
  onRecordingIdChanged: if (recordingId === "" && pending && !messages[pending.id]) root._forget()

  function addApp(app) {
    const id = "app/" + app.id
    if (!root._read.some(r => r.id === id))
      root.pending = { id: id, name: app.name, category: "Your apps", origin: "app", app: app.id, icon: app.icon, keys: "", caps: [],
                       default: "", defaultCaps: [], alias: "", enabled: false, editable: true, changed: false, missing: false, reason: "" }
    root.record(id)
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
    if (r.combo) root._saving = id
    KeyRecorder.stop("settings")
    if (r.combo) root.set(id, r.combo)
    else if (r.remove && !(root.pending && root.pending.id === id)) root.set(id, "none")
    else {
      root._say(id, "")
      root._forget()
    }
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
    if (!row || !(row.missing || row.editable && row.changed)) return
    root._say(id, "")
    root._change(id, ["keys", "reset", id])
  }
  // on / off keeps the key; a row without one has nothing to turn on
  function toggle(row) {
    if (Table.canTurn(row)) root._turn(row.enabled ? "off" : "on", [row.id], row.id)
  }
  // every row of a small group, one command (one write, one reload)
  function turnGroup(id, rows) {
    const t = Table.turnGroup(rows)
    if (t.ids.length > 0) root._turn(t.verb, t.ids, "group:" + id)
  }
  function _turn(verb, ids, about) {
    root.messages = ({})
    const over = Object.assign({}, root._over)
    for (const id of ids) over[id] = verb === "on"
    root._over = over
    SettingsState.run(["keys", verb].concat(ids, "--json"), (code, out) => {
      let r = null
      try { r = JSON.parse(out) } catch (e) {}
      const refused = r && r.refused ? r.refused : []
      // not even tried (keys.json is broken)
      const failed = code !== 0 && refused.length === 0
      if (failed) root._say(about, r && r.reason ? r.reason : out.replace(/^nagi: (keys: )?/, ""))
      const asked = Object.assign({}, root._over)
      for (const x of refused) root._say(x.id, x.reason)
      for (const id of failed ? ids : refused.map(x => x.id)) delete asked[id]
      root._over = asked
      if (refused.length > 0 && about.indexOf("group:") === 0) root._say(about, Table.leftOff(refused))
      root.load()
    })
  }

  function open(id, on) {
    root.groups = Object.assign({}, root.groups, { [id]: on })
  }

  function askReset() {
    const err = Dialogs.ask({
      title: "Reset Nagi's shortcuts to their defaults?",
      button: "Reset",
      detail: "Every Nagi and launcher hotkey goes back to its default key. The keys of your apps are removed. Aliases and user.lua are left as they are."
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
        root._read = list                // first: the cursor stays on the app's row
        if (root.pending && list.some(r => r.id === root.pending.id)) root.pending = null
        if (!SettingsState.busy) root._over = ({})
      } else console.warn("settings: `nagi keys list` failed (" + code + "): " + listErr.text.trim().split("\n")[0])
      root.loaded = true
      if (again) {
        again = false
        running = true
      }
    }
  }

  // the apps the default apps' keys open now
  function loadApps() {
    if (appsProc.running) appsProc.again = true
    else appsProc.running = true
  }
  Process {
    id: appsProc
    property bool again: false
    command: [SettingsState.nagi, "default-app", "in-use", "--json"]
    stdout: StdioCollector { id: appsOut }
    onExited: code => {
      try { if (code === 0) root.inUse = JSON.parse(appsOut.text) } catch (e) { console.warn("settings: `nagi default-app in-use`: " + e.message) }
      if (again) {
        again = false
        running = true
      }
    }
  }
  // xdg-mime and xdg-settings write it
  FileView {
    id: mimeFile
    path: (Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config") + "/mimeapps.list"
    watchChanges: SettingsState.open
    printErrors: false
    onFileChanged: {
      mimeFile.reload()
      if (root._onPage) root.loadApps()
    }
  }
  readonly property bool _onPage: SettingsState.open && !!SettingsState.current && SettingsState.current.view === "shortcuts"

  // Hyprland read its config again (user.lua edited, an app's bind come or gone)
  Connections {
    target: Hyprland
    enabled: root._onPage
    function onRawEvent(event) { if (event.name === "configreloaded") reloaded.restart() }
  }
  Timer {
    id: reloaded
    interval: 300
    onTriggered: root.load()
  }

  Connections {
    target: SettingsState
    function onChangesChanged() {
      if (root.loaded) root.load()
      if (root._onPage) root.loadApps()
    }
    function onPageChanged() {
      root.stop()
      root.messages = ({})
    }
    function onOpenChanged() {
      if (SettingsState.open) return
      root.stop()
      root.messages = ({})
      root.groups = Table.openAtFirst()
    }
  }
}
