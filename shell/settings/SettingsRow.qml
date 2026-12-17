import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// One declarative row (docs/agents/settings.md, "Rows"): label (fgMuted) and its detail
// (size.textSmall, off; a refused change: the reason in color.warning) on the left, the
// control on the right, at least settings.rowHeight tall. The control is a file per type
// (ToggleControl, SelectSegments / SelectBox, SliderControl, TextControl, FolderControl, LinkControl,
// RowButton, InfoControl), loaded here. A link row is clickable as a whole. Reached from
// search: color.surfaceAlt behind it for settings.flash ms.
// A row that can't be used (Nav.rowState): a tool it requires is missing ("Needs <cmd>" as
// its detail, in color.warning, no control) or an optionsCommand gave nothing (its emptyLabel in off, where
// the control goes); its label is off. A detailCommand's output (entry.detail) replaces
// the static detail.
Item {
  id: root

  property var row: null
  signal reveal(Item item)

  readonly property var value: row ? SettingsState.valueOf(row) : null
  readonly property var entry: row ? SettingsState.values[row.id] : undefined
  // a select with the options `nagi settings values` gave
  readonly property var shownRow: Nav.withOptions(row, entry)
  readonly property string rowState: Nav.rowState(row, entry)
  readonly property string error: row && SettingsState.errors[row.id] ? SettingsState.errors[row.id] : ""
  readonly property string control: !row || rowState !== "" || Nav.waitsForOptions(row, entry) ? ""
    : row.type === "toggle" ? "ToggleControl.qml"
    : row.type === "select" ? (Nav.selectStyle(shownRow) === "segments" ? "SelectSegments.qml" : "SelectBox.qml")
    : row.type === "slider" ? "SliderControl.qml"
    : row.type === "text" ? "TextControl.qml"
    : row.type === "folder" ? "FolderControl.qml"
    : row.type === "link" ? "LinkControl.qml"
    : row.type === "button" ? "RowButton.qml"
    : row.type === "info" ? "InfoControl.qml" : ""

  implicitHeight: Math.max(Theme.settings.rowHeight, labels.implicitHeight + Theme.settings.rowGap)

  // the `nagi` line in the header while the row is hovered or its control focused
  function showHint() {
    SettingsState.hint = Nav.rowCommand(SettingsState.current, root.row, root.value)
  }
  function hideHint() {
    if (SettingsState.hint === Nav.rowCommand(SettingsState.current, root.row, root.value)) SettingsState.hint = ""
  }

  Rectangle {
    id: flash
    anchors.fill: parent
    anchors.leftMargin: -Theme.space.md
    anchors.rightMargin: -Theme.space.md
    color: Theme.color.surfaceAlt
    radius: Theme.radius.chip
    opacity: 0
    Behavior on opacity {
      enabled: Theme.motion.enabled
      NumberAnimation { duration: Theme.settings.flash / 2 }
    }
  }

  Timer {
    id: flashTimer
    interval: Theme.settings.flash
    onTriggered: {
      flash.opacity = 0
      SettingsState.flashRow = ""
    }
  }

  Connections {
    target: SettingsState
    function onFlashRowChanged() { root._flash() }
  }
  Component.onCompleted: root._flash()
  function _flash() {
    if (!root.row || SettingsState.flashRow !== root.row.id) return
    flash.opacity = 1
    flashTimer.restart()
    Qt.callLater(() => root.reveal(root))
  }

  HoverHandler {
    onHoveredChanged: hovered ? root.showHint() : root.hideHint()
  }

  // a link row: the whole row opens it
  MouseArea {
    anchors.fill: parent
    enabled: !!root.row && root.row.type === "link"
    cursorShape: Qt.PointingHandCursor
    onClicked: SettingsState.activate(root.row)
  }

  Column {
    id: labels
    anchors.left: parent.left
    // the empty label stands where the control would: the texts end before it too
    anchors.right: empty.visible ? empty.left : ctl.left
    anchors.rightMargin: Theme.space.lg
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.space.xs / 2

    Label {
      width: parent.width
      text: root.row ? root.row.label : ""
      elide: Text.ElideRight
      color: root.rowState !== "" ? Theme.color.off : Theme.color.fgMuted
    }

    Label {
      width: parent.width
      visible: text !== ""
      text: root.error !== "" ? root.error
        : root.rowState === "unavailable" ? "Needs " + root.entry.unavailable
        : root.entry && root.entry.detail ? root.entry.detail
        : root.row && root.row.detail ? root.row.detail : ""
      wrapMode: Text.WordWrap
      font.pixelSize: Theme.size.textSmall
      // a missing tool too, as the Bar page's applets that need one
      color: root.error !== "" || root.rowState === "unavailable" ? Theme.color.warning : Theme.color.off
    }
  }

  Label {
    id: empty
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    visible: root.rowState === "empty"
    text: root.row && root.row.emptyLabel ? root.row.emptyLabel : "None"
    font.pixelSize: Theme.size.textSmall
    color: Theme.color.off
  }

  Loader {
    id: ctl
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    source: root.control
    onLoaded: {
      item.row = Qt.binding(() => root.shownRow)
      item.value = Qt.binding(() => root.value)
      item.entry = Qt.binding(() => root.entry)
    }
  }

  Connections {
    target: ctl.item
    ignoreUnknownSignals: true
    function onActiveFocusChanged() {
      if (ctl.item.activeFocus) {
        root.showHint()
        root.reveal(root)
      } else root.hideHint()
    }
  }
}
