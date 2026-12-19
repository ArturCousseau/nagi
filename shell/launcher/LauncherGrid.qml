pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components

// A grid command's view: a label (the command's name, how many) over tiles
// (LauncherTile), launcher.gridColumns to a row.
Item {
  id: root

  function reveal() {
    grid.positionViewAtIndex(Launcher.selected, GridView.Contain)
  }

  Label {
    id: heading
    x: Theme.launcher.paddingX
    y: Theme.launcher.sectionTop
    text: (Launcher.command ? Launcher.command.name : "") + (Launcher.items.length > 0 ? ", " + Launcher.total : "")
    textFormat: Text.PlainText
    font.pixelSize: Theme.launcher.sectionSize
    color: Theme.color.off
  }

  GridView {
    id: grid
    x: Theme.launcher.paddingX
    anchors.top: heading.bottom
    anchors.topMargin: Theme.launcher.sectionBottom + Theme.launcher.sectionTop / 2
    anchors.bottom: parent.bottom
    width: parent.width - 2 * Theme.launcher.paddingX + Theme.launcher.gridGap
    clip: true
    boundsBehavior: Flickable.StopAtBounds
    cellWidth: Math.floor(width / Math.max(1, Theme.launcher.gridColumns))
    cellHeight: Theme.launcher.gridTileHeight + Theme.launcher.gridLabelHeight + Theme.launcher.gridGap
    model: Launcher.items
    currentIndex: -1
    onAtYEndChanged: if (atYEnd) Launcher.more()

    delegate: Item {
      id: cell
      required property var modelData
      required property int index
      width: grid.cellWidth
      height: grid.cellHeight

      LauncherTile {
        width: cell.width - Theme.launcher.gridGap
        height: cell.height - Theme.launcher.gridGap
        entry: cell.modelData
        selected: cell.index === Launcher.selected
        onHovered: if (!Launcher.panelOpen) Launcher.select(cell.index)
        onClicked: {
          Launcher.select(cell.index)
          Launcher.activate()
        }
      }
    }
  }
}
