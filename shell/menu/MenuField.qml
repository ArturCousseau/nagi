import QtQuick
import qs
import qs.components

// A one-line text field with a placeholder, no frame: the search and the action panel's.
TextInput {
  id: root

  property string placeholder: ""

  font.family: Theme.font.text
  font.weight: Theme.font.textWeight
  font.pixelSize: Theme.size.text
  renderType: Theme.font.renderType
  color: Theme.color.fg
  selectionColor: Theme.color.border
  selectedTextColor: Theme.color.fg
  verticalAlignment: TextInput.AlignVCenter
  clip: true
  activeFocusOnPress: true

  // TextInput sizes and places the delegate as its text line: the bar sits in its middle
  cursorDelegate: Item {
    width: Theme.menu.cursorWidth
    visible: root.activeFocus

    Rectangle {
      width: parent.width
      height: Theme.menu.cursorHeight
      anchors.verticalCenter: parent.verticalCenter
      color: Theme.color.fg
    }
  }

  Label {
    anchors.verticalCenter: parent.verticalCenter
    x: Theme.menu.cursorWidth + Theme.space.xs
    width: parent.width - x
    elide: Text.ElideRight
    visible: root.text === ""
    text: root.placeholder
    font.pixelSize: root.font.pixelSize
    color: Theme.color.offMuted
  }
}
