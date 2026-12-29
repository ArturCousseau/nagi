import QtQuick
import Quickshell.Services.UPower
import qs.components
import qs.services
import "../../shell/js/battery.js" as Words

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

  readonly property string status: Words.status(Battery.charging ? "charging" : Battery.full ? "full"
                                                : Battery.discharging ? "discharging" : "",
                                                Battery.timeToEmpty, Battery.timeToFull)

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

    // space.xl between the profiles; a wide font takes from the gaps first, down to space.sm,
    // and only then the names elide (53b)
    Row {
      id: profiles
      readonly property int gaps: Math.max(1, names.count - 1)
      readonly property real wanted: {
        let sum = 0
        for (let i = 0; i < names.count; i++) sum += names.itemAt(i)?.wanted ?? 0
        return sum
      }
      readonly property real shrink: wanted > 0 ? Math.min(1, (root.contentWidth - gaps * root.theme.space.sm) / wanted) : 1
      spacing: Math.max(root.theme.space.sm, Math.min(root.theme.space.xl, Math.floor((root.contentWidth - wanted) / gaps)))

      Repeater {
        id: names
        model: [
          { name: "Saver", profile: PowerProfile.PowerSaver },
          { name: "Balanced", profile: PowerProfile.Balanced },
          { name: "Performance", profile: PowerProfile.Performance }
        ].filter(p => p.profile !== PowerProfile.Performance || Battery.hasPerformance)

        // every item keeps the stamp's room, so nothing moves when the profile changes
        PanelItem {
          id: item
          required property var modelData
          width: profiles.shrink < 1 ? Math.floor(wanted * profiles.shrink) : wanted
          readonly property real wanted: Math.ceil(nameMetrics.advanceWidth) + 1 + root.theme.applet.markGap + root.theme.applet.markSize
          text: modelData.name
          chosen: Battery.profile === modelData.profile
          clickable: !chosen
          onClicked: Battery.setProfile(modelData.profile)

          TextMetrics {
            id: nameMetrics
            text: item.modelData.name
            font.family: root.theme.font.text
            font.weight: root.theme.font.textWeight
            font.pixelSize: root.theme.applet.itemSize
          }
        }
      }
    }
  }

  Component.onCompleted: Battery.refreshProfiles()
}
