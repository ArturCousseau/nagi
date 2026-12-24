import QtQuick
import QtQuick.Dialogs
import Quickshell
import qs
import qs.components

// A folder row's control: "Change…", the system's folder picker (the portal's, through the Qt
// platform theme). A picked folder is written at once, home as "~". The path is the row's
// detail (SettingsRow), with a warning while the folder isn't there.
SettingsButton {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  readonly property string home: Quickshell.env("HOME")

  function pick(url) {
    let path = decodeURIComponent(String(url).replace(/^file:\/\//, ""))
    if (path === root.home) path = "~"
    else if (path.indexOf(root.home + "/") === 0) path = "~" + path.slice(root.home.length)
    SettingsState.set(root.row, path)
  }

  tab: true
  text: "Change…"
  onClicked: dialog.open()

  FolderDialog {
    id: dialog
    title: root.row ? root.row.label : ""
    onAccepted: root.pick(selectedFolder)
  }
}
