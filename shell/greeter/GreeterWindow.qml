import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.greeter

// One screen of the greeter: a layer over everything, GreeterScreen in it. Only the shell
// around it: a PanelWindow can't be created, or even compiled, without a Wayland
// compositor, so greeter_check (install/greeter-files.sh) runs GreeterScreen in
// GreeterDemoWindow and only compiles this file.
PanelWindow {
  id: root

  property var modelData

  screen: modelData
  anchors { top: true; bottom: true; left: true; right: true }
  exclusionMode: ExclusionMode.Ignore
  color: Theme.color.bg

  WlrLayershell.namespace: "nagi-greeter"
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.keyboardFocus: content.keyboard ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None

  GreeterScreen {
    id: content
    anchors.fill: parent
    focus: true
    modelData: root.modelData
  }
}
