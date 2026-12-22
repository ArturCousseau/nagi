import QtQuick
import qs
import qs.components

// A button row's control: the panels' outline Button, labelled with the row's
// buttonLabel, else its confirm button ("Clear"), else "Run". A row with `confirm` asks in the Nagi dialog first
// (SettingsState.activate). Space or Enter press it.
Item {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight
  activeFocusOnTab: true
  Keys.onSpacePressed: SettingsState.activate(root.row)
  Keys.onReturnPressed: SettingsState.activate(root.row)
  Keys.onEnterPressed: SettingsState.activate(root.row)

  SettingsButton {
    id: button
    text: !root.row ? "Run"
      : root.row.buttonLabel ? root.row.buttonLabel
      : root.row.confirm ? root.row.confirm.button : "Run"
    // the focus ring only comes with the keyboard (Tab): a click doesn't take focus
    focused: root.activeFocus
    onClicked: SettingsState.activate(root.row)
  }
}
