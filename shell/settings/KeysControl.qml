import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// A keys row's control, read only: the key caps of the binds in use (the launcher's, KeyCaps),
// one group per bind. None: "Not bound" (off).
Item {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  readonly property var binds: Nav.capsOf(root.value)

  implicitWidth: line.implicitWidth
  implicitHeight: Theme.settings.controlHeight

  Row {
    id: line
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.settings.keysGap

    Repeater {
      model: root.binds
      KeyCaps {
        required property var modelData
        keys: modelData
      }
    }

    Label {
      visible: root.binds.length === 0
      text: "Not bound"
      font.pixelSize: Theme.settings.controlSize
      color: Theme.color.off
    }
  }
}
