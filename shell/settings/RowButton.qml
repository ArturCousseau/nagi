import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// A button row's control: the panels' outline Button, labelled with the row's
// buttonLabel, else its confirm button ("Clear"), else "Run". A row with `confirm` asks in the Nagi dialog first
// (SettingsState.activate). Space or Enter press it. A row whose `count` is 0 (Nav.isIdle)
// has nothing to act on: the button is dimmed and does nothing. A row with `prompt` has a text
// box before it: what is written there is the command's {value} (empty: dimmed); Enter in it
// presses the button, and the box is emptied.
FocusScope {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  readonly property var prompt: row && row.prompt ? row.prompt : null
  readonly property string typed: box.item ? box.item.text.trim() : ""
  readonly property bool idle: Nav.isIdle(row, entry) || (prompt !== null && typed === "")

  implicitWidth: button.implicitWidth + (prompt ? Theme.settings.promptWidth + Theme.space.sm : 0)
  implicitHeight: prompt ? Math.max(Theme.settings.controlHeight, button.implicitHeight) : button.implicitHeight

  function press() {
    if (root.idle) return
    SettingsState.activate(root.row, root.typed)
    if (box.item) box.item.text = ""
  }

  Loader {
    id: box
    active: root.prompt !== null
    focus: active
    anchors.verticalCenter: parent.verticalCenter
    width: Theme.settings.promptWidth
    sourceComponent: EntryBox {
      focus: true
      placeholder: root.prompt.placeholder
      maxLength: root.prompt.maxLength || 32767
      onAccepted: root.press()
    }
  }

  SettingsButton {
    id: button
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    text: !root.row ? "Run"
      : root.row.buttonLabel ? root.row.buttonLabel
      : root.row.confirm ? root.row.confirm.button : "Run"
    focus: root.prompt === null
    // the focus ring only comes with the keyboard (Tab): a click doesn't take focus
    tab: !root.idle || activeFocus    // the focus stays when it empties under it
    dim: root.idle
    onClicked: root.press()
  }
}
