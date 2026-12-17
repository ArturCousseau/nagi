import QtQuick
import qs.components

// LocalSend: the paper plane, color.off while the app isn't running (nothing can be
// received). data: `nagi localsend status`
AppletWidget {
  id: root

  hidden: backendData === null
  implicitWidth: icon.implicitWidth
  implicitHeight: icon.implicitHeight

  Icon {
    id: icon
    name: "send"
    color: root.backendData !== null && root.backendData.running ? root.theme.color.fg : root.theme.color.off
  }
}
