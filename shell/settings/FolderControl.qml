import QtQuick
import QtQuick.Dialogs
import Quickshell
import qs
import qs.components

// A folder row's control: the path in a text box (TextControl: empty = the default, which the
// row's detail shows) and "Choose…", the system's folder picker (the portal's, through the Qt
// platform theme). A picked folder is written at once, home as "~".
FocusScope {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  implicitWidth: field.implicitWidth + Theme.space.sm + choose.implicitWidth
  implicitHeight: Math.max(field.implicitHeight, choose.implicitHeight)

  readonly property string home: Quickshell.env("HOME")

  function pick(url) {
    let path = decodeURIComponent(String(url).replace(/^file:\/\//, ""))
    if (path === root.home) path = "~"
    else if (path.indexOf(root.home + "/") === 0) path = "~" + path.slice(root.home.length)
    SettingsState.set(root.row, path)
  }

  TextControl {
    id: field
    anchors.verticalCenter: parent.verticalCenter
    row: root.row
    value: root.value
    entry: root.entry
    focus: true
  }

  Button {
    id: choose
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    text: "Choose…"
    focused: activeFocus
    activeFocusOnTab: true
    onClicked: dialog.open()
    Keys.onSpacePressed: dialog.open()
    Keys.onReturnPressed: dialog.open()
    Keys.onEnterPressed: dialog.open()
  }

  FolderDialog {
    id: dialog
    title: root.row ? root.row.label : ""
    onAccepted: root.pick(selectedFolder)
  }
}
