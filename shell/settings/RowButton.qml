import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// A button row's control: the panels' outline Button, labelled with the row's
// buttonLabel, else its confirm button ("Clear"), else "Run". A row with `confirm` asks in the Nagi dialog first
// (SettingsState.activate). Space or Enter press it. A row whose `count` is 0 (Nav.isIdle)
// has nothing to act on: the button is dimmed and does nothing.
Item {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight
  readonly property bool idle: Nav.isIdle(row, entry)
  function press() {
    if (!root.idle) SettingsState.activate(root.row)
  }
  activeFocusOnTab: !idle || activeFocus    // the focus stays when it empties under it
  Keys.onSpacePressed: root.press()
  Keys.onReturnPressed: root.press()
  Keys.onEnterPressed: root.press()

  SettingsButton {
    id: button
    text: !root.row ? "Run"
      : root.row.buttonLabel ? root.row.buttonLabel
      : root.row.confirm ? root.row.confirm.button : "Run"
    // the focus ring only comes with the keyboard (Tab): a click doesn't take focus
    focused: root.activeFocus
    enabled: !root.idle
    onClicked: root.press()
  }
}
