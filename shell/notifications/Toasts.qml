import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs
import qs.applets
import qs.components
import qs.services

// The toast stack: top right of the focused monitor, notification.gap under the bar and
// from the right edge. Overlay layer, never takes keyboard focus; clicks only on the cards.
// Up to notification.maxVisible cards, newest on top (Notifications.toastModel), then a
// "+N" row while N more wait in the queue; a click on it opens the bell's panel. Cards fade
// in and out over motion.toast and the others slide into place; with motion off, no
// animation.
PanelWindow {
  id: win

  screen: {
    const m = Hyprland.focusedMonitor
    return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
  }

  anchors.top: true
  anchors.right: true
  // notification.halo: room round the stack for a critical card's glow (Akane); the window is
  // that much larger on every side and the stack keeps its place on the screen
  readonly property int halo: Theme.layout.feedback === "akane" ? Theme.notification.halo : 0
  margins.top: Theme.notification.gap - halo
  margins.right: Theme.notification.gap - halo
  // Normal: placed under the bar's exclusive zone, reserves nothing itself
  exclusionMode: ExclusionMode.Normal
  implicitWidth: Theme.notification.width + 2 * halo
  implicitHeight: Math.max(1, stack.implicitHeight) + 2 * halo
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.namespace: "nagi-notifications"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
  mask: Region { item: stack }
  color: "transparent"

  visible: (Notifications.toastModel.count > 0 || removeTransition.running) && scaleFix.shown

  // mapped again when the monitor's scale changes
  ScaleFix {
    id: scaleFix
    window: win
    name: "toasts"
  }

  // relative times ("now", "N min") tick while the stack shows
  property real now: Date.now()
  Timer {
    interval: 30000
    repeat: true
    running: win.visible
    triggeredOnStart: true
    onTriggered: win.now = Date.now()
  }

  readonly property Transition addTransition: Transition {
    NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Theme.motion.toast; easing.type: Easing.OutQuad }
  }
  readonly property Transition removeTransition: Transition {
    NumberAnimation { property: "opacity"; to: 0; duration: Theme.motion.toast; easing.type: Easing.InQuad }
  }
  // also ends a fade-in that a newer card interrupted (it would stay half transparent)
  readonly property Transition displacedTransition: Transition {
    NumberAnimation { property: "y"; duration: Theme.motion.toast; easing.type: Easing.InOutQuad }
    NumberAnimation { property: "opacity"; to: 1; duration: Theme.motion.toast; easing.type: Easing.OutQuad }
  }

  Column {
    id: stack
    x: win.halo
    y: win.halo
    width: Theme.notification.width
    spacing: Theme.notification.gap

    ListView {
      id: list
      width: parent.width
      height: contentHeight
      interactive: false
      spacing: Theme.notification.gap
      model: Notifications.toastModel
      add: Theme.motion.enabled ? win.addTransition : null
      remove: Theme.motion.enabled ? win.removeTransition : null
      displaced: Theme.motion.enabled ? win.displacedTransition : null

      delegate: Toast {
        now: win.now
      }
    }

    // N more waiting
    Rectangle {
      visible: Notifications.queue.length > 0
      width: parent.width
      height: Theme.notification.moreHeight
      color: Theme.color.bgAlt
      radius: Theme.radius.panel

      SurfaceBorder {}

      Label {
        x: Theme.notification.padding
        anchors.verticalCenter: parent.verticalCenter
        text: "+" + Notifications.queue.length
        font.family: Theme.font.display
        font.weight: Theme.font.displayWeight
        color: Theme.color.fgMuted
      }

      MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onClicked: {
          const err = Panels.open("notifications", "")
          if (err !== "") console.warn("notifications: +N: " + err)
        }
      }
    }
  }
}
