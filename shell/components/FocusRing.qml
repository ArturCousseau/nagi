import QtQuick
import qs

// The keyboard focus ring around its parent, as the dialogs' buttons have it: an outline
// in fgSubtle, button.focusGap outside the parent's edge. Shown while `shown` (a control's
// activeFocus); owners that set `visible` leave it true.
Rectangle {
  property bool shown: true

  visible: shown
  anchors.fill: parent
  anchors.margins: -(Theme.button.focusGap + Theme.button.border)
  color: "transparent"
  radius: Theme.radius.chip
  border.width: Theme.button.border
  border.color: Theme.color.fgSubtle
}
