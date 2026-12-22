import QtQuick
import qs

// layout.connection headline (44c): the current Wi-Fi network / Bluetooth device as the head of
// the panel's body: its name big (font.display, ValueText's gradient; muted when nothing is
// connected), the state under it (`lead` + `strong` highlighted + `tail`), then the actions (the
// default property: Buttons), then a divider edge to edge. Same data and actions as the list's
// row, only somewhere else (the Shizuka layout draws none of this: the owner shows it only when
// Theme.layout.connection is headline).
//   drawn only with a connection (44c2): nothing connected, the owner draws no block at all
//   name: from applet.connectionLongName letters on, applet.connectionSmallSize; still too wide: elided
// The height only grows while the panel is open: a connection that drops under the pointer
// doesn't pull the list up.
Item {
  id: root

  property string name: ""
  property string lead: ""
  property string strong: ""
  property string tail: ""
  property bool error: false
  property bool dimmed: false
  default property alias buttons: buttonRow.data
  // a page's own sizes (Settings); the line under it and the room for it, the panel's
  property int nameSize: Theme.applet.connectionSize
  property int smallNameSize: Theme.applet.connectionSmallSize
  property int nameHeight: Theme.applet.connectionHeight
  property int stateSize: Theme.applet.secondarySize
  property int buttonHeight: Theme.button.height
  property bool footLine: true

  readonly property bool long: name.length >= Theme.applet.connectionLongName
  readonly property real natural: titleBox.height + stateLabel.implicitHeight + Theme.applet.itemGap / 6
                                  + Theme.applet.itemGap + root.buttonHeight + 2
  property real held: 0
  onNaturalChanged: held = Math.max(held, natural)

  width: parent ? parent.width : 0
  implicitHeight: held + (footLine ? 2 * Theme.applet.sectionGap + Theme.size.dividerWidth : 0)

  Item {
    id: titleBox
    width: parent.width
    height: root.nameHeight

    ValueText {
      anchors.verticalCenter: parent.verticalCenter
      text: root.name
      pixelSize: root.long ? root.smallNameSize : root.nameSize
      maxWidth: parent.width
      topColor: !root.dimmed ? Theme.color.valueTop : Theme.color.valueMutedTop
      bottomColor: !root.dimmed ? Theme.color.valueBottom : Theme.color.valueMutedBottom
    }
  }

  Label {
    id: stateLabel
    anchors.top: titleBox.bottom
    anchors.topMargin: Theme.applet.itemGap / 6
    width: parent.width
    elide: Text.ElideRight
    textFormat: Text.StyledText
    font.pixelSize: root.stateSize
    color: root.error ? Theme.color.warning : Theme.color.fgMuted
    text: root.lead + (root.strong !== "" ? "<font color=\"" + Theme.color.fgStrong + "\">" + root.strong + "</font>" : "") + root.tail
  }

  Row {
    id: buttonRow
    anchors.top: stateLabel.bottom
    anchors.topMargin: Theme.applet.itemGap
    spacing: Theme.applet.connectionButtonGap
  }

  Divider {
    visible: root.footLine
    horizontal: true
    bleed: Theme.applet.paddingX
    width: parent.width
    y: root.held + Theme.applet.sectionGap
  }
}
