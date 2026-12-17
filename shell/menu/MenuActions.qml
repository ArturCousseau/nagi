pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components
import "js/actions.js" as Actions

// The action panel (ctrl K) of the selected item: its name, its actions with their keys
// (the first: ↵), scrolling past menu.panelListHeight, and its own search. The keys come from MenuWindow (`keys`).
Rectangle {
  id: root

  property alias list: actionList
  property alias field: search
  signal keyPressed(var event)

  width: Theme.menu.panelWidth
  readonly property real frame: Settings.surfaceBorders ? Theme.menu.border : 0
  height: body.height + 2 * frame
  color: Theme.color.surface
  border.width: frame
  border.color: Theme.color.border

  // clicks on the panel stay here
  MouseArea { anchors.fill: parent }

  Column {
    id: body
    x: root.frame
    y: root.frame
    width: root.width - 2 * root.frame

    Item {
      width: parent.width
      height: Theme.menu.panelHeaderHeight

      Label {
        x: Theme.menu.panelPadding + Theme.menu.panelRowPaddingX / 2
        width: parent.width - 2 * x
        anchors.verticalCenter: parent.verticalCenter
        elide: Text.ElideRight
        text: Menu.current ? Menu.current.title : ""
        textFormat: Text.PlainText
        font.family: Theme.font.monoSmall
        font.pixelSize: Theme.size.monoSmall
        font.capitalization: Font.AllUppercase
        font.letterSpacing: Theme.menu.sectionSpacing
        color: Theme.color.off
      }
    }

    ListView {
      id: actionList
      width: parent.width
      height: Math.min(contentHeight, Theme.menu.panelListHeight)
      clip: true
      boundsBehavior: Flickable.StopAtBounds
      model: Menu.panelActions
      currentIndex: Menu.panelSelected
      highlightFollowsCurrentItem: false
      onCurrentIndexChanged: if (currentIndex >= 0) positionViewAtIndex(currentIndex, ListView.Contain)

      delegate: Item {
        id: row
        required property var modelData
        required property int index
        width: body.width
        height: Theme.menu.panelRowHeight

        Rectangle {
          x: Theme.menu.panelPadding
          width: parent.width - 2 * x
          height: parent.height
          radius: Theme.radius.chip
          color: Menu.panelSelected === row.index ? Theme.color.surfaceAlt : "transparent"
        }

        Label {
          x: Theme.menu.panelPadding + Theme.menu.panelRowPaddingX
          anchors.verticalCenter: parent.verticalCenter
          text: row.modelData.title
          textFormat: Text.PlainText
          font.pixelSize: Theme.menu.titleSize
        }

        MenuKeycap {
          anchors.right: parent.right
          anchors.rightMargin: Theme.menu.panelPadding + Theme.menu.panelRowPaddingX
          anchors.verticalCenter: parent.verticalCenter
          visible: text !== ""
          text: row.modelData.index === 0 ? "↵" : Actions.keyLabel(row.modelData.key)
          fill: Theme.color.bgAlt
        }

        MouseArea {
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onPositionChanged: mouse => {
            if (Menu.pointerMoved(mapToItem(null, mouse.x, mouse.y))) Menu.panelSelected = row.index
          }
          onClicked: Menu.act(row.modelData.index)
        }
      }
    }

    Item {
      width: parent.width
      height: Theme.menu.panelRowHeight
      visible: Menu.panelActions.length === 0

      Label {
        x: Theme.menu.panelPadding + Theme.menu.panelRowPaddingX
        anchors.verticalCenter: parent.verticalCenter
        text: "No actions"
        color: Theme.color.off
      }
    }

    Item { width: parent.width; height: Theme.menu.panelPadding }

    Rectangle {
      width: parent.width
      height: Theme.menu.border
      color: Theme.color.border
    }

    MenuField {
      id: search
      x: Theme.menu.panelPadding + Theme.menu.panelRowPaddingX / 2
      width: parent.width - 2 * x
      height: Theme.menu.panelSearchHeight
      placeholder: "Search for actions…"
      onTextChanged: Menu.panelType(text)
      Keys.onPressed: event => root.keyPressed(event)
    }
  }
}
