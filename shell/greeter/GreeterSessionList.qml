pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components
import qs.greeter

// The sessions, under their row: ↑↓ move, Enter or Space (or a click) takes one, Esc, Tab
// or a click outside leaves it as it was. The one in use has the stamp.
FocusScope {
  id: root

  required property PointerGate gate
  // where the card starts
  property real cardX: 0
  property real cardY: 0
  // as wide as the field (layout.greeter akane: its own field, 44f)
  readonly property real cardWidth: Theme.layout.greeter === "akane" ? Theme.greeter.fieldWidth : Theme.lock.fieldWidth
  property int at: 0
  onAtChanged: Greeter.touch()
  signal done()

  Component.onCompleted: {
    at = Greeter.sessionIndex
    forceActiveFocus()
  }

  function move(delta) {
    const n = Greeter.sessions.length
    if (n) root.at = (root.at + delta + n) % n
  }

  function take(index) {
    Greeter.selectSession(index)
    root.done()
  }

  Keys.onPressed: event => {
    if (event.key === Qt.Key_Up) root.move(-1)
    else if (event.key === Qt.Key_Down) root.move(1)
    else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) root.take(root.at)
    else if (event.key === Qt.Key_Escape || event.key === Qt.Key_Left || event.key === Qt.Key_Tab || event.key === Qt.Key_Backtab) root.done()
    else return
    event.accepted = true
  }

  MouseArea {
    anchors.fill: parent
    onClicked: root.done()
  }

  Rectangle {
    x: root.cardX
    y: root.cardY
    width: root.cardWidth
    height: list.height + 2 * Theme.space.xs
    color: Theme.color.bgAlt
    radius: Theme.radius.panel

    MouseArea { anchors.fill: parent }

    ListView {
      id: list
      x: Theme.space.xs
      y: Theme.space.xs
      width: parent.width - 2 * Theme.space.xs
      height: Math.min(contentHeight, Math.floor((root.height - root.cardY - Theme.greeter.listBottom) / Theme.panel.itemHeight) * Theme.panel.itemHeight)
      clip: true
      model: Greeter.sessions
      currentIndex: root.at
      highlightMoveDuration: 0
      boundsBehavior: Flickable.StopAtBounds

      delegate: Rectangle {
        id: item
        required property var modelData
        required property int index

        width: list.width
        height: Theme.panel.itemHeight
        color: index === root.at ? Theme.color.surface : "transparent"
        radius: Theme.radius.chip

        Label {
          anchors.left: parent.left
          anchors.leftMargin: Theme.space.md
          anchors.right: stamp.left
          anchors.rightMargin: Theme.space.md
          anchors.verticalCenter: parent.verticalCenter
          elide: Text.ElideRight
          text: item.modelData.name
        }

        Rectangle {
          id: stamp
          anchors.right: parent.right
          anchors.rightMargin: Theme.space.md
          anchors.verticalCenter: parent.verticalCenter
          width: Theme.greeter.stampSize
          height: width
          color: item.index === Greeter.sessionIndex ? Theme.color.active : "transparent"
        }

        GreeterHover {
          anchors.fill: parent
          gate: root.gate
          onPointed: root.at = item.index
          onClicked: root.take(item.index)
        }
      }
    }
  }
}
