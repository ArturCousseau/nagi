import QtQuick
import qs.components

// Tailscale: the dots when up; down: the slash in color.off. data: `nagi tailscale status`
AppletWidget {
  id: root

  readonly property bool up: backendData !== null && backendData.up === true

  hidden: backendData === null
  implicitWidth: icon.implicitWidth
  implicitHeight: icon.implicitHeight

  Icon {
    id: icon
    name: root.up ? "tailscale" : "tailscale-off"
    color: root.up ? root.theme.color.fg : root.theme.color.off
  }
}
