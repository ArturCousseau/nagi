import QtQuick
import qs
import qs.components

// An info row's value: settings.controlSize item, right aligned, at most
// settings.controlWidth (elided); its command failing: "unavailable" in off.
Item {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  readonly property bool failed: !!entry && entry.error !== undefined

  implicitWidth: Math.min(text.implicitWidth, Theme.settings.controlWidth)
  implicitHeight: Theme.settings.controlHeight

  Label {
    id: text
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    width: root.implicitWidth
    horizontalAlignment: Text.AlignRight
    elide: Text.ElideRight
    text: root.failed ? "unavailable" : root.value === null ? "" : String(root.value)
    font.pixelSize: Theme.settings.controlSize
    color: root.failed ? Theme.color.off : Theme.color.item
  }
}
