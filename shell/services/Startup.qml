pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import qs

// How this shell came up. `again`: another one ran before it in this session (a restart, or
// one that ended and was started by systemd), so the person sees a bar, a dock and a
// wallpaper come back rather than a desktop come up. Then what is still being read when the
// first picture is drawn (the dock's icons, the network's state) is held for
// motion.shellSettle and shown whole (`holding`), and the wallpaper's picture fades in.
// The first shell of a login: nothing held, nothing faded.
// The marker: $XDG_RUNTIME_DIR/nagi/shell-<Hyprland instance>.
Singleton {
  id: root

  readonly property string dir: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/nagi"
  readonly property string path: dir + "/shell-" + (Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") || Quickshell.env("WAYLAND_DISPLAY") || "session")

  // (a blocking read: known before anything is drawn)
  readonly property bool again: (marker.text() || "") !== ""
  // motion.shellSettle after the first bar is on the screen
  property bool settled: false
  readonly property bool holding: again && !settled

  // shell.qml says when a bar is on the screen
  property bool barShown: false

  Timer {
    running: root.barShown && !root.settled
    interval: Theme.motion.shellSettle
    onTriggered: root.settled = true
  }

  FileView {
    id: marker
    path: root.path
    blockLoading: true
    printErrors: false
  }

  Process {
    running: !root.again
    command: ["sh", "-c", "mkdir -p \"$1\" && echo started > \"$2\"", "sh", root.dir, root.path]
    onExited: code => { if (code !== 0) console.warn("startup: could not write " + root.path) }
  }
}
