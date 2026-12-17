pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs

// The lock screen (state in Lock):
//   real  WlSessionLock (ext-session-lock): one surface per monitor, keyboard and pointer
//         only there until PAM says yes. If the shell dies, the compositor stays locked.
//   demo  `nagi lock demo <state>`: the same view in a plain overlay window on the focused
//         monitor, exclusive keyboard, no PAM, no session lock (closing it unlocks
//         nothing).
Scope {
  id: root

  WlSessionLock {
    id: session
    locked: Lock.locked

    onSecureChanged: console.info("lock: compositor " + (secure ? "confirmed the lock" : "lock not secure"))
    onLockedChanged: {
      // the compositor refused (another locker holds it) or ended the lock
      if (!locked && Lock.locked) {
        console.warn("lock: the compositor did not keep the lock")
        Lock.locked = false
      }
    }

    WlSessionLockSurface {
      id: surface
      color: Theme.color.bg

      LockView {
        id: view
        anchors.fill: parent
        screen: surface.screen
        Component.onCompleted: view.takeFocus()
      }
    }
  }

  // `secure` is read live (Lock.isSecure()): after a hot reload the new WlSessionLock takes
  // the old lock over, but its binding read secure before the takeover and no change
  // signal follows (Quickshell 0.3.2)
  Component.onCompleted: Lock.secureProbe = () => session.secure

  LazyLoader {
    active: Lock.demo !== ""

    PanelWindow {
      id: demoWin

      screen: {
        const m = Hyprland.focusedMonitor
        return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
      }
      anchors { top: true; bottom: true; left: true; right: true }
      exclusionMode: ExclusionMode.Ignore
      WlrLayershell.layer: WlrLayer.Overlay
      WlrLayershell.namespace: "nagi-lock-demo"
      WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
      color: Theme.color.bg

      LockView {
        id: demoView
        anchors.fill: parent
        demo: true
        screen: demoWin.screen
        Component.onCompleted: demoView.takeFocus()
      }
    }
  }
}
