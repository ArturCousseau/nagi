import QtQuick
import qs
import qs.components

// A key hint under the mode bar, on one line: the key in a box (alt-tab's key sizes), then
// what it does.
Row {
  id: root

  property string key: ""
  property string text: ""

  spacing: Theme.space.sm

  Rectangle {
    width: keyLabel.implicitWidth + 2 * Theme.alttab.keyPaddingX
    height: Theme.alttab.keyHeight
    color: Theme.color.bgAlt
    border.width: Theme.alttab.keyBorder
    border.color: Theme.color.border

    Label {
      id: keyLabel
      anchors.centerIn: parent
      text: root.key
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.fgSubtle
    }
  }

  Label {
    anchors.verticalCenter: parent.verticalCenter
    text: root.text
    font.pixelSize: Theme.size.textSmall
    color: Theme.color.fgSubtle
  }
}
