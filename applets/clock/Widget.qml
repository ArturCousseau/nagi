import QtQuick
import Quickshell
import qs
import qs.components

// "Sat 5 Dec  16:45": English (en_US forced), capitalized day and month, two spaces before
// the time (settings.json clock.format "12h": "4:45 pm"). The keyboard layout moved to the
// toggles applet, next to it (35b).
AppletWidget {
  id: root

  readonly property var locale: Qt.locale("en_US")

  implicitWidth: date.implicitWidth
  implicitHeight: date.implicitHeight

  Label {
    id: date
    font.family: root.theme.font.display
    font.weight: root.theme.font.displayWeight
    font.pixelSize: root.theme.size.text
    color: root.theme.color.fg
    text: clock.date.toLocaleString(root.locale, Settings.clock.hour12 ? "ddd d MMM  h:mm ap" : "ddd d MMM  HH:mm")
  }

  SystemClock {
    id: clock
    precision: SystemClock.Minutes
  }
}
