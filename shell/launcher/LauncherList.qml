pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import qs
import qs.components
import "js/view.js" as View

// The launcher's list: section labels and rows (LauncherRow), on its whole width.
ListView {
  id: list

  clip: true
  boundsBehavior: Flickable.StopAtBounds
  // a new answer changes the rows that differ, the others stay as they are (47b2)
  model: ScriptModel {
    values: Launcher.rows
    objectProp: "key"
  }
  currentIndex: -1
  // a list that starts with a section has the section's own space
  header: Item {
    width: 1
    height: Launcher.rows.length > 0 && Launcher.rows[0].type === "section" ? 0 : Theme.launcher.listTop
  }
  // the rows past the edge wait for the first frame (47b2)
  cacheBuffer: Launcher.timing.content > 0 ? Theme.launcher.height : 0
  // the end of the list: a long one asks its backend for more
  onAtYEndChanged: if (atYEnd) Launcher.more()

  function reveal() {
    list.forceLayout()
    const row = View.rowOfItem(Launcher.rows, Launcher.selected)
    if (Launcher.selected === 0 || row < 0) {
      list.positionViewAtBeginning()
      return
    }
    if (row > 0 && Launcher.rows[row - 1].type === "section") list.positionViewAtIndex(row - 1, ListView.Contain)
    list.positionViewAtIndex(row, ListView.Contain)
    if (Launcher.selected === Launcher.items.length - 1) list.positionViewAtEnd()
  }

  delegate: Item {
    id: line
    required property var modelData
    readonly property bool isSection: modelData.type === "section"

    width: list.width
    readonly property bool isHero: !isSection && modelData.item.hero !== null
    height: isSection ? Launcher.px(Theme.launcher.sectionTop + section.implicitHeight + Theme.launcher.sectionBottom)
                      : isHero ? hero.height : Launcher.px(Theme.launcher.rowHeight)

    Label {
      id: section
      visible: line.isSection
      x: Theme.launcher.paddingX
      y: Theme.launcher.sectionTop
      text: line.isSection ? line.modelData.label : ""
      textFormat: Text.PlainText
      font.pixelSize: Theme.launcher.sectionSize
      color: Theme.color.launcherNote
    }

    // an answer (an item with `hero`): selected by the pointer and by ↵ like a row, drawn big
    LauncherHero {
      id: hero
      visible: line.isHero
      width: line.width
      hero: line.isHero ? line.modelData.item.hero : null

      MouseArea {
        anchors.fill: parent
        hoverEnabled: true
        onPositionChanged: if (!Launcher.panelOpen) Launcher.select(line.modelData.at)
        onClicked: {
          if (Launcher.panelOpen) {
            Launcher.closePanel()
            return
          }
          Launcher.select(line.modelData.at)
          Launcher.activate()
        }
      }
    }

    Loader {
      width: parent.width
      active: !line.isSection && !line.isHero
      sourceComponent: LauncherRow {
        width: line.width
        entry: line.modelData
        // by its key: when the rows change under it (a favorite added), `at` changes in silence
        selected: Launcher.current !== null && line.modelData.item.key === Launcher.current.key
        onHovered: if (!Launcher.panelOpen) Launcher.select(line.modelData.at)
        onClicked: {
          if (Launcher.panelOpen) {
            Launcher.closePanel()
            return
          }
          Launcher.select(line.modelData.at)
          Launcher.activate()
        }
      }
    }
  }
}
