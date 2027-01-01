import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs.services

// After a click on a notification that leads to an app, the second click of a double one would land on
// what was under the card or the panel (another window, the next card) and take the focus there. For
// the system's double click interval this invisible layer, over the screen of the click, takes it.
PanelWindow {
  id: win

  property bool held: false

  Connections {
    target: Notifications
    function onOpenedByClick() {
      const m = Hyprland.focusedMonitor
      win.screen = Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
      win.held = true
      hold.restart()
    }
  }
  Timer {
    id: hold
    interval: Application.styleHints.mouseDoubleClickInterval
    onTriggered: win.held = false
  }

  visible: held
  anchors { top: true; bottom: true; left: true; right: true }
  exclusionMode: ExclusionMode.Ignore
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.namespace: "nagi-click-guard"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
  color: "transparent"

  MouseArea {
    anchors.fill: parent
    acceptedButtons: Qt.AllButtons
  }
}
