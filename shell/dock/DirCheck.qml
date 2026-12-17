import QtQuick
import Quickshell
import Quickshell.Io

// Whether a folder exists (`test -d`), checked again when the folder or its parent changes
// (the trash's files/ appears with the first deleted file). FolderListModel lists the
// shell's current folder for a path that doesn't exist, so the dock asks this first.
Scope {
  id: root

  property string path: ""
  property bool exists: false
  property bool _again: false

  onPathChanged: check()
  Component.onCompleted: check()

  function check() {
    if (root.path === "") {
      root.exists = false
      return
    }
    if (proc.running) {
      root._again = true
      return
    }
    proc.command = ["test", "-d", root.path]
    proc.running = true
  }

  Process {
    id: proc
    onExited: code => {
      root.exists = code === 0
      if (root._again) {
        root._again = false
        root.check()
      }
    }
  }

  FileView {
    path: root.path === "" ? "" : (root.path.replace(/\/[^\/]*$/, "") || "/")
    watchChanges: true
    printErrors: false
    onFileChanged: root.check()
  }

  FileView {
    path: root.path
    watchChanges: true
    printErrors: false
    onFileChanged: root.check()
  }
}
