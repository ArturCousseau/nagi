pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.UPower

// Laptop battery (UPower display device) and power profiles (power-profiles-daemon),
// shared by the battery applet and its panel so both read the same state.
//   level 0–1, percent, charging / full / low(threshold), timeToEmpty / timeToFull (s)
//   profiles: available only when the daemon owns its D-Bus name (refreshProfiles());
//   profile is PowerProfiles.profile, setProfile() writes it.
Singleton {
  id: root

  readonly property var device: UPower.displayDevice
  readonly property bool present: device !== null && device.isLaptopBattery && device.isPresent

  // UPower's percentage is 0–1 in Quickshell 0.3; normalize in case it's 0–100
  readonly property real level: !present ? 0 : (device.percentage > 1 ? device.percentage / 100 : device.percentage)
  readonly property int percent: Math.round(level * 100)
  readonly property int state: present ? device.state : UPowerDeviceState.Unknown
  readonly property bool charging: state === UPowerDeviceState.Charging
  readonly property bool full: state === UPowerDeviceState.FullyCharged
  readonly property bool discharging: state === UPowerDeviceState.Discharging
  // seconds; 0 while UPower is still estimating
  readonly property real timeToEmpty: present ? device.timeToEmpty : 0
  readonly property real timeToFull: present ? device.timeToFull : 0

  function low(threshold) {
    return present && !charging && percent <= threshold
  }

  // Rounded to 10 min with "~": "~4 h 40 min", "~50 min", "~2 h"; under 10 min
  // "< 10 min"; "" when unknown
  function duration(seconds) {
    if (!(seconds > 0)) return ""
    if (seconds < 600) return "< 10 min"
    const total = Math.round(seconds / 600) * 10
    const h = Math.floor(total / 60)
    const m = total % 60
    if (h === 0) return "~" + m + " min"
    return "~" + (m === 0 ? h + " h" : h + " h " + m + " min")
  }

  // ------------------------------------------------------------ power profiles
  // Quickshell's PowerProfiles doesn't say whether the daemon exists, so ask D-Bus
  // whether its name has an owner (the name Quickshell talks to).
  property bool profilesAvailable: false
  readonly property int profile: PowerProfiles.profile
  readonly property bool hasPerformance: PowerProfiles.hasPerformanceProfile

  function setProfile(p) {
    if (!profilesAvailable || p === profile) return
    PowerProfiles.profile = p
    console.info("battery: power profile → " + PowerProfile.toString(p))
  }

  function refreshProfiles() {
    if (!probe.running) probe.running = true
  }

  Process {
    id: probe
    command: ["busctl", "--system", "call", "org.freedesktop.DBus", "/org/freedesktop/DBus",
              "org.freedesktop.DBus", "NameHasOwner", "s", "org.freedesktop.UPower.PowerProfiles"]
    stdout: StdioCollector {
      onStreamFinished: {
        const available = text.trim() === "b true"
        if (available !== root.profilesAvailable)
          console.info("battery: power-profiles-daemon " + (available ? "found" : "not running"))
        root.profilesAvailable = available
      }
    }
    onExited: code => { if (code !== 0) root.profilesAvailable = false }
  }

  Component.onCompleted: refreshProfiles()
}
