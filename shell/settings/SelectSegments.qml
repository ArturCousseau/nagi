import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// A select with few short options (Nav.selectStyle "segments"): the options side by side
// (settings.segmentSize, fgMuted; hover and the chosen one fgStrong). layout.settings plain: in
// an outlined box, the chosen one on color.surfaceAlt; akane: apart, the stamp after the
// chosen one. Click picks; ←→ move the choice.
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

  readonly property bool akane: Theme.layout.settings === "akane"
  readonly property real edge: akane ? 0 : Theme.button.border

  implicitWidth: line.implicitWidth + 2 * edge
  implicitHeight: Theme.settings.controlHeight
  activeFocusOnTab: true
  Keys.onLeftPressed: root.choose(Nav.cycleOption(root.row, root.value, -1))
  Keys.onRightPressed: root.choose(Nav.cycleOption(root.row, root.value, 1))

  Rectangle {
    anchors.fill: parent
    visible: !root.akane
    color: "transparent"
    radius: Theme.radius.chip
    border.width: Theme.button.border
    border.color: Theme.color.border
  }

  Row {
    id: line
    x: root.edge
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.settings.segmentGap

    Repeater {
      model: root.row ? root.row.options : []
      Item {
        id: option
        required property var modelData
        readonly property bool chosen: String(modelData.value) === String(root.value)
        implicitWidth: text.implicitWidth + 2 * Theme.settings.segmentPaddingX
                       + (root.akane && chosen ? Theme.settings.segmentMarkGap + stamp.width : 0)
        implicitHeight: Theme.settings.controlHeight - 2 * root.edge

        Rectangle {
          anchors.fill: parent
          visible: option.chosen && !root.akane
          color: Theme.color.surfaceAlt
        }

        Label {
          id: text
          x: Theme.settings.segmentPaddingX
          anchors.verticalCenter: parent.verticalCenter
          text: option.modelData.label
          font.pixelSize: Theme.settings.segmentSize
          color: option.chosen || area.containsMouse ? Theme.color.fgStrong : Theme.color.fgMuted
        }

        StampMark {
          id: stamp
          visible: option.chosen && root.akane
          anchors.left: text.right
          anchors.leftMargin: Theme.settings.segmentMarkGap
          anchors.verticalCenter: parent.verticalCenter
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
