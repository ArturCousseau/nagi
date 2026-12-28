import QtQuick
import qs.components
import qs.services

// Bluetooth icon; adapter off (or blocked): bluetooth-off in color.off.
// No adapter: the applet isn't shown. The state is services/BluetoothPower, as the panel's and the OSD's.
// settings.simulate: { "on": false } draws that state (tests, screenshots).
AppletWidget {
  id: root

  readonly property var simulate: settings.simulate || null
  hidden: simulate === null && !BluetoothPower.present
  readonly property bool on: simulate ? simulate.on !== false : BluetoothPower.on

  implicitWidth: icon.implicitWidth
  implicitHeight: icon.implicitHeight

  Icon {
    id: icon
    name: root.on ? "bluetooth" : "bluetooth-off"
    color: root.on ? root.theme.color.fg : root.theme.color.off
  }
}
