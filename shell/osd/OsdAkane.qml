import QtQuick
import qs
import qs.components

// The OSD in Akane's arrangement (layout.feedback "akane", the canvas's Feedback): a framed icon
// on the left (a 1 px frame, stamp red while the thing is on, `border` when muted or off),
// and at its right
//   value      the label ("Volume") with the number (font.display, ValueText) at the right on
//              the same baseline, the meter (osd.meterSize) under them; muted: "Muted", a
//              greyed number and an empty meter. Microphone and brightness go the same way.
//   state      the label big (ValueText), its status ("on", "off", "BR") small under it
//   workspace  the same, with the workspace's label (kanji) in the frame in place of an icon
// Content is Osd's, the same as the plain card's; only the arrangement is the theme's.
// `card`: the Rectangle this fills (OsdWindow); `meter` is reached by OsdWindow to snap it.
Item {
  id: root

  anchors.fill: parent

  readonly property alias meter: meter
  readonly property bool isValue: Osd.kind === "value"
  readonly property bool isWorkspace: Osd.kind === "workspace"
  readonly property bool off: isValue ? Osd.muted : (!isWorkspace && !Osd.on)
  readonly property color tint: off ? Theme.color.off
                              : !isValue && !isWorkspace && Osd.warning ? Theme.color.warning
                              : Theme.color.fgStrong
  readonly property real dpr: Screen.devicePixelRatio > 0 ? Screen.devicePixelRatio : 1
  function px(v) { return Math.round(v * dpr) / dpr }

  readonly property var titles: ({ volume: "Volume", mic: "Microphone", brightness: "Brightness" })
  readonly property real textX: Theme.osd.padding + Theme.osd.frameSize + Theme.osd.textGap
  readonly property real textWidth: width - textX - Theme.osd.padding

  Rectangle {
    id: frame
    x: Theme.osd.padding
    y: root.px((root.height - height) / 2)
    width: Theme.osd.frameSize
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

  Column {
    x: root.textX
    y: root.px((root.height - height) / 2)
    width: root.textWidth
    spacing: Theme.osd.rowGap

    // value: label · number
    Item {
      visible: root.isValue
      width: parent.width
      height: Math.max(valueLabel.implicitHeight, number.implicitHeight)

      Label {
        id: valueLabel
        anchors.left: parent.left
        anchors.baseline: number.baseline
        text: Osd.muted ? "Muted" : root.titles[Osd.source] || ""
        font.pixelSize: Theme.osd.labelSize
        color: Theme.color.fgSubtle
      }

      ValueText {
        id: number
        anchors.right: parent.right
        text: Osd.muted ? 0 : Math.round(Osd.value * 100)
        pixelSize: Theme.osd.valueSize
        topColor: Osd.muted ? Theme.color.valueMutedTop : Theme.color.valueTop
        bottomColor: Osd.muted ? Theme.color.valueMutedBottom : Theme.color.valueBottom
      }
    }

    BlockMeter {
      id: meter
      visible: root.isValue
      value: Osd.muted ? 0 : Osd.value
      targetSize: Theme.osd.meterSize
      maxWidth: root.textWidth
      fillColor: Theme.color.fg
    }

    // state, workspace: the label big, its status under it
    ValueText {
      visible: !root.isValue
      text: Osd.label
      pixelSize: Theme.osd.titleSize
      maxWidth: root.textWidth
      topColor: root.off ? Theme.color.valueMutedTop : Theme.color.valueTop
      bottomColor: root.off ? Theme.color.valueMutedBottom : Theme.color.valueBottom
    }

    Label {
      visible: !root.isValue && text !== ""
      width: parent.width
      elide: Text.ElideRight
      text: Osd.status
      font.pixelSize: Theme.osd.subSize
      color: Theme.color.off
    }
  }
}
