import QtQuick
import Quickshell
import qs.applets

// One applet slot in a bar section: an AppletSlot fed by a bar.json entry.
AppletSlot {
  required property var modelData
  required property var barScreen

  appletId: modelData.id
  barSettings: modelData.settings
  screen: barScreen
  generation: BarConfig.generation
  anchors.verticalCenter: parent ? parent.verticalCenter : undefined
}
