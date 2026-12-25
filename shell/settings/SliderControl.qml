import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// A slider row's control, settings.controlWidth wide: the value (font.display,
// settings.controlSize, fg; not set: "—" in off, or the theme's (`themeValue`), in off too), then a track (size.dividerWidth,
// color.border; the part up to the value fgSubtle) with a square knob (settings.sliderKnob,
// fg). Drag or click: written on release. ←→ step (written after a pause).
Item {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  // while dragging or stepping: the value shown, not yet written
  property var shown: null
  readonly property bool unset: shown === null && (value === null || value === "")
  // what applies while nothing is set: a theme token
  readonly property var themeValue: {
    const at = row && row.themeValue ? row.themeValue.split(".") : null
    return at && Theme[at[0]] && typeof Theme[at[0]][at[1]] === "number" ? Theme[at[0]][at[1]] : null
  }
  readonly property var current: shown !== null ? shown : unset ? themeValue : value

  implicitWidth: Theme.settings.controlWidth
  implicitHeight: Theme.settings.controlHeight
  activeFocusOnTab: true

  function stepBy(dir) {
    root.shown = Nav.stepSlider(root.row, root.current, dir)
    writeLater.restart()
  }
  function commit() {
    if (root.shown === null) return
    const v = root.shown
    SettingsState.set(root.row, v)
    root.shown = null
  }

  Keys.onLeftPressed: root.stepBy(-1)
  Keys.onRightPressed: root.stepBy(1)

  Timer {
    id: writeLater
    interval: 400
    onTriggered: root.commit()
  }

  Label {
    id: valueLabel
    width: Theme.settings.sliderValueWidth
    anchors.verticalCenter: parent.verticalCenter
    horizontalAlignment: Text.AlignRight
    text: root.current === null || root.current === "" ? "—" : String(root.current)
    font.family: Theme.font.display
    font.pixelSize: Theme.settings.controlSize
    color: root.unset ? Theme.color.off : Theme.color.fgStrong
  }

  Item {
    id: track
    anchors.left: valueLabel.right
    anchors.leftMargin: Theme.settings.sliderValueGap
    anchors.right: parent.right
    anchors.top: parent.top
    anchors.bottom: parent.bottom

    readonly property real span: width - Theme.settings.sliderKnob
    readonly property real fraction: root.row ? Nav.sliderFraction(root.row, root.current) : 0

    Rectangle {
      x: Theme.settings.sliderKnob / 2
      width: track.span
      height: Theme.size.dividerWidth
      anchors.verticalCenter: parent.verticalCenter
      color: Theme.color.border
    }
    Rectangle {
      x: Theme.settings.sliderKnob / 2
      width: track.span * track.fraction
      height: Theme.size.dividerWidth
      anchors.verticalCenter: parent.verticalCenter
      visible: !root.unset
      color: Theme.color.fgSubtle
    }
    Rectangle {
      x: track.span * track.fraction
      width: Theme.settings.sliderKnob
      height: Theme.settings.sliderKnob
      anchors.verticalCenter: parent.verticalCenter
      radius: Theme.radius.chip
      color: root.unset ? Theme.color.offMuted : Theme.color.fg
    }

    MouseArea {
      anchors.fill: parent
      cursorShape: Qt.PointingHandCursor
      preventStealing: true
      function at(mx) {
        const f = Math.min(1, Math.max(0, (mx - Theme.settings.sliderKnob / 2) / track.span))
        root.shown = Nav.snap(root.row, root.row.min + f * (root.row.max - root.row.min))
      }
      onPressed: mouse => {
        root.forceActiveFocus()
        writeLater.stop()
        at(mouse.x)
      }
      onPositionChanged: mouse => { if (pressed) at(mouse.x) }
      onReleased: root.commit()
    }
  }

  FocusRing { shown: root.activeFocus }
}
