import QtQuick
import Quickshell.Bluetooth
import qs.components

// Bluetooth icon; adapter off (or blocked): bluetooth-off in color.off.
// No adapter: the applet isn't shown.
// settings.simulate: { "on": false } draws that state (tests, screenshots).
AppletWidget {
  id: root

  readonly property var simulate: settings.simulate || null
  readonly property var adapter: Bluetooth.defaultAdapter
  hidden: simulate === null && adapter === null
  readonly property bool on: simulate ? simulate.on !== false : adapter !== null && adapter.enabled

  implicitWidth: icon.implicitWidth
  implicitHeight: icon.implicitHeight

  Icon {
    id: icon
    name: root.on ? "bluetooth" : "bluetooth-off"
    color: root.on ? root.theme.color.fg : root.theme.color.off
  }
}
