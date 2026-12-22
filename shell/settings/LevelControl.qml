import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// The level of an audio section (AudioView): the audio panel's line (VolumeRow: the number
// and the blocks). layout.settings plain: a row (the label, the line at the right); akane:
// the big number, the blocks, the label after them; `secondary` (the input) smaller. Muted:
// greyed. Drag or click on the blocks, scroll, ←→: the row's step. What is being set stays on
// screen until it is written (on release; scroll and keys after a pause), so the page's
// reading every `refresh` seconds never pulls it back.
Item {
  id: root

  property var row: null
  property bool muted: false
  property bool secondary: false

  readonly property bool akane: Theme.layout.settings === "akane"
  readonly property var value: row ? SettingsState.valueOf(row) : null
  property var shown: null
  readonly property var current: shown !== null ? shown : value
  readonly property string error: row && SettingsState.errors[row.id] ? SettingsState.errors[row.id] : ""

  implicitHeight: (akane ? line.implicitHeight + Theme.settings.rowGap : Math.max(Theme.settings.rowHeight, line.implicitHeight))
                  + (note.visible ? note.implicitHeight : 0)
  activeFocusOnTab: true

  function stepBy(dir) {
    root.shown = Nav.stepSlider(root.row, root.current, dir)
    writeLater.restart()
  }
  function commit() {
    writeLater.stop()
    if (root.shown === null) return
    SettingsState.set(root.row, root.shown)
    root.shown = null
  }
  function hint() { return Nav.rowCommand(SettingsState.current, root.row, root.current) }

  Keys.onLeftPressed: root.stepBy(-1)
  Keys.onRightPressed: root.stepBy(1)
  onActiveFocusChanged: SettingsState.hint = activeFocus ? root.hint() : ""

  HoverHandler {
    onHoveredChanged: SettingsState.hint = hovered ? root.hint() : ""
  }

  Timer {
    id: writeLater
    interval: 400
    onTriggered: root.commit()
  }

  Item {
    id: box
    width: parent.width
    height: parent.height - (note.visible ? note.implicitHeight : 0)

    Label {
      visible: !root.akane
      anchors.verticalCenter: parent.verticalCenter
      text: root.row ? root.row.label : ""
      font.pixelSize: Theme.settings.rowSize
      color: Theme.color.label
    }

    VolumeRow {
      id: line
      x: root.akane ? 0 : box.width - width
      anchors.verticalCenter: parent.verticalCenter
      width: implicitWidth
      height: implicitHeight
      arrangement: root.akane ? "beside" : "inline"
      numberSize: root.secondary ? Theme.settings.levelSmallNumberSize : Theme.settings.levelNumberSize
      meterSize: root.secondary ? Theme.settings.levelSmallBlockSize : Theme.settings.levelBlockSize
      meterWidth: root.secondary ? Theme.settings.levelSmallMeterWidth : Theme.settings.levelMeterWidth
      numberColumn: Theme.settings.levelColumn
      secondary: root.secondary
      caption: root.akane && root.row ? root.row.label.toLowerCase() : ""
      captionSize: Theme.settings.detailSize
      captionColor: Theme.color.off
      value: Number(root.current || 0) / 100
      muted: root.muted
      opacity: root.value === null ? 0 : 1
      onSetRequested: fraction => {
        root.forceActiveFocus()
        writeLater.stop()
        root.shown = Nav.snap(root.row, fraction * 100)
      }
      onReleased: root.commit()
      onStepRequested: direction => root.stepBy(direction)
    }
  }

  Label {
    id: note
    visible: root.error !== ""
    anchors.bottom: parent.bottom
    text: root.error
    font.pixelSize: Theme.settings.detailSize
    color: Theme.color.warning
  }

  FocusRing { shown: root.activeFocus }
}
