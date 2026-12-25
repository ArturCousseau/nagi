pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import qs
import qs.components

// A grid command's view: a label (the command's name, how many) over tiles
// (LauncherTile), the command's `columns` (else launcher.gridColumns) to a row.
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
    color: Theme.color.launcherNote
  }

  // the pictures on screen are made first
  Timer {
    id: seen
    interval: 40
    onTriggered: {
      const row = Math.floor(grid.contentY / grid.cellHeight)
      const rows = Math.ceil(grid.height / grid.cellHeight) + 1
      Launcher.seePictures(Math.max(0, row * Launcher.columns), rows * Launcher.columns)
    }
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
    cellWidth: Launcher.cellWidth
    cellHeight: Launcher.tileHeight + Theme.launcher.gridLabelHeight + Theme.launcher.gridGap
    // a new answer changes the tiles that differ, the others stay as they are (47b2)
    model: ScriptModel {
      values: Launcher.items
      objectProp: "key"
    }
    currentIndex: -1
    // the tiles past the edge wait for the first frame (47b2)
    cacheBuffer: Launcher.timing.content > 0 ? Theme.launcher.height : 0
    onContentYChanged: seen.restart()
    onCountChanged: seen.restart()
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
