import QtQuick
import qs
import qs.components

// A link row's control: › (off; fg when focused). The row is clickable as a whole
// (SettingsRow); Space, Enter or → follow it from the keyboard.
Item {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  implicitWidth: Theme.size.icon
  implicitHeight: Theme.settings.controlHeight
  activeFocusOnTab: true
  Keys.onSpacePressed: SettingsState.activate(root.row)
  Keys.onReturnPressed: SettingsState.activate(root.row)
  Keys.onEnterPressed: SettingsState.activate(root.row)
  Keys.onRightPressed: SettingsState.activate(root.row)

  Icon {
    anchors.centerIn: parent
    name: "chevron-right"
    color: root.activeFocus ? Theme.color.fgStrong : Theme.color.off
  }

  FocusRing { shown: root.activeFocus }
}
