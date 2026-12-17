import QtQuick

// Root of an applet's Widget.qml: an Item with the five properties of the applet contract
// (applets/README.md), set by the host. Don't redeclare them. Set implicitWidth /
// implicitHeight from your content; `hidden: true` leaves the applet out of the bar.
Item {
  property var backendData: null   // last valid JSON from backend.sh, or null
  property var settings: ({})      // manifest "settings" merged with bar.json's entry
  property var theme: null         // the Theme singleton
  property var screen: null        // ShellScreen of the bar
  property bool panelOpen: false   // true while this applet's panel is open
  property bool hidden: false
}
