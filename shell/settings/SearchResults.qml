import QtQuick
import qs
import qs.components

// The search results (the sidebar's field, Ctrl+F): one line per row or page that has every
// word typed: its label (fgMuted; the picked one fg on color.surfaceAlt with the stamp
// square) and its place, "Appearance › Dock · Behaviour" (size.textSmall, off). A click,
// or Enter in the field, opens the page and flashes the row. None: "Nothing found."
Column {
  id: root

  Label {
    visible: SettingsState.results.length === 0
    text: "Nothing found."
    color: Theme.color.off
  }

  Repeater {
    model: SettingsState.results
    Item {
      id: line
      required property var modelData
      required property int index
      readonly property bool picked: index === SettingsState.picked
      width: root.width
      height: Theme.settings.rowHeight

      Rectangle {
        anchors.fill: parent
        anchors.leftMargin: -Theme.space.md
        anchors.rightMargin: -Theme.space.md
        visible: line.picked
        color: Theme.color.surfaceAlt
        radius: Theme.radius.chip
      }

      Column {
        anchors.left: parent.left
        anchors.right: mark.left
        anchors.rightMargin: Theme.space.md
        anchors.verticalCenter: parent.verticalCenter
        spacing: Theme.space.xs / 2
        Label {
          width: parent.width
          elide: Text.ElideRight
          text: line.modelData.label
          color: line.picked || area.containsMouse ? Theme.color.fg : Theme.color.fgMuted
        }
        Label {
          width: parent.width
          elide: Text.ElideRight
          text: line.modelData.path + (line.modelData.section ? " · " + line.modelData.section : "")
          font.pixelSize: Theme.size.textSmall
          color: Theme.color.off
        }
      }

      Rectangle {
        id: mark
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        width: Theme.settings.markSize
        height: Theme.settings.markSize
        visible: line.picked
        color: Theme.color.active
      }

      MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onEntered: SettingsState.picked = line.index
        onClicked: SettingsState.reach(line.modelData)
      }
    }
  }
}
