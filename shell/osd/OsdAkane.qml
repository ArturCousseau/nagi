import QtQuick
import qs
import qs.components

// The OSD in Akane's arrangement (layout.feedback "akane"), one grid (44d2, the approved sketch):
//   margin     osd.padding, the same on the four sides of the card
//   frame      a square at the left, the card's whole height inside the margin
//              (osd.height − 2 × padding), a 1 px line (osd.markBorder): stamp red while the
//              thing is on, `border` when muted or off; the icon (or the workspace's kanji) in it
//   column     at the right of the frame, one margin away, to the right margin; exactly as tall
//              as the frame
//   value      top row: the label ("Volume") at the left and the number at the right, the
//              same size (osd.labelSize) on one baseline, the top of the text on the frame's
//              top; under it the meter, the column's whole width (label start → number end),
//              its bottom on the frame's bottom, as tall as the room left after the row and
//              osd.rowGap allows (a crisp pixel-font size, never under osd.meterMin).
//              Muted: the same, all grey, number 0, the meter empty.
//   state      the label big (ValueText) and its status small under it, centred on the frame's
//   workspace  height; the workspace's kanji in the frame in place of an icon
// Content is Osd's, the same as the plain card's; only the arrangement is the theme's.
// `meter` is reached by OsdWindow to snap it; `dpr` is the window's scale (OsdWindow: Screen
// read 1 here at scale 1.5).
Item {
  id: root

  anchors.fill: parent

  property real dpr: 1
  function px(v) { return Math.round(v * dpr) / dpr }

  readonly property alias meter: meter
  readonly property bool isValue: Osd.kind === "value"
  readonly property bool isWorkspace: Osd.kind === "workspace"
  readonly property bool off: isValue ? Osd.muted : (!isWorkspace && !Osd.on)
  readonly property color tint: off ? Theme.color.off
                              : !isValue && !isWorkspace && Osd.warning ? Theme.color.warning
                              : Theme.color.fgStrong

  readonly property var titles: ({ volume: "Volume", mic: "Microphone", brightness: "Brightness" })

  // the grid
  readonly property real pad: Theme.osd.padding
  readonly property real frameSize: height - 2 * pad
  readonly property real colX: pad + frameSize + pad
  readonly property real colWidth: width - colX - pad

  // the top row's text above its baseline (the highest of label and number), so its top lands
  // on the frame's top
  TextMetrics {
    id: labelInk
    font: valueLabel.font
    text: valueLabel.text
  }
  TextMetrics {
    id: numberInk
    font.family: Theme.font.display
    font.weight: Theme.font.displayBoldWeight
    font.pixelSize: Theme.osd.labelSize
    text: String(number.text)
  }
  readonly property real ascent: Math.max(-labelInk.tightBoundingRect.y, -numberInk.tightBoundingRect.y)
  readonly property real baselineY: px(pad + ascent)

  // the meter's size: the biggest crisp pixel-font size (physical px a multiple of 11, as
  // BlockMeter wants) whose line fits the room under the row; none fits: the smallest one at
  // least osd.meterMin tall
  FontMetrics {
    id: mono
    font.family: Theme.font.blocks
    font.pixelSize: 100
  }
  readonly property real meterRoom: frameSize - ascent - Theme.osd.rowGap
  readonly property int meterTarget: {
    const ratio = mono.height / 100
    if (!(ratio > 0)) return 0
    let fit = 0, least = 0
    for (let k = 1; k <= 12; k++) {
      const size = 11 * k / dpr
      const h = size * ratio
      if (h < Theme.osd.meterMin) continue
      if (least === 0) least = size
      if (h <= meterRoom + 0.01) fit = size
    }
    return Math.round(fit || least)
  }

  Rectangle {
    id: frame
    x: root.px(root.pad)
    y: root.px(root.pad)
    width: root.px(root.frameSize)
    height: width
    color: Theme.color.bg
    border.width: Theme.osd.markBorder
    border.color: root.off ? Theme.color.border : Theme.color.active

    Icon {
      anchors.centerIn: parent
      visible: !root.isWorkspace
      name: Osd.icon
      size: Theme.osd.frameIcon
      color: root.tint
    }

    Label {
      anchors.centerIn: parent
      visible: root.isWorkspace
      text: Osd.frame
      font.family: Theme.font.display
      font.weight: Theme.font.displayWeight
      font.pixelSize: Theme.osd.frameIcon
      color: root.tint
    }
  }

  // ------------------------------------------------------------ value

  Label {
    id: valueLabel
    visible: root.isValue
    x: root.px(root.colX)
    y: root.baselineY - baselineOffset
    text: Osd.muted ? "Muted" : root.titles[Osd.source] || ""
    font.pixelSize: Theme.osd.labelSize
    color: Osd.muted ? Theme.color.off : Theme.color.fgSubtle
  }

  ValueText {
    id: number
    visible: root.isValue
    x: root.px(root.colX + root.colWidth - width)
    y: root.baselineY - baselineOffset
    text: Osd.muted ? 0 : Math.round(Osd.value * 100)
    pixelSize: Theme.osd.labelSize
    topColor: Osd.muted ? Theme.color.valueMutedTop : Theme.color.valueTop
    bottomColor: Osd.muted ? Theme.color.valueMutedBottom : Theme.color.valueBottom
  }

  // the column's whole width: as many blocks as cover it, the last one cut at the number's end
  // (the shade glyphs fill their advance, so the cut doesn't show)
  Item {
    visible: root.isValue
    x: root.px(root.colX)
    y: root.px(root.pad + root.frameSize) - height
    width: root.px(root.colWidth)
    height: meter.height
    clip: true

    BlockMeter {
      id: meter
      screenScale: root.dpr
      span: root.colWidth
      targetSize: root.meterTarget
      blocks: blockAdvance > 0 ? Math.ceil(root.colWidth / blockAdvance - 0.001) : 14
      value: Osd.muted ? 0 : Osd.value
      fillColor: Osd.muted ? Theme.color.off : Theme.color.fg
    }
  }

  // ------------------------------------------------------------ state, workspace

  Column {
    visible: !root.isValue
    x: root.px(root.colX)
    y: root.px(root.pad + (root.frameSize - height) / 2)
    width: root.colWidth

    ValueText {
      text: Osd.label
      pixelSize: Theme.osd.titleSize
      maxWidth: root.colWidth
      topColor: root.off ? Theme.color.valueMutedTop : Theme.color.valueTop
      bottomColor: root.off ? Theme.color.valueMutedBottom : Theme.color.valueBottom
    }

    Label {
      visible: text !== ""
      width: parent.width
      elide: Text.ElideRight
      text: Osd.status
      font.pixelSize: Theme.osd.subSize
      color: Theme.color.off
    }
  }
}
