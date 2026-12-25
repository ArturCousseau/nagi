pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components
import "js/configure.js" as Configure

// A command's Configure page (45b), the whole body: groups ("Command", then the extension's
// own) of rows, each a title (with its description under it) at the left and its control at
// the right: the hotkey's key caps, the alias, a text, a number, a select (value and chevron:
// Enter or ← → goes to the next option) or a toggle. Made from the manifest's preferences
// (js/configure.js). The focus follows layout.focus like a list's row.
ListView {
  id: list

  clip: true
  boundsBehavior: Flickable.StopAtBounds
  model: Launcher.configRows
  currentIndex: -1

  function reveal() {
    list.forceLayout()
    let row = -1
    for (let i = 0; i < Launcher.configRows.length; i++)
      if (Launcher.configRows[i].type === "row" && Launcher.configRows[i].at === Launcher.selected) row = i
    if (row <= 0) {
      list.positionViewAtBeginning()
      return
    }
    list.positionViewAtIndex(row, ListView.Contain)
  }

  delegate: Item {
    id: line
    required property var modelData
    readonly property bool isSection: modelData.type === "section"
    readonly property bool selected: !isSection && modelData.at === Launcher.selected
    readonly property bool square: Theme.layout.focus === "square"
    readonly property bool editingThis: !isSection && Launcher.editing === modelData.id

    width: list.width
    height: Launcher.px(isSection ? Theme.launcher.sectionTop + sectionLabel.implicitHeight + Theme.launcher.sectionBottom
                                : Theme.launcher.configRowHeight)

    // a line between the groups
    Rectangle {
      visible: line.isSection && line.modelData.label !== "Command"
      x: 0
      width: parent.width
      height: Launcher.line
      color: Theme.color.barLine
    }

    Label {
      id: sectionLabel
      visible: line.isSection
      x: Theme.launcher.paddingX
      y: Theme.launcher.sectionTop
      text: line.isSection ? line.modelData.label : ""
      textFormat: Text.PlainText
      font.pixelSize: Theme.launcher.sectionSize
      color: Theme.color.launcherNote
    }

    Item {
      anchors.fill: parent
      visible: !line.isSection

      Rectangle {
        anchors.fill: parent
        anchors.leftMargin: Theme.launcher.bandInset
        anchors.rightMargin: Theme.launcher.bandInset
        visible: line.selected && !line.square
        color: Theme.color.surfaceAlt
      }

      Column {
        id: texts
        x: Theme.launcher.paddingX
        anchors.verticalCenter: parent.verticalCenter
        width: parent.width - 2 * Theme.launcher.paddingX - controls.width - Theme.launcher.configGap

        Row {
          spacing: Theme.launcher.titleGap

          Label {
            text: line.isSection ? "" : line.modelData.title
            textFormat: Text.PlainText
            font.pixelSize: Theme.launcher.titleSize
            color: line.selected ? Theme.color.fgStrong : Theme.color.item
          }

          StampMark {
            anchors.verticalCenter: parent.verticalCenter
            visible: line.selected && line.square
          }
        }

        Label {
          visible: text !== ""
          width: parent.width
          text: line.isSection ? "" : line.modelData.description
          textFormat: Text.PlainText
          elide: Text.ElideRight
          font.pixelSize: Theme.launcher.subtitleSize
          color: !line.isSection && line.modelData.warn ? Theme.color.warning : Theme.color.launcherNote
        }
      }

      // the control at the right
      Item {
        id: controls
        anchors.right: parent.right
        anchors.rightMargin: Theme.launcher.paddingX
        anchors.verticalCenter: parent.verticalCenter
        width: Math.max(keys.width, valueRow.width, toggle.width, edit.width)
        height: Theme.launcher.controlHeight

        KeyCaps {
          id: keys
          anchors.right: parent.right
          anchors.verticalCenter: parent.verticalCenter
          visible: !line.isSection && line.modelData.kind === "hotkey" && line.modelData.keys.length > 0
          keys: line.isSection ? [] : line.modelData.keys
        }

        // a value: the text, a select's with its chevron
        Row {
          id: valueRow
          anchors.right: parent.right
          anchors.verticalCenter: parent.verticalCenter
          spacing: Theme.launcher.selectGap
          visible: !line.isSection && !line.editingThis && line.modelData.kind !== "toggle"
                   && !(line.modelData.kind === "hotkey" && line.modelData.keys.length > 0)

          Label {
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, Theme.launcher.inputWidth)
            elide: Text.ElideLeft
            horizontalAlignment: Text.AlignRight
            text: line.isSection ? "" : Configure.valueText(line.modelData)
            textFormat: Text.PlainText
            font.pixelSize: Theme.launcher.configValueSize
            color: !line.isSection && (line.modelData.value === "" || line.modelData.kind === "hotkey") ? Theme.color.launcherNote : Theme.color.fg
          }

          Icon {
            anchors.verticalCenter: parent.verticalCenter
            visible: !line.isSection && line.modelData.kind === "select"
            name: "chevron-down"
            color: Theme.color.fgMuted
          }
        }

        // the row being edited: the search field is the editor, this says so
        Label {
          id: edit
          anchors.right: parent.right
          anchors.verticalCenter: parent.verticalCenter
          visible: line.editingThis
          width: visible ? Math.min(implicitWidth, Theme.launcher.inputWidth) : 0
          elide: Text.ElideLeft
          text: Launcher.editText + "▏"
          textFormat: Text.PlainText
          font.pixelSize: Theme.launcher.configValueSize
          color: Theme.color.fgStrong
        }

        PixelSwitch {
          id: toggle
          anchors.right: parent.right
          anchors.verticalCenter: parent.verticalCenter
          applet: true
          visible: !line.isSection && line.modelData.kind === "toggle"
          checked: !line.isSection && line.modelData.value === true
          onToggled: {
            Launcher.select(line.modelData.at)
            Launcher.configActivate()
          }
        }
      }

      MouseArea {
        anchors.fill: parent
        hoverEnabled: true
        onPositionChanged: mouse => {
          if (Launcher.pointerMoved(mapToItem(null, mouse.x, mouse.y))) Launcher.select(line.modelData.at)
        }
        onClicked: {
          Launcher.select(line.modelData.at)
          Launcher.activate()
        }
        z: -1
      }
    }
  }
}
