// The greeter: a shell of its own, next to the session's (`quickshell -p shell/greeter.qml`,
// docs/agents/greeter.md). The file is here, not in greeter/, so that `import qs` is the
// same folder as the shell's: Theme, fonts and components are shared. It runs as the
// `greeter` user: nothing here reads ~/.config (no Settings).
// NAGI_GREETER_DEMO=1: a pretend greetd (`nagi greeter demo`). With it,
// NAGI_GREETER_WINDOWED=1: one ordinary window instead of a layer per screen (offscreen,
// greeter_check: no layer shell there). The window's file is loaded by name: a file that
// names PanelWindow doesn't even compile without a compositor.
import QtQuick
import Quickshell
import qs
import qs.greeter

ShellRoot {
  id: root

  // held here, with a parent: a component Qt.createComponent returns belongs to JS, and the
  // garbage collector took it while Variants still used it; the next screen plugged in
  // crashed the greeter (task 41b, SIGSEGV in QQmlComponent::errorString)
  property var screenComponent: Qt.createComponent(Greeter.windowed ? "greeter/GreeterDemoWindow.qml" : "greeter/GreeterWindow.qml",
                                                   Component.PreferSynchronous, root)

  Variants {
    model: Greeter.windowed ? Quickshell.screens.slice(0, 1) : Quickshell.screens
    delegate: root.screenComponent
  }
}
