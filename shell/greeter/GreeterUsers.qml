pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components
import qs.greeter

// The people, in a row: icon and login name, the stamp after the chosen one. With the
// focus, the arrows choose; Enter goes on to the password (`accepted`).
// layout.greeter akane (44f): no icon; the chosen one's name big (ValueText, the display font)
// with the glowing stamp (StampMark), the others smaller in the display font, color.item.
// The same people in the same order.
FocusScope {
  id: root

  required property PointerGate gate
  readonly property bool akane: Theme.layout.greeter === "akane"
  signal accepted()
  signal chosen()

  activeFocusOnTab: true
  width: Math.min(list.contentWidth, Theme.greeter.usersWidth)
  height: Theme.greeter.userHeight

  Keys.onLeftPressed: Greeter.selectUser(Greeter.userIndex - 1)
  Keys.onUpPressed: Greeter.selectUser(Greeter.userIndex - 1)
  Keys.onRightPressed: Greeter.selectUser(Greeter.userIndex + 1)
  Keys.onDownPressed: Greeter.selectUser(Greeter.userIndex + 1)
  Keys.onReturnPressed: root.accepted()
  Keys.onEnterPressed: root.accepted()

  ListView {
    id: list
    anchors.fill: parent
    // the focus ring sticks out of the row
    anchors.margins: -(Theme.button.focusGap + Theme.button.border)
    leftMargin: Theme.button.focusGap + Theme.button.border
    rightMargin: leftMargin
    topMargin: 0
    orientation: ListView.Horizontal
    spacing: Theme.greeter.userGap
    interactive: false
    clip: contentWidth > Theme.greeter.usersWidth
    model: Greeter.users
    currentIndex: Greeter.userIndex
    highlightMoveDuration: 0

    delegate: Item {
      id: person
      required property var modelData
      required property int index
      readonly property bool selected: index === Greeter.userIndex
      readonly property color tint: root.akane ? (area.hovered ? Theme.color.fgStrong : Theme.color.item)
                                  : selected || area.hovered ? Theme.color.fg : Theme.color.fgSubtle

      width: entry.width
      height: list.height

      Item {
        anchors.verticalCenter: parent.verticalCenter
        width: entry.width
        height: Theme.greeter.userHeight

        GreeterRing { visible: person.selected && root.activeFocus }

        Row {
          id: entry
          anchors.verticalCenter: parent.verticalCenter

          Icon {
            visible: !root.akane
            anchors.verticalCenter: parent.verticalCenter
            name: "user"
            color: person.tint
          }

          Item { visible: !root.akane; width: Theme.greeter.userIconGap; height: 1 }

          Label {
            visible: !root.akane || !person.selected
            anchors.verticalCenter: parent.verticalCenter
            font.family: root.akane ? Theme.font.display : Theme.font.text
            font.weight: root.akane ? Theme.font.displayWeight : Theme.font.textWeight
            font.pixelSize: root.akane ? Theme.greeter.otherSize : Theme.greeter.userSize
            color: person.tint
            text: person.modelData.login
          }

          ValueText {
            visible: root.akane && person.selected
            anchors.verticalCenter: parent.verticalCenter
            pixelSize: Theme.greeter.userSize
            text: person.modelData.login
          }

          Item { visible: person.selected; width: Theme.greeter.stampGap; height: 1 }

          Rectangle {
            visible: person.selected && !root.akane
            anchors.verticalCenter: parent.verticalCenter
            width: Theme.greeter.stampSize
            height: width
            color: Theme.color.active
          }

          StampMark {
            visible: person.selected && root.akane
            anchors.verticalCenter: parent.verticalCenter
          }
        }
      }

      GreeterHover {
        id: area
        anchors.fill: parent
        gate: root.gate
        onClicked: {
          if (!person.selected) Greeter.selectUser(person.index)
          root.chosen()
        }
      }
    }
  }
}
