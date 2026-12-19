import QtQuick
import qs

// A sentence with a number in it that counts down: "Shuts down by itself in 7 seconds."
// (the dialogs, the keep card). The text is `before`, `number`, `after`; plain, one wrapped
// line with the number in bold `fg`; layout.dialog "akane": the number big (dialog.countSize,
// ValueText) with the two halves on its baseline.
Item {
  id: root

  property string before: ""
  property int number: 0
  property string after: ""
  readonly property bool akane: Theme.layout.dialog === "akane"

  implicitHeight: akane ? Theme.dialog.countSize : plain.implicitHeight

  Label {
    id: plain
    visible: !root.akane
    width: root.width
    wrapMode: Text.Wrap
    textFormat: Text.StyledText
    color: Theme.color.fgMuted
    text: root.before + " <b><font color=\"" + Theme.color.fg.toString() + "\">" + root.number + "</font></b> " + root.after
  }

  Label {
    visible: root.akane
    id: beforeLabel
    anchors.baseline: bigNumber.baseline
    text: root.before
    font.pixelSize: Theme.dialog.bodySize
    color: Theme.color.fgMuted
  }

  ValueText {
    id: bigNumber
    visible: root.akane
    anchors.bottom: parent.bottom
    // the glyphs' empty line space below the baseline stays outside the line
    anchors.bottomMargin: -Math.round(Theme.dialog.countSize * 0.2)
    x: beforeLabel.width + Theme.dialog.countGap
    text: root.number
    pixelSize: Theme.dialog.countSize
  }

  Label {
    visible: root.akane
    x: bigNumber.x + bigNumber.width + Theme.dialog.countGap
    anchors.baseline: bigNumber.baseline
    text: root.after
    font.pixelSize: Theme.dialog.bodySize
    color: Theme.color.fgMuted
  }
}
