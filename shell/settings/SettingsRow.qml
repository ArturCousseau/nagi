import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// One declarative row (docs/agents/settings.md, "Rows"): label (color.label) and its detail
// (settings.detailSize; a refused change: the reason in color.warning) on the left, the
// control on the right, at least settings.rowHeight tall. The control is a file per type
// (ToggleControl, SelectSegments / SelectBox, SliderControl, TextControl, FolderControl, LinkControl,
// RowButton, InfoControl, KeysControl; ThemesControl across the row), loaded here. A link row is clickable as a whole. Reached from
// search: color.surfaceAlt behind it for settings.flash ms.
// A row that can't be used (Nav.rowState): a tool it requires is missing ("Needs <cmd>" as
// its detail, in color.warning, no control) or an optionsCommand gave nothing (its emptyLabel in off, where
// the control goes); its label is off. A detailCommand's output (entry.detail) replaces
// the static detail; while it is read its line is kept empty, and so is the control's place, so
// nothing moves when the values come. A view that draws a row itself gives `own` (the
// control), `lead` (something before the label) and `ownDetail`.
Item {
  id: root

  property var row: null
  property Component own: null
  property Component lead: null
  property string ownDetail: ""
  signal reveal(Item item)

  readonly property bool akane: Theme.layout.settings === "akane"
  // the control takes the whole row, without a label (the section's says it)
  readonly property bool across: !!row && row.style === "themes" && rowState === ""
  // what the row shows has been read (a link or a plain button has nothing to read)
  readonly property bool known: !row || own !== null || entry !== undefined || SettingsState.valuesLoaded
                                || row.type === "link" || row.type === "button"

  readonly property var value: row ? SettingsState.valueOf(row) : null
  readonly property var entry: row ? SettingsState.values[row.id] : undefined
  // a select with the options `nagi settings values` gave
  readonly property var shownRow: Nav.withOptions(row, entry)
  readonly property string rowState: Nav.rowState(row, entry)
  // a keys row with `bind` edits that shortcut (HotkeyControl)
  readonly property var bound: row && row.bind ? Shortcuts.byId[row.bind] || null : null
  readonly property string error: row && row.bind && Shortcuts.messages[row.bind] ? Shortcuts.messages[row.bind]
    : row && SettingsState.errors[row.id] ? SettingsState.errors[row.id] : ""
  readonly property bool usable: Nav.enabled(row, SettingsState.values)   // its `enabledWhen`
  readonly property bool absent: !!entry && entry.absent === true   // a folder that isn't there
  readonly property string control: !row || own !== null || rowState !== "" || Nav.waitsForOptions(row, entry) ? ""
    : row.type === "toggle" ? "ToggleControl.qml"
    : row.style === "themes" ? "ThemesControl.qml"
    : row.type === "keys" ? (row.bind ? "HotkeyControl.qml" : "KeysControl.qml")
    : row.type === "select" ? (Nav.selectStyle(shownRow) === "segments" ? "SelectSegments.qml" : "SelectBox.qml")
    : row.type === "slider" ? "SliderControl.qml"
    : row.type === "text" ? "TextControl.qml"
    : row.type === "folder" ? "FolderControl.qml"
    : row.type === "link" ? "LinkControl.qml"
    : row.type === "button" ? "RowButton.qml"
    : row.type === "info" ? "InfoControl.qml" : ""

  implicitHeight: across ? Math.max(ctl.height, Theme.settings.themeHeight) + (labels.visible ? labels.implicitHeight : 0) + 2 * Theme.settings.rowGap
                : Math.max(Theme.settings.rowHeight, labels.implicitHeight + Theme.settings.rowGap)

  readonly property bool controlFocused: !!ctl.item && ctl.item.activeFocus
  function focusControl() {
    if (ctl.item) ctl.item.forceActiveFocus()
  }

  // the `nagi` line in the header while the row is hovered or its control focused
  readonly property string line: Nav.rowCommand(SettingsState.current, root.shownRow, root.value)
  property string hinted: ""       // the line it put in the header
  function showHint() { SettingsState.hint = root.hinted = root.line }
  function hideHint() {
    if (SettingsState.hint === root.hinted) SettingsState.hint = ""
    root.hinted = ""
  }
  // its value came or changed
  onLineChanged: if (hinted !== "" && SettingsState.hint === hinted) showHint()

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
  onVisibleChanged: root._flash()
  function _flash() {
    if (!root.visible || !root.row || SettingsState.flashRow !== root.row.id) return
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
    visible: !root.across || root.error !== ""
    x: before.item ? before.width + Theme.settings.leadGap : 0
    // the empty label stands where the control would: the texts end before it too
    width: root.across ? root.width : Math.max(0, (empty.visible ? empty.x : ctl.x) - Theme.space.lg - x)
    y: root.across ? root.height - height : (root.height - height) / 2
    spacing: Theme.settings.detailGap

    Label {
      visible: !root.across
      width: parent.width
      text: root.row ? root.row.label : ""
      elide: Text.ElideRight
      font.pixelSize: Theme.settings.rowSize
      color: root.rowState !== "" || !root.usable || Nav.isIdle(root.row, root.entry) ? Theme.color.off : Theme.color.label
    }

    Label {
      width: parent.width
      visible: text !== ""
      text: root.error !== "" ? root.error
        : root.rowState === "unavailable" ? "Needs " + root.entry.unavailable
        : root.ownDetail !== "" ? root.ownDetail
        : root.absent ? root.entry.detail + " · not there yet, it is made when first used"
        : root.bound && root.bound.reason !== "" ? root.bound.reason
        : root.entry && root.entry.detail ? root.entry.detail
        : Nav.countText(root.row, root.entry) !== "" ? Nav.countText(root.row, root.entry)
        : root.row && root.row.detail ? root.row.detail
        : root.row && (root.row.detailCommand || root.row.count) && !root.entry ? " " : ""
      wrapMode: Text.WordWrap
      font.pixelSize: Theme.settings.detailSize
      // a missing tool too, as the Bar page's applets that need one
      color: root.error !== "" || root.rowState === "unavailable" || root.absent ? Theme.color.warning
           : root.akane ? Theme.color.off : Theme.color.fgSubtle
    }
  }

  Label {
    id: empty
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    visible: root.rowState === "empty"
    text: root.row && root.row.emptyLabel ? root.row.emptyLabel : "None"
    font.pixelSize: Theme.settings.controlSize
    color: Theme.color.off
  }

  Loader {
    id: before
    anchors.verticalCenter: parent.verticalCenter
    sourceComponent: root.lead
  }

  Loader {
    id: ownSlot
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    sourceComponent: root.own
  }

  Loader {
    id: ctl
    readonly property real wanted: root.own ? ownSlot.width : item ? item.implicitWidth : 0
    x: root.width - width
    y: root.across ? Theme.settings.rowGap : (root.height - height) / 2
    width: root.across ? root.width : wanted
    source: root.control
    enabled: root.usable
    opacity: !root.known ? 0 : root.usable ? 1 : Theme.settings.offOpacity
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
