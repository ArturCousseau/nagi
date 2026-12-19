import QtQuick
import qs

// A row of key caps: ["Ctrl", "K"].
Row {
  id: root

  property var keys: []

  spacing: Theme.launcher.keySpacing

  Repeater {
    model: root.keys
    LauncherKeycap {
      required property string modelData
      text: modelData
    }
  }
}
