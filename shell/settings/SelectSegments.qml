import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// A select with few short options (Nav.selectStyle "segments"), as the canvas' Scale row:
// the options side by side (font.display, settings.segmentSize, fgMuted; hover fg), the
// chosen one fg with the stamp square after it. Click picks; ←→ move the choice.
Item {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined
  // a page's own view (Displays) picks through this instead of `nagi settings set`
  property var pick: null

  function choose(v) {
    if (root.pick) root.pick(v)
    else SettingsState.set(root.row, v)
  }

  implicitWidth: line.implicitWidth
  implicitHeight: Theme.settings.controlHeight
  activeFocusOnTab: true
  Keys.onLeftPressed: root.choose(Nav.cycleOption(root.row, root.value, -1))
  Keys.onRightPressed: root.choose(Nav.cycleOption(root.row, root.value, 1))

  Row {
    id: line
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.settings.segmentGap

    Repeater {
      model: root.row ? root.row.options : []
      Item {
        id: option
        required property var modelData
        readonly property bool chosen: String(modelData.value) === String(root.value)
        implicitWidth: text.implicitWidth + (chosen ? Theme.settings.segmentMarkGap + Theme.settings.markSize : 0)
        implicitHeight: Theme.settings.controlHeight

        Label {
          id: text
          anchors.verticalCenter: parent.verticalCenter
          text: option.modelData.label
          font.family: Theme.font.display
          font.pixelSize: Theme.settings.segmentSize
          color: option.chosen || area.containsMouse ? Theme.color.fg : Theme.color.fgMuted
        }

        Rectangle {
          visible: option.chosen
          anchors.left: text.right
          anchors.leftMargin: Theme.settings.segmentMarkGap
          anchors.verticalCenter: parent.verticalCenter
          width: Theme.settings.markSize
          height: Theme.settings.markSize
          color: Theme.color.active
        }

        MouseArea {
          id: area
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: {
            root.forceActiveFocus()
            root.choose(String(option.modelData.value))
          }
        }
      }
    }
  }

  FocusRing { shown: root.activeFocus }
}
