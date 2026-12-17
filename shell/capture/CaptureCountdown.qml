import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs
import qs.components
import qs.services

// The delay's countdown (state in Capture): an OSD card (osd.* sizes and place: centred
// over the dock of the focused monitor) with the timer icon, "Capture in" / "Recording
// in", the seconds left (font.display) and an "esc" key hint. Overlay layer with the
// keyboard while it counts, so Esc reaches it: Esc or a click on the card cancels.
// Its last motion.captureHide ms it is drawn invisible, then unmapped: `nagi` waits for the
// layer (namespace nagi-capture-countdown) to be gone before it shoots.
PanelWindow {
  id: win

  screen: {
    const m = Hyprland.focusedMonitor
    return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
  }

  anchors.bottom: true
  margins.bottom: Theme.osd.marginBottom + (screen ? (ScreenInsets.bottoms[screen.name] || 0) : 0)
  implicitWidth: Theme.osd.width
  implicitHeight: Theme.osd.height
  exclusionMode: ExclusionMode.Normal
  exclusiveZone: 0
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.namespace: "nagi-capture-countdown"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
  color: "transparent"

  visible: Capture.countdown > 0

  readonly property real dpr: devicePixelRatio > 0 ? devicePixelRatio : 1
  function px(v) { return Math.round(v * dpr) / dpr }

  Rectangle {
    id: card
    anchors.fill: parent
    color: Theme.color.bgAlt
    radius: Theme.radius.panel
    opacity: Capture.countdownFading ? 0 : 1

    SurfaceBorder {}
    focus: true

    Keys.onEscapePressed: Capture.cancelCountdown()

    MouseArea {
      anchors.fill: parent
      cursorShape: Qt.PointingHandCursor
      onClicked: Capture.cancelCountdown()
    }

    Icon {
      id: icon
      x: Theme.osd.padding
      y: win.px((card.height - height) / 2)
      name: "timer"
      color: Theme.color.fg
    }

    Label {
      id: label
      x: win.px(icon.x + icon.width + Theme.space.lg)
      anchors.verticalCenter: parent.verticalCenter
      text: Capture.countdownKind === "record" ? "Recording in" : "Capture in"
      color: Theme.color.fg
    }

    Label {
      x: win.px(label.x + label.implicitWidth + Theme.space.sm)
      anchors.baseline: label.baseline
      text: Capture.countdown
      font.family: Theme.font.display
      font.weight: Theme.font.displayWeight
      font.pixelSize: Theme.osd.valueSize
      color: Theme.color.fg
    }

    CaptureHint {
      anchors.right: parent.right
      anchors.rightMargin: Theme.osd.padding
      anchors.verticalCenter: parent.verticalCenter
      key: "esc"
      text: "cancel"
    }
  }
}
