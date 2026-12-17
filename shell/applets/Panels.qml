pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland

// Which applet panel is open. One at a time, on one screen.
// Each AppletSlot watches this and shows its own PanelHost when it matches.
// Slots with a Panel.qml register here, so `nagi panel …` can tell what exists.
// A bar reload (bar.json changed: e.g. `nagi workspace name` from the workspaces panel)
// rebuilds every slot; the open panel closes with its slot and opens again when the new
// slot for the same applet and screen registers (within reopenWindow ms).
Singleton {
  id: root

  property string openId: ""        // "" = no panel open
  property string openScreen: ""    // name of the screen it's open on

  // id → { slot owner → screen name }, for slots that have a Panel.qml (keyed by the
  // slot, so an old slot going away on reload doesn't unregister its replacement)
  property var available: ({})

  // a poll applet should read its backend now (`nagi` after a change; a panel opening)
  signal refreshAsked(string id)

  // the panel that closed because its slot went away, waiting for the new slot
  property var _reopen: null
  readonly property int reopenWindow: 1000

  Timer {
    id: reopenTimer
    interval: root.reopenWindow
    onTriggered: root._reopen = null
  }

  function register(id, owner, screenName, has) {
    const next = Object.assign({}, root.available)
    const slots = Object.assign({}, next[id] || {})
    if (has) slots[owner] = screenName
    else delete slots[owner]
    if (Object.keys(slots).length > 0) next[id] = slots
    else delete next[id]
    root.available = next
    if (root.openId === id && !root._has(id, root.openScreen)) {
      root._reopen = { id: id, screen: root.openScreen }
      reopenTimer.restart()
      root.close(id, "applet gone")
    } else if (has && root._reopen && root._reopen.id === id && root._reopen.screen === screenName) {
      root._reopen = null
      reopenTimer.stop()
      if (root.openId === "") {
        console.info("panel " + id + ": reopened after the bar reload")
        root.open(id, screenName)
      }
    }
  }

  function _screens(id) {
    const slots = root.available[id] || {}
    return Object.keys(slots).map(k => slots[k])
  }

  function _has(id, screenName) {
    return root._screens(id).indexOf(screenName) >= 0
  }

  function isOpen(id, screenName) {
    return root.openId === id && root.openScreen === screenName
  }

  // the focused monitor when it has the applet, else any screen that has it
  function _pickScreen(id) {
    const screens = root._screens(id)
    const focused = Hyprland.focusedMonitor ? Hyprland.focusedMonitor.name : ""
    if (screens.indexOf(focused) >= 0) return focused
    return screens.length > 0 ? screens[0] : ""
  }

  // returns "" on success, or an error message
  function open(id, screenName) {
    const name = screenName || root._pickScreen(id)
    if (!root._has(id, name)) return "no panel for applet '" + id + "'"
    if (root.isOpen(id, name)) return ""
    root.openScreen = name
    root.openId = id
    console.info("panel " + id + ": open on " + name)
    return ""
  }

  function close(id, reason) {
    if (reason !== "applet gone") root._reopen = null
    if (root.openId === "" || (id && id !== root.openId)) return
    console.info("panel " + root.openId + ": closed (" + (reason || "?") + ")")
    root.openId = ""
    root.openScreen = ""
  }

  function toggle(id, screenName) {
    const name = screenName || (root.openId === id ? root.openScreen : root._pickScreen(id))
    if (root.isOpen(id, name)) {
      root.close(id, "toggle")
      return ""
    }
    return root.open(id, name)
  }

  // a panel's footer link: the panel closes, then the Settings window shows the page
  // (the same command anyone can run)
  function openSettings(page) {
    console.info("panel " + (root.openId || "?") + ": nagi settings open " + page)
    root.close("", "settings link")
    Quickshell.execDetached([Quickshell.shellDir + "/../bin/nagi", "settings", "open", page])
  }
}
