pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "../js/combo.js" as Combo

// The key recorder, one for the launcher's Configure page and the settings. While it
// records, Hyprland is in an empty submap (`nagi launcher submap hold`), so a key it binds
// reaches the window that asked. The submap is left on stop(), when that process ends
// (60 s) and when the shell dies. A singleton: the process is never destroyed with a
// window, only told to stop.
//   start(owner)  record for `owner` (any string); a second start takes over
//   stop(owner)   stop, if `owner` is the one recording ("" : whoever it is)
//   read(event…)  → combo.js record(): { wait | cancel | remove | combo | error }
Singleton {
  id: root

  property string owner: ""
  readonly property bool recording: owner !== ""

  function start(who) {
    root.owner = who
    if (!hold.running) hold.running = true
  }

  function stop(who) {
    if (who !== "" && root.owner !== who) return
    root.owner = ""
    if (hold.running) {
      root._stopping = true
      hold.running = false
    }
  }

  function read(ctrl, alt, meta, shift, code) {
    return Combo.record(ctrl, alt, meta, shift, code)
  }

  property bool _stopping: false

  Process {
    id: hold
    command: [Quickshell.shellDir + "/../bin/nagi", "launcher", "submap", "hold", "60"]
    onExited: {
      // asked for again while it was going away: hold again; else it gave up (60 s)
      if (root._stopping && root.owner !== "") hold.running = true
      else root.owner = ""
      root._stopping = false
    }
  }
}
