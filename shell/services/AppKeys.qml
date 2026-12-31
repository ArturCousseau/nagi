pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import qs
import qs.launcher
import "js/appmodes.js" as A

// The keys of the user's apps (`nagi keys set app/<desktop id> …`, docs/agents/hypr.md "Apps").
// Hyprland's bind says which one by an event, no process in between; this goes to the app's last
// used window, on any workspace, minimized too, or opens the app. Pressed again with one of its
// windows focused: the next one.
//   use(id)       "" or why not (`nagi app focus`)
//   an app with a key installed or removed: `nagi keys apply --changed` (its bind comes and goes)
// Log lines start with "app keys:".
Singleton {
  id: root

  readonly property bool ready: true
  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  function use(id) {
    const d = DesktopEntries.byId(id)
    if (!d) return "no app '" + id + "' is installed"
    const app = { id: d.id, startupClass: d.startupClass, exec: d.execString, terminal: d.runInTerminal }
    HyprlandState.sync()
    const learned = AppModes.data.apps[d.id] ? AppModes.data.apps[d.id].classes : []
    const others = []
    if (A.isWeb(app.exec))
      for (const o of DesktopEntries.applications.values) if (!A.isWeb(o.execString)) others.push(o.id, o.startupClass)
    const own = Windows.windows.filter(w => {
      const e = w.appId ? DesktopEntries.heuristicLookup(w.appId) : null
      return A.owns(app, w.appId, learned, e ? e.id : "", others)
    })
    const t = A.keyTarget(own, Windows.pendingFocus() || Windows.activeAddress)
    console.info("app keys: " + d.id + ": " + t.action + (t.address ? " " + t.address : ""))
    if (t.action === "open") {
      if (Launcher.open) Launcher.close("app key")
      Quickshell.execDetached([root.nagi, "app", "launch", d.id])
      return ""
    }
    if (t.action === "stay") return ""
    // the launcher takes the keyboard back to where it was as it goes: after it
    if (Launcher.open) {
      Launcher.close("app key")
      return Windows.activateAfterLayer("nagi-launcher", t.address)
    }
    return Windows.activate(t.address)
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name !== "custom") return
      const id = A.keyEvent(event.data)
      const refused = id !== "" ? root.use(id) : ""
      if (refused !== "") console.warn("app keys: " + refused)
    }
  }

  // ------------------------------------------------------------ installed, removed
  property var _ids: []
  // the ones that are installed now, as text
  readonly property string _there: {
    const have = {}
    for (const d of DesktopEntries.applications.values) have["=" + d.id] = true
    return root._ids.filter(id => have["=" + id]).join("\n")
  }
  on_ThereChanged: settle.restart()

  FileView {
    id: file
    path: Settings.configDir() + "/keys.json"
    watchChanges: true
    printErrors: false
    onLoaded: root._read(file.text())
    onLoadFailed: root._read("")
    onFileChanged: file.reload()
  }
  function _read(text) {
    const ids = A.keyedApps(text)
    if (ids.join("\n") !== root._ids.join("\n")) root._ids = ids
  }

  // a package being updated takes its file away for a moment
  Timer {
    id: settle
    interval: 3000
    onTriggered: if (root._ids.length > 0 && !applyProc.running) applyProc.running = true
  }
  Process {
    id: applyProc
    command: [root.nagi, "keys", "apply", "--changed"]
    stderr: StdioCollector { id: err }
    onExited: code => { if (code !== 0) console.warn("app keys: " + err.text.trim().split("\n")[0]) }
  }
}
