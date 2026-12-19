import QtQuick
import qs

// The line between the mode bar's groups.
Rectangle {
  y: Math.round((Theme.capture.chipHeight - height) / 2)
  width: Theme.size.dividerWidth
  height: Theme.capture.dividerHeight
  color: Theme.layout.capture === "akane" ? Theme.color.line : Theme.color.border
}
