import QtQuick
import qs
import qs.components

// An icon button of a list item (× forget, pair): size.icon square, Tab reaches it, Space or
// Enter press it. `line`: its `nagi` line in the header while hovered or focused; `back`:
// the line shown again after it (the item's).
Item {
  id: root

  property string icon
  property bool destructive: false
  property string line: ""
  property string back: ""
  signal clicked()

  implicitWidth: Theme.size.icon
  implicitHeight: Theme.size.icon
  activeFocusOnTab: visible
  Keys.onSpacePressed: root.clicked()
  Keys.onReturnPressed: root.clicked()
  Keys.onEnterPressed: root.clicked()
  onActiveFocusChanged: SettingsState.hint = activeFocus ? root.line : root.back

  HoverHandler {
    onHoveredChanged: SettingsState.hint = hovered ? root.line : root.back
  }

  IconButton {
    icon: root.icon
    destructive: root.destructive
    onClicked: root.clicked()
  }

  FocusRing { shown: root.activeFocus }
}
