pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "js/appmodes.js" as A

// Floating or tiling per app, for the launcher (the choices are `nagi app mode`'s,
// <config>/app-modes.json, js/appmodes.js). The rules are Hyprland's and don't need the
// shell; what the shell adds:
//   data                     the file, as read (watched)
//   actionFor(entry)         the launcher's action for an app: { title, target, notice, icon }
//                            or null (a terminal program, one of Nagi's own windows)
//   set(id, target, done)    `nagi app mode`; done("") or done(why it failed)
//   a hand edit of the file  `nagi app modes apply`
//   a window of a chosen app under a class the rules don't have: `nagi app _learn`
// Log lines start with "app modes:".
Singleton {
  id: root

  readonly property bool ready: true
  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"
  property var data: A.parse("")
  // "id class" already sent to _learn
  property var _told: ({})

  function actionFor(entry) {
    if (!A.offered(entry.id, entry.terminal, entry.startupClass)) return null
    const t = A.toggle(root.data.apps[entry.id] || null, entry.startupClass)
    t.icon = t.title === "Always Float" ? "float" : "tile"
    return t
  }

  function set(id, target, done) {
    runner.createObject(root, { command: [root.nagi, "app", "mode", id, target], done: done }).running = true
  }

  function _read(text) {
    const next = A.parse(text)
    if (JSON.stringify(next) === JSON.stringify(root.data)) return
    root.data = next
    root._told = ({})
    if (next.broken) console.warn("app modes: " + next.problems[0])
    else applyLater.restart()
    root._learn()
  }

  function _learn() {
    for (const w of Windows.windows) {
      const d = w.appId ? DesktopEntries.heuristicLookup(w.appId) : null
      const e = d ? root.data.apps[d.id] : null
      if (!e || root._told[d.id + " " + w.appId]) continue
      const has = [d.id, d.startupClass].concat(e.classes).some(c => String(c).toLowerCase() === w.appId.toLowerCase())
      if (has) continue
      root._told[d.id + " " + w.appId] = true
      runner.createObject(root, { command: [root.nagi, "app", "_learn", d.id, w.appId], done: null }).running = true
    }
  }

  Connections {
    target: Windows
    function onWindowsChanged() { root._learn() }
  }

  FileView {
    id: file
    path: Settings.userDir + "/app-modes.json"
    watchChanges: true
    printErrors: false
    onLoaded: root._read(file.text())
    onLoadFailed: root._read("")
    onFileChanged: file.reload()
  }

  // after a change of the file, also by hand: the Lua follows (nothing happens when it
  // already does)
  Timer {
    id: applyLater
    interval: 500
    onTriggered: runner.createObject(root, { command: [root.nagi, "app", "modes", "apply"], done: null }).running = true
  }

  Component {
    id: runner
    Process {
      id: process
      property var done: null
      stdout: StdioCollector { id: out }
      stderr: StdioCollector { id: err }
      onExited: code => {
        const why = code === 0 ? "" : err.text.trim().replace(/^nagi: /, "") || "`nagi app` failed (" + code + ")"
        if (why !== "") console.warn("app modes: " + why)
        if (process.done) process.done(why)
        process.destroy()
      }
    }
  }
}
