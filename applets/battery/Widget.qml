import QtQuick
import qs.components
import qs.services

// "82%" in font.display + battery icon (spec "_battery" in icons.json), bar.iconGap apart.
// settings.showPercent: false hides the "82%" (bar.json: { "id": "battery", "showPercent": false }).
// settings.muted: true draws the "82%" in color.fgMuted (the icon stays color.fg); settings.spacing
// names the space token between them (default bar.iconGap, "lg" on the lock screen). Both
// only for the normal state: charging and low keep their color.
// Charging (35b reference): the icon in color.charging with its bolt, the "82%" stays fg. Low (≤ settings.low
// %, not charging): color.active for icon and text. No battery: the applet isn't shown.
// settings.simulate: { "percent": 12, "charging": false } draws that state (tests, screenshots).
AppletWidget {
  id: root

  readonly property var simulate: settings.simulate || null
  readonly property bool present: simulate !== null || Battery.present
  hidden: !present

  readonly property int percent: simulate ? Number(simulate.percent) || 0 : Battery.percent
  readonly property real level: simulate ? percent / 100 : Battery.level
  readonly property bool charging: simulate ? simulate.charging === true : Battery.charging
  readonly property bool low: !charging && percent <= (settings.low || 15)
  readonly property color tint: charging ? theme.color.charging : low ? theme.color.active : theme.color.fg
  readonly property color percentTint: low ? tint : settings.muted === true ? theme.color.fgMuted : theme.color.fg

  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: root.theme.space[root.settings.spacing] ?? root.theme.bar.iconGap

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: root.settings.showPercent !== false
      text: root.percent + "%"
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
      font.pixelSize: root.theme.size.text
      color: root.percentTint
    }

    BatteryIcon {
      anchors.verticalCenter: parent.verticalCenter
      level: root.level
      color: root.tint
      charging: root.charging
      // what's behind the icon: the bar, or the chip while the panel is open
      knockout: root.panelOpen ? root.theme.color.surfaceAlt : root.theme.color.bgAlt
    }
  }
}
