import QtQuick
import QtQuick.Effects
import Quickshell
import qs

// Pixel switch, panel.switchWidth × panel.switchHeight (`small`: panel.switchSmall*; `applet`:
// the applet panels' applet.switch*, header 52×20, small 36×16): a 1 px outline around a square
// solid knob and a dotted (░-like) empty part.
//   on:  knob on the right in color.active, outline color.fgSubtle
//   off: knob on the left in color.offMuted, outline color.border
// The dots are color.border, one every other font pixel (2 physical px at 1.5, like
// the block meter), inset by two of those pixels, snapped to physical pixels.
// Click emits toggled(); the owner flips `checked`.
Item {
  id: root

  property bool checked: false
  property bool small: false
  property bool applet: false
  // a size of its own (0: the ones above): Settings
  property int wide: 0
  property int tall: 0
  signal toggled()

  readonly property int w: wide > 0 ? wide : applet ? (small ? Theme.applet.switchSmallWidth : Theme.applet.switchWidth)
                         : small ? Theme.panel.switchSmallWidth : Theme.panel.switchWidth
  readonly property int h: tall > 0 ? tall : applet ? (small ? Theme.applet.switchSmallHeight : Theme.applet.switchHeight)
                         : small ? Theme.panel.switchSmallHeight : Theme.panel.switchHeight

  readonly property real dpr: QsWindow.window ? QsWindow.window.devicePixelRatio : 1
  readonly property int line: Theme.size.dividerWidth
  readonly property int knob: h - 2 * line
  readonly property int rest: w - 2 * line - knob

  implicitWidth: w
  implicitHeight: h

  // outline
  Rectangle {
    anchors.fill: parent
    color: "transparent"
    radius: Theme.radius.chip
    border.width: root.line
    border.color: root.checked ? Theme.color.fgSubtle : Theme.color.border
  }

  Rectangle {
    x: root.line + (root.checked ? root.rest : 0)
    y: root.line
    width: root.knob
    height: root.knob
    radius: Theme.radius.chip
    color: root.checked ? Theme.color.active : Theme.color.offMuted
    // applet.switchGlow > 0 (Akane): the red knob glows
    // (not where it is drawn by software, with no effects: the knob would go too)
    layer.enabled: root.checked && root.applet && Theme.applet.switchGlow > 0 && GraphicsInfo.api !== GraphicsInfo.Software
    layer.effect: MultiEffect {
      autoPaddingEnabled: true
      shadowEnabled: true
      shadowColor: Theme.color.active
      shadowOpacity: Theme.applet.switchGlowOpacity
      shadowBlur: Math.min(1, Theme.applet.switchGlow / 16)
    }
  }

  // dotted empty part: a dot of `unit` every 2 units, rows offset (░), inset 2 units
  Item {
    id: dots
    readonly property real unit: Math.max(1, Math.round(root.dpr * 4 / 3)) / root.dpr
    readonly property int cols: Math.max(0, Math.floor((root.rest / unit - 4) / 2))
    readonly property int rows: Math.max(0, Math.floor((root.knob / unit - 4) / 2))

    x: root.line + (root.checked ? 0 : root.knob) + 2 * unit
    y: root.line + 2 * unit
    width: root.rest - 4 * unit
    height: root.knob - 4 * unit
    clip: true

    Repeater {
      model: dots.cols * dots.rows
      Rectangle {
        required property int index
        readonly property int row: Math.floor(index / dots.cols)
        x: dots.unit * (2 * (index % dots.cols) + row % 2)
        y: dots.unit * 2 * row
        width: dots.unit
        height: dots.unit
        color: Theme.color.border
      }
    }
  }

  MouseArea {
    anchors.fill: parent
    anchors.margins: -Theme.space.xs
    cursorShape: Qt.PointingHandCursor
    onClicked: root.toggled()
  }
}
