import QtQuick
import qs
import qs.components

// One piece of text in LockStatus: the display font at lock.statusSize.
Label {
  anchors.verticalCenter: parent.verticalCenter
  font.family: Theme.font.display
  font.weight: Theme.font.displayWeight
  font.pixelSize: Theme.lock.statusSize
  color: Theme.color.fg
}
