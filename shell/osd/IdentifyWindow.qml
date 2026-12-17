import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.components

// One screen's number while `nagi monitor identify` shows (Identify): a square
// identify.size, color.bg (darker than the panels and the settings page under it), no border, centred on the screen; the number in font.display
// identify.numberSize, fg, the port under it (textSmall, off). Overlay layer, no keyboard
// focus, empty input region: it takes no clicks.
PanelWindow {
  id: win

  required property var modelData
  screen: modelData

  readonly property int number: Identify.numberOf(modelData.name)

  visible: number > 0
  implicitWidth: Theme.identify.size
  implicitHeight: Theme.identify.size
  exclusionMode: ExclusionMode.Ignore
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.namespace: "nagi-identify"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
  mask: Region {}
  color: "transparent"

  Rectangle {
    anchors.fill: parent
    color: Theme.color.bg
    radius: Theme.radius.panel

    Label {
      id: numberLabel
      anchors.centerIn: parent
      anchors.verticalCenterOffset: -port.implicitHeight / 2
      text: String(win.number)
      font.family: Theme.font.display
      font.pixelSize: Theme.identify.numberSize
      color: Theme.color.fg
    }

    Label {
      id: port
      anchors.horizontalCenter: parent.horizontalCenter
      anchors.top: numberLabel.bottom
      text: win.modelData.name
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.off
    }
  }
}
