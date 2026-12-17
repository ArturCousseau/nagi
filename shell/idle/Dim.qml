pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.components

// The idle dim (Idle.dimmed): color.scrim at idle.dimOpacity over every monitor, the bar
// included (overlay layer). Never takes input: the pointer and keys go through to what is
// under it, and the activity itself takes it away. Fades in and out over motion.idleDim
// (none when motion.enabled is false). The real backlight is not touched.
Scope {
  Variants {
    model: Quickshell.screens

    PanelWindow {
      id: win
      required property var modelData

      screen: modelData
      visible: shade.opacity > 0 && scaleFix.shown

      // mapped again when the monitor's scale changes
      ScaleFix {
        id: scaleFix
        window: win
        name: "dim"
      }
      anchors { top: true; bottom: true; left: true; right: true }
      exclusionMode: ExclusionMode.Ignore
      WlrLayershell.layer: WlrLayer.Overlay
      WlrLayershell.namespace: "nagi-idle-dim"
      WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
      color: "transparent"
      // an empty input region: clicks and motion reach the windows below
      mask: Region {}

      Rectangle {
        id: shade
        anchors.fill: parent
        color: Theme.color.scrim
        opacity: Idle.dimmed ? Theme.idle.dimOpacity : 0

        Behavior on opacity {
          enabled: Theme.motion.enabled
          NumberAnimation { duration: Theme.motion.idleDim; easing.type: Easing.OutCubic }
        }
      }
    }
  }
}
