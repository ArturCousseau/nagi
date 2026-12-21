pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components
import "js/actions.js" as Actions

// The action panel (ctrl K) of the selected item: its title, its actions with their keys
// (the first: ↵), scrolling past launcher.panelListHeight, and its own search at the
// bottom. The focused action follows the theme's rule (layout.focus). Keys come from
// LauncherWindow (`keyPressed`).
Rectangle {
  id: root

  property alias field: search
  signal keyPressed(var event)

  readonly property bool square: Theme.layout.focus === "square"

  width: Theme.launcher.panelWidth
  height: body.height + 2 * Theme.launcher.border
  color: Theme.color.raised
  border.width: Theme.launcher.border
  border.color: Theme.color.border

  // clicks on the panel stay here
  MouseArea { anchors.fill: parent }

  Column {
    id: body
    x: Theme.launcher.border
    y: Theme.launcher.border
    width: root.width - 2 * Theme.launcher.border

    Item {
      width: parent.width
      height: Theme.launcher.panelHeaderTop + header.implicitHeight + Theme.launcher.panelHeaderBottom

      Label {
        id: header
        x: Theme.launcher.panelPaddingX
        y: Theme.launcher.panelHeaderTop
        width: parent.width - 2 * x
        elide: Text.ElideRight
        text: Launcher.current ? Launcher.current.title : ""
        textFormat: Text.PlainText
        font.pixelSize: Theme.launcher.sectionSize
        color: Theme.color.off
      }
    }

    ListView {
      id: actionList
      width: parent.width
      height: Math.min(contentHeight, Theme.launcher.panelListHeight)
      clip: true
      boundsBehavior: Flickable.StopAtBounds
      model: Launcher.panelActions
      currentIndex: Launcher.panelSelected
      highlightFollowsCurrentItem: false
      onCurrentIndexChanged: if (currentIndex >= 0) positionViewAtIndex(currentIndex, ListView.Contain)

      delegate: Item {
        id: row
        required property var modelData
        required property int index
        readonly property bool focused: row.index === Launcher.panelSelected
        // a new section starts: a line above it
        readonly property bool divided: row.index > 0 && Launcher.panelActions[row.index - 1] !== undefined
          && Launcher.panelActions[row.index - 1].group !== row.modelData.group
          && row.modelData.group === 2
        readonly property real gap: divided ? 2 * Theme.launcher.panelSearchGap + Theme.launcher.border : 0

        width: actionList.width
        height: Theme.launcher.panelRowHeight + gap

        Rectangle {
          visible: row.divided
          y: Theme.launcher.panelSearchGap
          width: parent.width
          height: Theme.launcher.border
          color: Theme.color.line
        }

        Item {
          y: row.gap
          width: parent.width
          height: Theme.launcher.panelRowHeight

        Rectangle {
          anchors.fill: parent
          visible: row.focused && !root.square
          color: Theme.color.surfaceAlt
        }

        Icon {
          id: glyph
          x: Theme.launcher.panelPaddingX
          anchors.verticalCenter: parent.verticalCenter
          name: row.modelData.icon
          size: Theme.launcher.glyphSize
          color: row.focused ? Theme.color.fgStrong : Theme.color.fgMuted
        }

        Label {
          id: name
          x: glyph.x + Theme.launcher.glyphSize + Theme.launcher.iconGap
          anchors.verticalCenter: parent.verticalCenter
          width: Math.min(implicitWidth, keys.x - x - 2 * Theme.launcher.titleGap - Theme.applet.markSize)
          elide: Text.ElideRight
          text: row.modelData.title
          textFormat: Text.PlainText
          font.pixelSize: Theme.launcher.panelTextSize
          color: row.focused ? Theme.color.fgStrong : Theme.color.item
        }

        StampMark {
          anchors.verticalCenter: parent.verticalCenter
          x: name.x + name.width + Theme.launcher.titleGap
          visible: row.focused && root.square
        }

        LauncherKeys {
          id: keys
          anchors.right: parent.right
          anchors.rightMargin: Theme.launcher.panelPaddingX
          anchors.verticalCenter: parent.verticalCenter
          keys: row.modelData.index === 0 ? ["↵"] : Actions.keyCaps(row.modelData.key)
        }

        MouseArea {
          anchors.fill: parent
          hoverEnabled: true
          onEntered: Launcher.panelSelected = row.index
          onClicked: Launcher.act(row.modelData.index)
        }
        }
      }
    }

    Item {
      width: parent.width
      height: Theme.launcher.panelSearchGap
    }

    Rectangle {
      width: parent.width
      height: Theme.launcher.border
      color: Theme.color.line
    }

    LauncherField {
      id: search
      x: Theme.launcher.panelPaddingX
      width: parent.width - 2 * x
      height: Theme.launcher.panelSearchHeight
      font.pixelSize: Theme.launcher.panelTextSize
      placeholder: "Search for actions…"
      onTextChanged: Launcher.panelType(text)
      Keys.onPressed: event => root.keyPressed(event)
    }
  }
}
