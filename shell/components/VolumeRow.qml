import QtQuick
import Quickshell
import qs

// Volume line for the applet panels: number (font.display, applet.valueSize) in a fixed-width
// column that fits "100", then a BlockMeter. The column is snapped to whole physical
// px, so every VolumeRow puts its meter at the same x whatever the number of digits.
// Click or drag asks for what BlockMeter.fractionAt says: whole blocks, or with a smooth style
// (`fine`) steps of 1 % from 0; scroll asks for ±1 step
// (natural scrolling aware, touchpad deltas add up to a notch). The owner applies it:
//   onSetRequested: fraction => …      onStepRequested: direction => …  (+1 / -1)
// Muted: number color.offMuted, meter BlockMeter.mutedColor.
// Read-only use (battery): interactive: false (no click, drag or scroll), a unit after
// the number ("%", applet.unitSize, on the number's baseline), meterColor for the fill,
// and aligned: false: no fixed column. The meter (applet.blockSize) is applet.valueGap after
// the number's column.
// Theme.layout.headline:
//   inline   the number beside the blocks (above)
//   stacked  the number big on top (ValueText: applet.headlineSize, or headlineSmallSize when
//            `secondary`; the unit at headlineUnitSize), `caption` at its right on its baseline
//            (applet.secondarySize, captionColor), the meter under it, applet.valueGap apart
//            (blocks applet.headlineBlockSize; secondary: blockSize). The owner hides the label
//            or line it shows as the caption (PanelSection.labelInHeadline; battery's status).
// Theme.layout.meter full: the meter takes the whole width (BlockMeter).
// Settings › Sound uses the same line with its own sizes (arrangement, numberSize, meterSize,
// meterWidth, numberColumn) and a third arrangement, `beside`: the big number (ValueText) in
// a column, the meter beside it, the caption after the meter. `released`: a click or a drag
// on the meter ended.
Item {
  id: root

  property string arrangement: Theme.layout.headline
  readonly property bool stacked: arrangement === "stacked"
  readonly property bool beside: arrangement === "beside"
  // inline / beside: the number's size; 0: the panel's
  property int numberSize: 0
  property int meterSize: 0
  property real meterWidth: 0     // 0: what the parent has left
  property real numberColumn: 0   // beside: the number's column
  property int captionSize: Theme.applet.secondarySize
  // stacked: the text at the number's right ("output", "3 h 40 min left")
  property string caption: ""
  property color captionColor: Theme.color.off
  // stacked: the smaller headline (the input under the output)
  property bool secondary: false
  property real value: 0          // 0–1
  property bool muted: false
  property bool interactive: true
  property string unit: ""
  property bool aligned: true
  property color meterColor: Theme.color.fg
  // a smooth meter (Theme.meter.style bar | slider): what is asked for isn't to be rounded to a step
  readonly property alias fine: meter.smooth
  signal setRequested(real fraction)
  signal released()
  signal stepRequested(int direction)

  readonly property real dpr: QsWindow.window ? QsWindow.window.devicePixelRatio : 1
  // aligned: the fixed column that fits "100"; else the number + unit as drawn
  readonly property real numberWidth: Math.ceil((aligned ? widest.advanceWidth
                                                 : number.implicitWidth + unitLabel.implicitWidth) * dpr) / dpr
  readonly property real gap: Theme.applet.valueGap

  readonly property real besideX: Math.ceil(Math.max(numberColumn, big.implicitWidth + gap) * dpr) / dpr

  implicitWidth: stacked ? (parent ? parent.width : big.implicitWidth)
               : beside ? besideX + meter.width + (besideCaption.visible ? gap + besideCaption.implicitWidth : 0)
               : numberWidth + gap + meter.width
  implicitHeight: stacked ? big.baselineOffset + gap + meter.height
                : beside ? Math.max(big.implicitHeight, meter.height)
                : Math.max(number.implicitHeight, meter.height)

  TextMetrics {
    id: widest
    text: "100"
    font: number.font
  }

  // ---------------------------------------------------------------- stacked
  Row {
    id: big
    visible: root.stacked || root.beside
    baselineOffset: bigNumber.baselineOffset

    ValueText {
      id: bigNumber
      text: Math.round(root.value * 100)
      pixelSize: root.numberSize > 0 ? root.numberSize
               : root.secondary ? Theme.applet.headlineSmallSize : Theme.applet.headlineSize
      topColor: root.muted ? Theme.color.valueMutedTop : Theme.color.valueTop
      bottomColor: root.muted ? Theme.color.valueMutedBottom : Theme.color.valueBottom
    }

    ValueText {
      visible: root.unit !== ""
      anchors.baseline: bigNumber.baseline
      text: root.unit
      pixelSize: root.secondary ? Theme.applet.headlineSmallSize : Theme.applet.headlineUnitSize
      topColor: bigNumber.topColor
      bottomColor: bigNumber.bottomColor
    }
  }

  Label {
    visible: root.stacked && root.caption !== ""
    anchors.right: parent.right
    anchors.left: big.right
    anchors.leftMargin: Theme.applet.iconGap
    horizontalAlignment: Text.AlignRight
    elide: Text.ElideRight
    y: big.baselineOffset - baselineOffset
    text: root.caption
    font.pixelSize: Theme.applet.secondarySize
    color: root.captionColor
  }

  Label {
    id: besideCaption
    visible: root.beside && root.caption !== ""
    x: meter.x + meter.width + root.gap
    anchors.verticalCenter: meter.verticalCenter
    text: root.caption
    font.pixelSize: root.captionSize
    color: root.captionColor
  }

  // ---------------------------------------------------------------- inline
  Label {
    id: number
    visible: !root.stacked && !root.beside
    anchors.verticalCenter: parent.verticalCenter
    text: Math.round(root.value * 100)
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: root.numberSize > 0 ? root.numberSize : Theme.applet.valueSize
    color: root.muted ? Theme.color.offMuted : Theme.color.fg
  }

  Label {
    id: unitLabel
    visible: !root.stacked && !root.beside && root.unit !== ""
    x: number.implicitWidth
    anchors.baseline: number.baseline
    text: root.unit
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: Theme.applet.unitSize
    color: number.color
  }

  BlockMeter {
    id: meter
    x: root.stacked ? 0 : root.beside ? root.besideX : root.numberWidth + root.gap
    // whole physical px, so the glyph grid starts on a pixel boundary
    y: Math.round((root.stacked ? big.baselineOffset + root.gap : (root.height - height) / 2) * root.dpr) / root.dpr
    value: root.value
    targetSize: root.meterSize > 0 ? root.meterSize
              : root.stacked && !root.secondary ? Theme.applet.headlineBlockSize : Theme.applet.blockSize
    // what is left of the panel's content after the number (the widest one, so the count
    // doesn't change with the value); stacked: the whole width
    maxWidth: root.meterWidth > 0 ? root.meterWidth : !root.parent ? 0 : root.stacked ? root.parent.width
            : root.parent.width - Math.ceil((widest.advanceWidth + (root.unit !== "" ? unitLabel.implicitWidth : 0)) * root.dpr) / root.dpr - root.gap
    fillColor: root.muted ? mutedColor : root.meterColor
    settable: root.interactive
    held: area.pressed

    MouseArea {
      id: area
      // a thin line is as easy to hit as the blocks (meter.hit; it takes no room in the layout)
      readonly property real more: meter.smooth ? Math.max(0, Theme.meter.hit - meter.height) / 2 : 0
      anchors.fill: parent
      anchors.topMargin: -more
      anchors.bottomMargin: -more
      enabled: root.interactive
      visible: root.interactive
      cursorShape: Qt.PointingHandCursor
      preventStealing: true
      onReleased: root.released()
      onCanceled: root.released()
      property real acc: 0
      function setFrom(x) { root.setRequested(meter.fractionAt(x)) }
      onPressed: mouse => setFrom(mouse.x)
      onPositionChanged: mouse => { if (pressed) setFrom(mouse.x) }
      onWheel: wheel => {
        acc += wheel.inverted ? -wheel.angleDelta.y : wheel.angleDelta.y
        while (Math.abs(acc) >= 120) {
          root.stepRequested(acc > 0 ? 1 : -1)
          acc -= acc > 0 ? 120 : -120
        }
      }
    }
  }
}
