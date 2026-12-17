import QtQuick
import qs

// A panel body that can grow long (the extra applets): its sections stacked, at most
// applet.listMax tall, scrolling past that.
Flickable {
  id: root

  default property alias content: column.data

  // wider than the panel's content by the rows' hover chip, which clipping would cut
  x: -Theme.space.sm
  width: parent ? parent.width + 2 * Theme.space.sm : 0
  height: Math.min(column.implicitHeight, Theme.applet.listMax)
  contentWidth: width
  contentHeight: column.implicitHeight
  interactive: contentHeight > height
  boundsBehavior: Flickable.StopAtBounds
  clip: interactive

  Column {
    id: column
    x: Theme.space.sm
    width: root.width - 2 * Theme.space.sm
  }
}
