import QtQuick
import qs

// A panel's one line of state ("no containers"), or an error in color.warning (wrapped).
Label {
  property bool error: false

  width: parent ? parent.width : 0
  visible: text !== ""
  wrapMode: Text.Wrap
  font.pixelSize: Theme.applet.secondarySize
  color: error ? Theme.color.warning : Theme.color.fgSubtle
}
