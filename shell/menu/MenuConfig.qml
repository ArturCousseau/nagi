pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "../js/merge.js" as Merge
import "js/merge.js" as Tree

// The menu's tree as written: default/nagi/menu.json from the repo, a category for each
// extension it doesn't name, then <config>/menu.json over all of it, node by node by id
// (js/merge.js: fields override, `hidden`, `after`). <config> is Settings.configDir().
// Live: both files and the config folder are watched. Invalid JSON in the user file: a
// warning, the default tree. js/tree.js checks the nodes and adds the apps (Menu.qml).
Singleton {
  id: root

  readonly property string defaultPath: Quickshell.shellDir + "/../default/nagi/menu.json"
  readonly property string userDir: Settings.configDir()
  readonly property string userPath: userDir + "/menu.json"

  property var items: []

  Component.onCompleted: _merge()

  property var _warnedText: ({})
  function _parse(view, path, what) {
    const text = view.text()
    return Merge.parseObject(text, m => {
      if (root._warnedText[path] === text) return
      root._warnedText[path] = text
      console.warn("menu: invalid JSON in " + path + ": " + m + " (" + what + ")")
    })
  }

  function _merge() {
    // the extensions first, so a user entry for one finds it
    if (!MenuExtensions.scanned) return
    const base = root._parse(defaults, root.defaultPath, "an empty menu").items
    if (!Array.isArray(base)) console.warn("menu: " + root.defaultPath + " has no items list (an empty menu)")
    const user = root._parse(userFile, root.userPath, "ignored: the default menu").items
    const list = Tree.mergeTree(Tree.withExtensions(base, MenuExtensions.list), user,
                                m => console.warn("menu: " + root.userPath + ": " + m))
    if (JSON.stringify(list) !== JSON.stringify(root.items)) root.items = list
  }

  Connections {
    target: MenuExtensions
    function onListChanged() { Qt.callLater(root._merge) }
    function onScannedChanged() { Qt.callLater(root._merge) }
  }

  Timer {
    id: debounce
    interval: 150
    onTriggered: {
      defaults.reload()
      userFile.reload()
      Qt.callLater(root._merge)
    }
  }

  FileView {
    id: defaults
    path: root.defaultPath
    blockLoading: true
    watchChanges: true
    printErrors: false
    onLoaded: Qt.callLater(root._merge)
    onLoadFailed: error => {
      console.warn("menu: can't read " + root.defaultPath + " (" + FileViewError.toString(error) + ")")
      Qt.callLater(root._merge)
    }
    onFileChanged: debounce.restart()
  }

  // missing is fine (the default tree)
  FileView {
    id: userFile
    path: root.userPath
    blockLoading: true
    watchChanges: true
    printErrors: false
    onLoaded: Qt.callLater(root._merge)
    onLoadFailed: Qt.callLater(root._merge)
    onFileChanged: debounce.restart()
  }

  // the user file may not exist yet: watch its folder to see it appear
  FileView {
    path: root.userDir
    watchChanges: true
    printErrors: false
    onFileChanged: debounce.restart()
  }
}
