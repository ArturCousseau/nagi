import QtQuick
import qs

// A section of an applet panel's body (35b): an optional 1 px divider (applet.sectionGap
// above and below), a small label (applet.labelSize, color.off; `dimmed`: offMuted), then
// the rows (the default property), applet.itemGap apart (also under the label).
// The owner decides `visible` (a section shows only when it has items).
// The divider follows Theme.layout.divider (line: edge to edge, past applet.paddingX).
// `labelInHeadline`: the section's first row is a VolumeRow that shows the label as its
// caption when Theme.layout.headline is stacked; the label line is then left out.
Column {
  id: root

  property string label: ""
  property bool labelInHeadline: false
  readonly property bool labelShown: label !== "" && !(labelInHeadline && Theme.layout.headline === "stacked")
  property bool divider: false
  property bool dimmed: false
  default property alias rows: rowsColumn.data

  width: parent ? parent.width : 0

  Item {
    visible: root.divider
    width: parent.width
    height: visible ? 2 * Theme.applet.sectionGap + Theme.size.dividerWidth : 0

    Divider {
      horizontal: true
      bleed: Theme.applet.paddingX
      width: parent.width
      y: Theme.applet.sectionGap
    }
  }

  Label {
    visible: root.labelShown
    text: root.label
    bottomPadding: Theme.applet.itemGap
    font.pixelSize: Theme.applet.labelSize
    color: root.dimmed ? Theme.color.offMuted : Theme.color.off
  }

  Column {
    id: rowsColumn
    width: parent.width
    spacing: Theme.applet.itemGap
  }
}
