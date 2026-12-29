import QtQuick
import qs

// A key hint under alt-tab's card and at the overview's foot: the key in a box (`border`)
// over what it does (both textSmall, fgSubtle). Sizes: alttab.keyHeight, keyPaddingX,
// keyBorder.
Column {
  id: root

  property string key: ""
  property string text: ""
  property bool onScrim: false   // written on the scrim (alt-tab), not on the theme's background

  spacing: Theme.space.xs

  Rectangle {
    width: keyLabel.implicitWidth + 2 * Theme.alttab.keyPaddingX
    height: Theme.alttab.keyHeight
    color: "transparent"
    border.width: Theme.alttab.keyBorder
    border.color: root.onScrim ? Theme.color.scrimBorder : Theme.color.border

    Label {
      id: keyLabel
      anchors.centerIn: parent
      text: root.key
      font.pixelSize: Theme.size.textSmall
      color: root.onScrim ? Theme.color.scrimHint : Theme.color.fgSubtle
    }
  }

  Label {
    text: root.text
    font.pixelSize: Theme.size.textSmall
    color: root.onScrim ? Theme.color.scrimHint : Theme.color.fgSubtle
  }
}
