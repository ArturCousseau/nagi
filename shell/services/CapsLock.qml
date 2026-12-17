pragma Singleton
import QtQuick
import Quickshell
import qs
import qs.components

// The shell's Caps Lock state, from the keyboard LEDs (components/CapsLeds).
// Only while Settings.osd.capsLock is on (off by default) or the lock screen is shown
// (lockWatch, set by shell/lock: the password field warns about Caps Lock): otherwise no
// LED list, no poll, never on. The LED list is read when it turns on; no LED → never on.
// The OSD reacts only to osdOn (the setting), never to a poll the lock screen started.
Singleton {
  id: root

  // Settings.osd can still be null while the singletons are being created
  readonly property bool osdEnabled: Settings.osd ? Settings.osd.capsLock : false
  property bool lockWatch: false
  readonly property bool enabled: osdEnabled || lockWatch
  readonly property bool on: source.on
  readonly property bool osdOn: osdEnabled && on
  readonly property bool ready: source.ready

  onEnabledChanged: console.info("capslock: " + (enabled ? "watching (" + (osdEnabled ? "osd.capsLock on" : "lock screen") + ")"
                                                         : "off (osd.capsLock off), no poll"))
  Component.onCompleted: if (!enabled) console.info("capslock: off (osd.capsLock off), no poll")

  CapsLeds {
    id: source
    active: root.enabled
  }
}
