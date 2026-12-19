import QtQuick
import qs
import qs.components

// A key hint under the mode bar, on one line: the key in a box (alt-tab's key sizes), then
// what it does. layout.capture akane (44e): a filled key (color.surface, no border), the words
// starting with a capital (only drawn so), capture.hintSize / keySize.
Row {
  id: root

  readonly property bool akane: Theme.layout.capture === "akane"
  function shown(t) { return akane ? t.charAt(0).toUpperCase() + t.slice(1) : t }

  property string key: ""
  property string text: ""

  spacing: Theme.space.sm

  Rectangle {
    width: keyLabel.implicitWidth + 2 * Theme.alttab.keyPaddingX
    height: Theme.alttab.keyHeight
    color: root.akane ? Theme.color.surface : Theme.color.bgAlt
    border.width: root.akane ? 0 : Theme.alttab.keyBorder
    border.color: Theme.color.border

    Label {
      id: keyLabel
      anchors.centerIn: parent
      text: root.shown(root.key)
      font.pixelSize: Theme.capture.keySize
      color: root.akane ? Theme.color.item : Theme.color.fgSubtle
    }
  }

  Label {
    anchors.verticalCenter: parent.verticalCenter
    text: root.shown(root.text)
    font.pixelSize: Theme.capture.hintSize
    color: root.akane ? Theme.color.fgMuted : Theme.color.fgSubtle
  }
}
