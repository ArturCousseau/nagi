import QtQuick
import qs

// One workspace on the bar: its label in a size.chip square (wider for a longer custom
// label, up to workspace.labelMaxWidth, then elided). `stamped`: the stamp square (the
// focused one). `lit`: a surfaceAlt square (on another screen, in the list layout).
// `urgent`: the label in the danger color, blinking twice when it turns so. A click is
// `clicked`; with `passClicks` it goes through to what is under (the applet slot, which
// opens the panel).
Item {
  id: chip

  property string text: ""
  property color textColor: Theme.color.fgSubtle
  property bool stamped: false
  property bool lit: false
  property bool urgent: false
  property bool passClicks: false
  signal clicked()

  property bool blinkOff: false

  implicitWidth: Math.max(Theme.size.chip, label.width + 2 * Theme.space.xs)
  implicitHeight: Theme.size.chip
  width: implicitWidth
  height: implicitHeight

  Rectangle {
    anchors.fill: parent
    radius: Theme.radius.chip
    visible: chip.stamped || chip.lit
    color: chip.stamped ? Theme.color.active : Theme.color.surfaceAlt
  }

  Label {
    id: label
    anchors.centerIn: parent
    width: Math.min(implicitWidth, Theme.workspace.labelMaxWidth)
    elide: Text.ElideRight
    text: chip.text
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: Theme.size.text
    color: chip.stamped ? Theme.color.activeFg : chip.urgent ? Theme.color.danger : chip.textColor
    opacity: chip.blinkOff ? 0 : 1
  }

  onUrgentChanged: {
    if (urgent && Theme.motion.enabled) blink.restart()
    else if (!urgent) {
      blink.stop()
      blinkOff = false
    }
  }

  // appears, then blinks twice: on, off, on, off, on (stays red)
  SequentialAnimation {
    id: blink
    loops: 2
    PauseAnimation { duration: Theme.motion.blink }
    PropertyAction { target: chip; property: "blinkOff"; value: true }
    PauseAnimation { duration: Theme.motion.blink }
    PropertyAction { target: chip; property: "blinkOff"; value: false }
  }

  MouseArea {
    anchors.fill: parent
    cursorShape: Qt.PointingHandCursor
    onPressed: mouse => mouse.accepted = !chip.passClicks
    onClicked: chip.clicked()
  }
}
