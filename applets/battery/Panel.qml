import QtQuick
import Quickshell.Services.UPower
import qs.components
import qs.services

// Battery panel (35b: the panels' one grammar).
//   header: "Battery" 電, no switch
//   level:  VolumeRow read-only: "82" (font.display, applet.valueSize) + a smaller "%"
//           (applet.unitSize), the blocks (applet.blockSize) applet.valueGap after it
//   status: on battery "3 h 40 min left"; charging "charging · full in 50 min"
//           (rounded to 10 min; under 10 min "< 10 min"); full on AC "full"; plugged in
//           but not charging "plugged in". applet.secondarySize. Charging: status and
//           blocks in color.charging.
//   section "power profile" (a divider above): Saver · Balanced · Performance on one line
//           (Performance only when the daemon offers it), applet.itemSize, the current one
//           with the stamp after it; a click switches. Hidden when the daemon isn't running
//           (checked each time the panel opens).
//   footer: "Power settings" (`nagi settings open power`)
AppletPanel {
  id: root

  title: "Battery"
  kanji: "電"
  switchVisible: false
  settingsLabel: "Power settings"
  settingsPage: "power"

  readonly property string status: {
    if (Battery.charging) {
      const t = Battery.duration(Battery.timeToFull)
      return t ? "charging · full in " + t.replace(/^~/, "") : "charging"
    }
    if (Battery.full) return "full"
    if (Battery.discharging) {
      const t = Battery.duration(Battery.timeToEmpty)
      return t ? t.replace(/^~/, "") + " left" : "on battery"
    }
    return "plugged in"
  }

  readonly property color tint: Battery.charging ? theme.color.charging : theme.color.fg

  // ------------------------------------------------------------ level + status
  Column {
    width: root.contentWidth
    spacing: root.theme.space.xs

    VolumeRow {
      id: level
      interactive: false
      aligned: false
      unit: "%"
      value: Battery.level
      meterColor: root.tint
      // layout.headline stacked: the status at the number's right instead of under the meter
      caption: root.status
      captionColor: Battery.charging ? root.theme.color.charging : root.theme.color.fgSubtle
    }

    Label {
      visible: !level.stacked
      text: root.status
      font.pixelSize: root.theme.applet.secondarySize
      color: Battery.charging ? root.theme.color.charging : root.theme.color.fgSubtle
    }
  }

  // ------------------------------------------------------------ power profile
  PanelSection {
    visible: Battery.profilesAvailable
    divider: true
    label: "power profile"

    Row {
      spacing: root.theme.space.xl

      Repeater {
        model: [
          { name: "Saver", profile: PowerProfile.PowerSaver },
          { name: "Balanced", profile: PowerProfile.Balanced },
          { name: "Performance", profile: PowerProfile.Performance }
        ].filter(p => p.profile !== PowerProfile.Performance || Battery.hasPerformance)

        // every item keeps the stamp's room, so nothing moves when the profile changes
        PanelItem {
          id: item
          required property var modelData
          width: implicitNameWidth + root.theme.applet.markGap + root.theme.applet.markSize
          readonly property real implicitNameWidth: Math.ceil(nameMetrics.advanceWidth) + 1
          text: modelData.name
          chosen: Battery.profile === modelData.profile
          clickable: !chosen
          onClicked: Battery.setProfile(modelData.profile)

          TextMetrics {
            id: nameMetrics
            text: item.modelData.name
            font.family: root.theme.font.text
            font.pixelSize: root.theme.applet.itemSize
          }
        }
      }
    }
  }

  Component.onCompleted: Battery.refreshProfiles()
}
