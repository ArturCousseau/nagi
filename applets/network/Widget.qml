import QtQuick
import Quickshell.Networking
import qs.components

// Network state (Quickshell.Networking, NetworkManager backend):
//   wired connected          → ethernet icon (fg)
//   Wi-Fi connected          → wifi (fg)
//   Wi-Fi on, not connected  → wifi (color.off)
//   Wi-Fi off                → wifi-off (color.off)
//   captive portal           → icon in color.warning + "login" (size.textSmall)
// settings.muted: true → the connected states in color.fgMuted instead of color.fg (lock screen)
// settings.simulate: { "state": "connected" | "disconnected" | "off" | "wired" | "portal" }
// draws that state (tests, screenshots).
AppletWidget {
  id: root

  readonly property string simulate: settings.simulate && settings.simulate.state ? settings.simulate.state : ""
  readonly property var devices: Networking.devices ? Networking.devices.values : []
  readonly property bool wired: simulate !== "" ? simulate === "wired"
                              : devices.some(d => d.type === DeviceType.Wired && d.connected)
  // no Wi-Fi card: the cable's icon, dimmed while nothing is plugged in
  readonly property bool card: simulate !== "" || devices.some(d => d.type === DeviceType.Wifi)
  readonly property bool wifiConnected: simulate !== "" ? simulate === "connected" || simulate === "portal"
                                      : devices.some(d => d.type === DeviceType.Wifi && d.connected)
  readonly property bool wifiOn: simulate !== "" ? simulate !== "off" : Networking.wifiEnabled
  readonly property bool portal: simulate !== "" ? simulate === "portal"
                               : Networking.connectivity === NetworkConnectivity.Portal
  hidden: simulate === "" && Networking.backend === NetworkBackendType.None

  readonly property string icon: wired || !card ? "ethernet" : !wifiOn ? "wifi-off" : "wifi"
  readonly property color tint: portal ? theme.color.warning
                              : (wired || wifiConnected) ? (settings.muted === true ? theme.color.fgMuted : theme.color.fg)
                              : theme.color.off

  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: root.theme.bar.iconGap

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: root.icon
      color: root.tint
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: root.portal
      text: "login"
      font.family: root.theme.font.text
      font.weight: root.theme.font.textWeight
      font.pixelSize: root.theme.size.textSmall
      color: root.theme.color.warning
    }
  }
}
