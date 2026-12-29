import QtQuick
import qs
import qs.components

// "↻ searching…": the refresh icon at size.textSmall, turning once per settings.spin ms
// while visible and motion is on, then the text (size.textSmall, off). The Network and
// Bluetooth pages, at the right of a list's label or title.
Row {
  id: root

  property string text: ""

  spacing: Theme.space.xs

  Icon {
    id: icon
    anchors.verticalCenter: parent.verticalCenter
    name: "refresh"
    size: Theme.size.textSmall
    color: Theme.color.off

    // not an Animator: starting one held the shell for some 0.3 s
    RotationAnimation on rotation {
      running: root.visible && Theme.motion.enabled
      from: 0
      to: 360
      duration: Theme.settings.spin
      loops: Animation.Infinite
      onRunningChanged: if (!running) icon.rotation = 0
    }
  }

  Label {
    anchors.verticalCenter: parent.verticalCenter
    text: root.text
    font.pixelSize: Theme.size.textSmall
    color: Theme.color.off
  }
}
