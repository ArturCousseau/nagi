import QtQuick
import qs

// The chosen item's stamp in a panel (35b): an applet.markSize square in color.active after
// the name. `hollow` (the panel is off): only an outline in color.offMuted.
Rectangle {
  property bool hollow: false

  width: Theme.applet.markSize
  height: width
  radius: Theme.radius.chip
  color: hollow ? "transparent" : Theme.color.active
  border.width: hollow ? Theme.size.dividerWidth : 0
  border.color: Theme.color.offMuted
}
