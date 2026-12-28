pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland

// Hyprland's windows and workspaces as plain data, read one event loop turn after they change.
//
// Why not a binding on Hyprland.toplevels / Hyprland.workspaces: Quickshell 0.3.2 changes them inside a
// property update group while it reads Hyprland's `j/clients` answer, and a binding evaluated there (it
// reads the very properties the group holds back) can leave it with freed memory: a crash in
// Qt::endPropertyUpdateGroup (quickshell #1145; the two of 2026-12-27 and 28 on the real session). So
// nothing in the shell or the applets binds to those two lists, to a window or a workspace of them, or to
// Hyprland.focusedWorkspace: they read this (windows: services/Windows.qml, on top of it).
// tests/services/hyprland-state.test.mjs looks for one that does.
//
//   toplevels    [{ address, title, appId, wayland (for captures), monitor (its name), workspace,
//                workspaceId, ipc (Hyprland's last report) }]
//   workspaces   [{ id, name, monitor, windows (how many), urgent, active (on a screen) }]
//   focused      { id, name } of the focused workspace, or null
//   sync()       read now, for an action (IPC, a key: never while Quickshell reads an answer)
Singleton {
  id: root

  property var toplevels: []
  property var workspaces: []
  property var focused: null

  // the objects whose signals are connected (the ones of the last read)
  property var _seen: new Set()

  function changed() {
    Qt.callLater(root.sync)
  }

  function _watch(seen, object, signals) {
    if (!object) return
    seen.add(object)
    if (!root._seen.has(object)) for (const s of signals) object[s].connect(root.changed)
  }

  function sync() {
    const seen = new Set()
    const spaces = []
    for (const w of Hyprland.workspaces.values) {
      if (!w) continue
      root._watch(seen, w, ["idChanged", "nameChanged", "monitorChanged", "urgentChanged", "activeChanged"])
      root._watch(seen, w.toplevels, ["valuesChanged"])
      spaces.push({ id: w.id, name: w.name, monitor: w.monitor ? w.monitor.name : "",
                    windows: w.toplevels.values.length, urgent: w.urgent, active: w.active })
    }
    const tops = []
    for (const t of Hyprland.toplevels.values) {
      if (!t) continue
      root._watch(seen, t, ["addressChanged", "titleChanged", "workspaceChanged", "monitorChanged", "lastIpcObjectChanged", "waylandHandleChanged"])
      const wayland = t.wayland
      root._watch(seen, wayland, ["appIdChanged"])
      const ipc = t.lastIpcObject || {}
      const at = ipc.workspace || {}
      tops.push({ address: t.address, title: t.title || "", appId: (wayland && wayland.appId) || ipc.class || "",
                  wayland: wayland, monitor: t.monitor ? t.monitor.name : "",
                  workspace: t.workspace ? t.workspace.name : at.name || "",
                  workspaceId: t.workspace ? t.workspace.id : at.id || 0, ipc: ipc })
    }
    const f = Hyprland.focusedWorkspace
    root._seen = seen
    root.workspaces = spaces
    root.toplevels = tops
    if (!f) root.focused = null
    else if (!root.focused || root.focused.id !== f.id || root.focused.name !== f.name) root.focused = { id: f.id, name: f.name }
  }

  Connections {
    target: Hyprland
    function onFocusedWorkspaceChanged() { root.changed() }
  }
  Connections {
    target: Hyprland.workspaces
    function onValuesChanged() { root.changed() }
  }
  Connections {
    target: Hyprland.toplevels
    function onValuesChanged() { root.changed() }
  }

  Component.onCompleted: root.sync()
}
