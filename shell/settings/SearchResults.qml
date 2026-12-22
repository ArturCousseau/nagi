import QtQuick
import qs
import qs.components

// The search results (the sidebar's field, Ctrl+F): one line per row or page that has every
// word typed: its label and its place, "System › Appearance · Wallpaper". The picked one
// has the stamp and fgStrong, on color.surfaceAlt in layout.settings plain. A click,
// or Enter in the field, opens the page and flashes the row. None: "Nothing found."
Column {
  id: root

  readonly property bool akane: Theme.layout.settings === "akane"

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
      height: Theme.settings.resultHeight

      Rectangle {
        anchors.fill: parent
        anchors.leftMargin: -Theme.space.md
        anchors.rightMargin: -Theme.space.md
        visible: line.picked && !root.akane
        color: Theme.color.surfaceAlt
        radius: Theme.radius.chip
      }

      Column {
        id: texts
        width: parent.width - Theme.settings.markGap - mark.width
        anchors.verticalCenter: parent.verticalCenter
        spacing: Theme.settings.detailGap
        Label {
          id: name
          width: Math.min(implicitWidth, parent.width)
          elide: Text.ElideRight
          text: line.modelData.label
          font.pixelSize: Theme.settings.rowSize
          color: line.picked || area.containsMouse ? Theme.color.fgStrong : Theme.color.label
        }
        Label {
          width: parent.width
          elide: Text.ElideRight
          text: line.modelData.path + (line.modelData.section ? " · " + line.modelData.section : "")
          font.pixelSize: Theme.settings.detailSize
          color: root.akane ? Theme.color.off : Theme.color.fgSubtle
        }
      }

      StampMark {
        id: mark
        x: root.akane ? name.width + Theme.settings.markGap : line.width - width
        y: root.akane ? texts.y + (name.height - height) / 2 : (line.height - height) / 2
        visible: line.picked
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
