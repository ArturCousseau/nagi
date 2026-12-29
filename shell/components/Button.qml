import QtQuick
import qs

// Outline button for panels and dialogs: a thin border (button.border), square corners,
// text in size.textSmall. button.height tall, button.paddingX on each side.
//   variant "normal":      border color.off, text fg; hover border fgSubtle
//   variant "primary":     filled color.fg, text color.bg (a dialog's main action)
//   variant "destructive": border and text color.danger (Forget, Shut down now)
//   variant "warning":     border and text color.warning (Wi-Fi captive portal)
// `link`: text with a line under it (button.border thick, at the bottom of the
// button.height box), no frame, no side padding: notification actions. Text and line in
// fg; with variant "destructive" in color.danger.
// `focused`: the keyboard focus ring, an outline in fgSubtle button.focusGap outside the
// border (dialogs move it with Tab; panels never set it).
// `enabled: false`: border color.border, text off, never filled; no clicks.
// `dim`: looks like `enabled: false` but still clicks (a greyed line's button: settings'
// nameless Bluetooth device).
// Click emits clicked(). Owners show intermediate states ("connecting…") in place of
// the button themselves.
Item {
  id: root

  property string text: ""
  property string variant: "normal"
  property bool focused: false
  property bool link: false
  property bool dim: false
  // text size (default size.textSmall) and a height of its own (-1: button.height): the
  // dialogs' and the notifications' buttons in Akane
  property real textSize: Theme.size.textSmall
  property real fixedHeight: -1
  property real paddingX: Theme.button.paddingX
  // the border at rest (Settings: color.border, quieter)
  property color restColor: Theme.color.off
  signal clicked()

  readonly property color borderColor: !enabled || dim ? Theme.color.border
                                     : variant === "destructive" ? Theme.color.danger
                                     : variant === "warning" ? Theme.color.warning
                                     : variant === "primary" ? Theme.color.fg
                                     : area.containsMouse || focused ? Theme.color.fgSubtle
                                     : root.restColor
  readonly property color textColor: !enabled || dim ? Theme.color.off
                                   : variant === "destructive" ? Theme.color.dangerText
                                   : variant === "warning" ? Theme.color.warning
                                   : variant === "primary" ? Theme.color.bg
                                   : Theme.color.fg

  implicitWidth: label.implicitWidth + (link ? 0 : 2 * paddingX)
  implicitHeight: fixedHeight >= 0 ? fixedHeight : Theme.button.height

  // focus ring
  Rectangle {
    visible: root.focused
    anchors.fill: parent
    anchors.margins: -(Theme.button.focusGap + Theme.button.border)
    color: "transparent"
    radius: Theme.radius.chip
    border.width: Theme.button.border
    border.color: Theme.layout.dialog === "akane" ? Theme.color.fgStrong : Theme.color.fgSubtle
  }

  Rectangle {
    visible: !root.link
    anchors.fill: parent
    color: root.variant === "primary" && root.enabled ? Theme.color.fg : "transparent"
    radius: Theme.radius.chip
    border.width: Theme.button.border
    border.color: root.borderColor
  }

  Label {
    id: label
    anchors.centerIn: parent
    text: root.text
    font.pixelSize: root.textSize
    color: root.textColor
  }

  // link: the underline
  Rectangle {
    visible: root.link
    anchors.left: parent.left
    anchors.right: parent.right
    anchors.bottom: parent.bottom
    height: Theme.button.border
    color: root.textColor
  }

  MouseArea {
    id: area
    anchors.fill: parent
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: root.clicked()
  }
}
