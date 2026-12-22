import QtQuick
import qs
import qs.components

// A row of the Displays page, as SettingsRow looks: the label (fgMuted) on the left, the
// control (the one child) on the right, at least settings.rowHeight tall. Hovered or its
// control focused: `hint` (the `nagi` line it would run) shows in the header.
Item {
  id: root

  property string label: ""
  property string hint: ""
  default property alias control: slot.data

  implicitHeight: Theme.settings.rowHeight

  function _hint(on) {
    if (on) SettingsState.hint = root.hint
    else if (SettingsState.hint === root.hint) SettingsState.hint = ""
  }

  HoverHandler {
    onHoveredChanged: root._hint(hovered)
  }

  Label {
    anchors.left: parent.left
    anchors.right: slot.left
    anchors.rightMargin: Theme.space.lg
    anchors.verticalCenter: parent.verticalCenter
    text: root.label
    elide: Text.ElideRight
    font.pixelSize: Theme.settings.rowSize
    color: Theme.color.label
  }

  Item {
    id: slot
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    width: childrenRect.width
    height: childrenRect.height
  }
}
