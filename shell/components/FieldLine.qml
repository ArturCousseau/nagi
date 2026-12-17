import QtQuick
import qs

// The line under a password field (the lock screen's, the polkit window's), lock.keySize
// tall, size.textSmall, one line (elided). What it shows, first match wins:
//   text       a message in `color` (Caps Lock, a refusal, PAM's own words)
//   verifying  "verifying" with its dots lighting one by one (. → .. → ..., motion.ellipsis
//              ms a step), color.off; motion off: "verifying…", still
//   hint       "↵ <hint>", ↵ in a box (border color.border, text color.off)
//   nothing
Item {
  id: root

  property string text: ""
  property color color: Theme.color.off
  property bool verifying: false
  property string hint: ""

  implicitWidth: Theme.lock.fieldWidth
  implicitHeight: Theme.lock.keySize

  Timer {
    id: ellipsis
    property int step: 1
    running: root.verifying && root.text === "" && Theme.motion.enabled
    repeat: true
    interval: Math.max(50, Theme.motion.ellipsis)
    onRunningChanged: step = 1
    onTriggered: step = step % 3 + 1
  }

  Row {
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.space.xs
    visible: root.text === "" && !root.verifying && root.hint !== ""

    Rectangle {
      anchors.verticalCenter: parent.verticalCenter
      width: Theme.lock.keySize
      height: Theme.lock.keySize
      color: "transparent"
      radius: Theme.radius.chip
      border.width: Theme.lock.keyBorder
      border.color: Theme.color.border

      Label {
        anchors.centerIn: parent
        text: "↵"
        font.pixelSize: Theme.size.textSmall
        color: Theme.color.off
      }
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      text: root.hint
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.off
    }
  }

  Label {
    anchors.verticalCenter: parent.verticalCenter
    width: parent.width
    elide: Text.ElideRight
    textFormat: Text.PlainText
    visible: root.text !== "" || root.verifying
    font.pixelSize: Theme.size.textSmall
    text: root.text !== "" ? root.text
        : Theme.motion.enabled ? "verifying" + ".".repeat(ellipsis.step) : "verifying…"
    color: root.text !== "" ? root.color : Theme.color.off
  }
}
