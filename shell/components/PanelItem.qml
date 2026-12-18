import QtQuick
import qs

// One item of an applet panel's section (35b): the name (applet.itemSize), the stamp after it
// when `chosen` (applet.markGap), `meta` on the right (applet.metaSize, color.off), then the
// `trailing` items (icon buttons, a small switch: the default property), right aligned.
// `below`: a second line under the name (Bluetooth's battery). `leading`: an item before the
// name, applet.iconGap from it (the workspaces' cell).
// A click on the item (the name) is `clicked` (the main action: connect / disconnect / go);
// the trailing items take their own clicks. Hover: surfaceAlt behind, past the content.
// Colors: `tint` (default color.item); `dimmed` (the panel is off): name color.off, stamp
// hollow; `clickable: false`: no hover, no pointer.
// Theme.layout.focus:
//   marker  the stamp after the chosen one's name; hover: surfaceAlt behind
//   square  the stamp only after the chosen one's name; the chosen one, and the one under the
//           pointer or with the keyboard focus, in color.fgStrong (a tint of its own stays);
//           no band behind; `markOnHover` (menus with no current item): the stamp follows the
//           pointer / keyboard focus instead
Item {
  id: root

  property string text: ""
  property string meta: ""
  property bool chosen: false
  // arrangement (Theme.layout): the current network / device as an item (connection) and the
  // marker of the current / focused one (focus); connection: only row is drawn (44c)
  readonly property string connection: Theme.layout.connection
  readonly property string focusStyle: Theme.layout.focus
  readonly property bool square: focusStyle === "square"
  // action menus with no "current" item (the Nagi menu, 44c2): square: the stamp follows the
  // item under the pointer or with the keyboard focus
  property bool markOnHover: false
  // the stamp marks only the chosen one; square: hovered / focused only lights the name
  readonly property bool marked: chosen || markOnHover && square && clickable && (area.containsMouse || activeFocus)
  readonly property bool lit: chosen || square && clickable && (area.containsMouse || activeFocus)
  property bool dimmed: false
  property bool clickable: true
  // meta and trailing items centred over both lines (a button beside a two-line item)
  property bool centered: false
  property color tint: Theme.color.item
  property color metaColor: Theme.color.off
  property Item leading: null
  default property alias trailing: trail.data
  property alias below: belowColumn.data
  readonly property alias hovered: area.containsMouse
  signal clicked()

  width: parent ? parent.width : 0
  implicitHeight: Math.max(texts.implicitHeight, leadBox.height, trail.implicitHeight)

  // hover: half the gap above and below, space.sm past the sides
  Rectangle {
    x: -Theme.space.sm
    y: -Theme.applet.itemGap / 2
    width: root.width + 2 * Theme.space.sm
    height: root.height + Theme.applet.itemGap
    visible: !root.square && root.clickable && area.containsMouse
    radius: Theme.radius.chip
    color: Theme.color.surfaceAlt
  }

  MouseArea {
    id: area
    anchors.fill: parent
    anchors.topMargin: -Theme.applet.itemGap / 2
    anchors.bottomMargin: -Theme.applet.itemGap / 2
    hoverEnabled: root.clickable
    enabled: root.clickable
    cursorShape: Qt.PointingHandCursor
    onClicked: root.clicked()
  }

  // the leading item (re-parented here), vertically centred on the name's line
  Item {
    id: leadBox
    width: root.leading ? root.leading.width : 0
    height: root.leading ? root.leading.height : 0
    y: Math.max(0, (name.implicitHeight - height) / 2)
    Component.onCompleted: if (root.leading) root.leading.parent = leadBox
  }

  readonly property real textX: root.leading ? leadBox.width + Theme.applet.iconGap : 0
  readonly property real rightWidth: (trail.implicitWidth > 0 ? trail.implicitWidth + Theme.applet.iconGap : 0)
                                     + (metaLabel.visible ? metaLabel.implicitWidth + Theme.applet.iconGap : 0)

  Column {
    id: texts
    x: root.textX
    width: root.width - root.textX - root.rightWidth

    Item {
      width: parent.width
      height: name.implicitHeight

      Label {
        id: name
        width: Math.min(implicitWidth, parent.width - (root.marked ? Theme.applet.markGap + Theme.applet.markSize : 0))
        elide: Text.ElideRight
        text: root.text
        font.pixelSize: Theme.applet.itemSize
        color: root.dimmed ? Theme.color.off
             : root.square && root.lit && Qt.colorEqual(root.tint, Theme.color.item) ? Theme.color.fgStrong : root.tint
      }

      StampMark {
        visible: root.marked
        anchors.verticalCenter: name.verticalCenter
        x: name.width + Theme.applet.markGap
        hollow: root.dimmed
      }
    }

    Column {
      id: belowColumn
      width: parent.width
    }
  }

  Label {
    id: metaLabel
    visible: root.meta !== ""
    anchors.right: trail.left
    anchors.rightMargin: trail.implicitWidth > 0 ? Theme.applet.iconGap : 0
    y: ((root.centered ? root.height : name.implicitHeight) - implicitHeight) / 2
    text: root.meta
    font.pixelSize: Theme.applet.metaSize
    color: root.dimmed ? Theme.color.offMuted : root.metaColor
  }

  Row {
    id: trail
    anchors.right: parent.right
    y: ((root.centered ? root.height : name.implicitHeight) - implicitHeight) / 2
    spacing: 0
  }
}
