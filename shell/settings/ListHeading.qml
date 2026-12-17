import QtQuick
import qs
import qs.components

// The small label above a list of the Network page ("known", "available": size.textSmall,
// off, lowercase) and, at the right while `busy`, "↻ <busyText>" (the ↻ turns once per
// settings.spin ms when motion is on). settings.listLabelHeight tall, the text at the bottom.
Item {
  id: root

  property string text: ""
  property string busyText: ""
  property bool busy: false

  implicitHeight: Theme.settings.listLabelHeight

  Label {
    anchors.left: parent.left
    anchors.bottom: parent.bottom
    text: root.text
    font.pixelSize: Theme.size.textSmall
    color: Theme.color.off
  }

  Spinner {
    anchors.right: parent.right
    anchors.bottom: parent.bottom
    visible: root.busy
    text: root.busyText
  }
}
