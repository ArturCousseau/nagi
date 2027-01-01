pragma Singleton
import QtQuick
import Quickshell
import qs.launcher
import "js/appmodes.js" as A

// An installed app's windows, and the way to one of them: what an app's key (AppKeys) and a click
// on a notification (NotificationClick) share. `d` is a DesktopEntry.
//   of(d)           its windows (Windows.windows), minimized ones too
//   owns(d, cls)    is a window of this class one of its?
//   focus(address, pointer)  go there, restoring a minimized one (pointer: Windows.activate): "" or why not
//   open(d)         start the app
Singleton {
  id: root

  // the app and what the choices file and the other entries say about its windows
  function _matcher(d) {
    const app = { id: d.id, startupClass: d.startupClass, exec: d.execString, terminal: d.runInTerminal }
    const learned = AppModes.data.apps[d.id] ? AppModes.data.apps[d.id].classes : []
    const others = []
    if (A.isWeb(app.exec))
      for (const o of DesktopEntries.applications.values) if (!A.isWeb(o.execString)) others.push(o.id, o.startupClass)
    return cls => {
      const e = cls ? DesktopEntries.heuristicLookup(cls) : null
      return A.owns(app, cls, learned, e ? e.id : "", others)
    }
  }

  function of(d) {
    HyprlandState.sync()
    const mine = root._matcher(d)
    return Windows.windows.filter(w => mine(w.appId))
  }

  function owns(d, cls) {
    return root._matcher(d)(cls)
  }

  function focus(address, pointer) {
    // the launcher takes the keyboard back to where it was as it goes: after it
    if (Launcher.open) {
      Launcher.close("another window")
      return Windows.activateAfterLayer("nagi-launcher", address, pointer)
    }
    return Windows.activate(address, pointer)
  }

  function open(d) {
    if (Launcher.open) Launcher.close("another app")
    Quickshell.execDetached([Quickshell.shellDir + "/../bin/nagi", "app", "launch", d.id])
  }
}
