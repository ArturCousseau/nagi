import QtQuick
import Quickshell
import qs
import qs.components

// "Sat 5 Dec  16:45": English (en_US forced), capitalized day and month, two spaces before
// the time (settings.json clock.format "12h", or "auto" where the locale says so: "4:45 pm"). The keyboard layout moved to the
// toggles applet, next to it (35b).
AppletWidget {
  id: root

  readonly property var locale: Qt.locale("en_US")
  // test only (visual shots): NAGI_FIXED_TIME="2026-12-16T19:37:00" in the nested session
  // freezes this clock, so a shot never depends on the width of the time
  readonly property string _fixed: Quickshell.env("NAGI_NESTED") === "1" ? Quickshell.env("NAGI_FIXED_TIME") : ""
  readonly property date shownDate: _fixed !== "" ? new Date(_fixed) : clock.date

  implicitWidth: date.implicitWidth
  implicitHeight: date.implicitHeight

  Label {
    id: date
    font.family: root.theme.font.display
    font.weight: root.theme.font.displayWeight
    font.pixelSize: root.theme.size.text
    color: root.theme.color.fg
    text: root.shownDate.toLocaleString(root.locale, Settings.clock.hour12 ? "ddd d MMM  h:mm ap" : "ddd d MMM  HH:mm")
  }

  SystemClock {
    id: clock
    precision: SystemClock.Minutes
  }
}
