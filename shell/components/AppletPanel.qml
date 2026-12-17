import QtQuick

// Root of an applet's Panel.qml: PanelBody in its applet mode (the panels' one grammar,
// 35b) plus the five properties of the applet contract (applets/README.md), set by the
// host. Don't redeclare them.
PanelBody {
  applet: true

  property var backendData: null   // last valid JSON from backend.sh, or null
  property var settings: ({})      // manifest "settings" merged with bar.json's entry
  property var theme: null         // the Theme singleton
  property var screen: null        // ShellScreen of the bar
  property bool panelOpen: false   // always true here
}
