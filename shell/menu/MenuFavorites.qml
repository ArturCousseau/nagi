pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "js/favorites.js" as Favorites

// The menu's favorites, kept in $NAGI_STATE_DIR (default ${XDG_STATE_HOME:-~/.local/state}/nagi)
// as menu.json (js/favorites.js), written atomically on every change and watched. Missing:
// none. Broken: a warning, none (the file is only rewritten by the next change).
Singleton {
  id: root

  readonly property string stateDir: {
    const own = Quickshell.env("NAGI_STATE_DIR")
    if (own) return own
    const xdg = Quickshell.env("XDG_STATE_HOME")
    return (xdg ? xdg : Quickshell.env("HOME") + "/.local/state") + "/nagi"
  }
  readonly property string path: stateDir + "/menu.json"

  property var list: []

  Component.onCompleted: {
    mkdir.running = true
    _read()
  }

  function has(id) {
    return root.list.indexOf(id) >= 0
  }

  // op: "add" | "remove". true when the list changed
  function apply(op, id) {
    const r = Favorites.apply(root.list, op, id)
    if (!r.changed) return false
    root.list = r.list
    file.setText(Favorites.serialize(r.list))
    console.info("menu: favorite " + op + " " + id)
    return true
  }

  function _read() {
    const v = Favorites.parse(file.text(), m => console.warn("menu: " + root.path + " is broken (" + m + "): no favorites"))
    if (JSON.stringify(v) !== JSON.stringify(root.list)) root.list = v
  }

  Process {
    id: mkdir
    command: ["mkdir", "-p", root.stateDir]
  }

  FileView {
    id: file
    path: root.path
    blockLoading: true
    blockWrites: true
    atomicWrites: true
    watchChanges: true
    printErrors: false
    onLoaded: root._read()
    onFileChanged: reload()
    onSaveFailed: error => console.warn("menu: could not write " + root.path + " (" + FileViewError.toString(error) + ")")
  }
}
