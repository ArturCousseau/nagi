import QtQuick
import qs
import qs.components

// A one-line text field with a placeholder, no frame: the launcher's search and its action
// panel's.
TextInput {
  id: root

  property string placeholder: ""
  property color placeholderColor: Theme.color.off

  font.family: Theme.font.text
  font.weight: Theme.font.textWeight
  font.pixelSize: Theme.launcher.searchSize
  renderType: Theme.font.renderType
  color: Theme.color.fgStrong
  selectionColor: Theme.color.border
  selectedTextColor: Theme.color.fgStrong
  verticalAlignment: TextInput.AlignVCenter
  clip: true
  activeFocusOnPress: true

  cursorDelegate: Item {
    width: Theme.launcher.cursorWidth
    visible: root.activeFocus

    Rectangle {
      width: parent.width
      height: Theme.launcher.cursorHeight
      anchors.verticalCenter: parent.verticalCenter
      color: Theme.color.fgStrong
    }
  }

  Label {
    anchors.verticalCenter: parent.verticalCenter
    x: Theme.launcher.cursorWidth + Theme.space.xs
    width: parent.width - x
    elide: Text.ElideRight
    visible: root.text === ""
    text: root.placeholder
    font.pixelSize: root.font.pixelSize
    color: root.placeholderColor
  }
}
