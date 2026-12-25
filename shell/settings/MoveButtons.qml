import QtQuick
import qs

// "Move up" and "Move down" of an item of a ReorderList: at the index `at`, to the place before or
// after it in `places` (the indexes it can take). They show while `shown` (the item is hovered or has
// the focus), and Tab reaches them always. `moveTo(to)`; the keyboard focus stays on the button used, or
// goes to the other one at an end of the list.
Row {
  id: root

  property int at: 0
  property var places: []
  property bool shown: true
  property var line: to => ""       // the `nagi` line that moves it to an index
  readonly property int before: places.reduce((n, p) => p < at ? Math.max(n, p) : n, -1)
  readonly property int after: places.reduce((n, p) => p > at && (n < 0 || p < n) ? p : n, -1)
  signal moveTo(int to)

  function step(button, other, to) {
    const keys = button.activeFocus
    root.moveTo(to)
    if (keys) Qt.callLater(() => (button.visible ? button : other).forceActiveFocus())
  }

  spacing: Theme.space.sm
  visible: before >= 0 || after >= 0
  opacity: shown ? 1 : 0

  SettingsButton {
    id: up
    tab: true
    visible: root.before >= 0
    text: "Move up"
    line: visible ? root.line(root.before) : ""
    onClicked: root.step(up, down, root.before)
  }
  SettingsButton {
    id: down
    tab: true
    visible: root.after >= 0
    text: "Move down"
    line: visible ? root.line(root.after) : ""
    onClicked: root.step(down, up, root.after)
  }
}
