import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services

// After a click on a notification that leads to an app, the second click of a double one would land on
// what was under the card or the panel (another window, the next card) and take the focus there; or, with
// the pointer taken to another monitor, inside the app. For the system's double click interval this
// invisible layer, one on every screen, takes it.
Scope {
  id: root

  property bool held: false

  Connections {
    target: Notifications
    function onOpenedByClick() {
      root.held = true
      hold.restart()
    }
  }
  Timer {
    id: hold
    interval: Application.styleHints.mouseDoubleClickInterval
    onTriggered: root.held = false
  }

  Variants {
    model: Quickshell.screens

    PanelWindow {
      required property var modelData
      screen: modelData
      visible: root.held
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
  }
}
