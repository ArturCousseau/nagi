import QtQuick
import qs

// "Move up" and "Move down" of an item of a ReorderList: at the index `at`, able to go from `lo`
// to `hi` (the same: none). They show while `shown` (the item is hovered or has the focus), and
// Tab reaches them always. `moveTo(to)`; the keyboard focus stays on the button used, or goes to
// the other one at an end of the list.
Row {
  id: root

  property int at: 0
  property int lo: 0
  property int hi: 0
  property bool shown: true
  property string command: ""       // the `nagi` line, without the position
  property var position: to => to + 1   // the position it takes for an index
  signal moveTo(int to)

  function step(button, other, to) {
    const keys = button.activeFocus
    root.moveTo(to)
    if (keys) Qt.callLater(() => (button.visible ? button : other).forceActiveFocus())
  }

  spacing: Theme.space.sm
  visible: hi > lo
  opacity: shown ? 1 : 0

  SettingsButton {
    id: up
    tab: true
    visible: root.at > root.lo
    text: "Move up"
    line: visible ? root.command + " " + root.position(root.at - 1) : ""
    onClicked: root.step(up, down, root.at - 1)
  }
  SettingsButton {
    id: down
    tab: true
    visible: root.at < root.hi
    text: "Move down"
    line: visible ? root.command + " " + root.position(root.at + 1) : ""
    onClicked: root.step(down, up, root.at + 1)
  }
}
