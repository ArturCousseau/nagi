import QtQuick
import qs
import qs.components

// The Shortcuts page's on / off: a small square in color.active when on, with a ✓; outlined when
// off. `some`: a group with some of its rows on, a –.
Item {
  id: root

  property bool checked: false
  property bool some: false
  property bool ring: false
  signal toggled()

  implicitWidth: Theme.settings.checkSize
  implicitHeight: Theme.settings.checkSize

  Rectangle {
    anchors.fill: parent
    color: root.checked || root.some ? Theme.color.active : "transparent"
    border.width: root.checked || root.some ? 0 : Theme.button.border
    border.color: area.containsMouse ? Theme.color.fgSubtle : Theme.color.border
  }

  Icon {
    anchors.centerIn: parent
    visible: root.checked || root.some
    name: root.some ? "minus" : "check"
    size: Theme.settings.checkGlyph
    stroke: Theme.settings.chevronStroke
    color: Theme.color.activeFg
  }

  MouseArea {
    id: area
    anchors.fill: parent
    anchors.margins: -Theme.space.xs
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.toggled()
  }

  FocusRing { shown: root.ring }
}
