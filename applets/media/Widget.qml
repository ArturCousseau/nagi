import QtQuick
import qs.components

// Removable media: the drive icon, on the bar only while there is a removable volume.
// data: `nagi media watch`
AppletWidget {
  id: root

  hidden: backendData === null || backendData.volumes.length === 0
  implicitWidth: icon.implicitWidth
  implicitHeight: icon.implicitHeight

  Icon {
    id: icon
    name: "usb"
    color: root.theme.color.fg
  }
}
