pragma Singleton
import QtQuick
import Quickshell
import qs

// `nagi monitor identify`: each monitor shows its number (the Displays page's, the order of
// `nagi monitor list`) for identify.duration ms. IdentifyWindow draws it, one per screen.
Singleton {
  id: root

  property var ports: []               // in list order; a port's number is its index + 1

  function show(list) {
    root.ports = String(list || "").split(/\s+/).filter(p => p !== "")
    hide.restart()
    console.info("identify: " + root.ports.join(" "))
  }

  function numberOf(port) {
    return root.ports.indexOf(port) + 1
  }

  Timer {
    id: hide
    interval: Theme.identify.duration
    onTriggered: root.ports = []
  }
}
