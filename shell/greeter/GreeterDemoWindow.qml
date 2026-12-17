import QtQuick
import Quickshell
import qs
import qs.greeter

// The demo in an ordinary window (NAGI_GREETER_WINDOWED=1: greeter_check offscreen,
// where there is no layer shell; `nagi greeter demo --window`): GreeterScreen at the
// screen's size, the first screen only (greeter.qml).
FloatingWindow {
  id: root

  property var modelData

  screen: modelData
  title: "Nagi greeter (demo)"
  implicitWidth: modelData ? modelData.width : 0
  implicitHeight: modelData ? modelData.height : 0
  color: Theme.color.bg

  GreeterScreen {
    anchors.fill: parent
    focus: true
    modelData: root.modelData
  }
}
