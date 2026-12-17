import QtQuick
import Quickshell

// Keeps a layer-shell window (PanelWindow) sharp when its monitor's scale changes.
// Hyprland 0.56.2 sends the new preferred scale (wp_fractional_scale_v1) only to xdg
// surfaces: a layer surface already mapped keeps drawing at the old scale and is scaled up
// or down by the compositor (soft). A surface mapped again gets the new one.
// So: when the monitor's scale (ScaleWatch, from Hyprland) isn't the window's, map it again
// (`shown` false for one tick). Nothing tells a layer window its scale changed (its own
// devicePixelRatio stays, the screen's signals don't fire): ScaleWatch reads every 3 s, and
// `nagi display refresh` (IPC `scaleRefresh`) reads at once after a change.
// Use: `ScaleFix { id: scaleFix; window: win }` and `visible: <as before> && scaleFix.shown`
// on the window. Log lines start with "scale:".
Item {
  id: root

  property var window: null
  property string name: ""          // for the log
  property bool shown: true

  readonly property string _screenName: window && window.screen ? window.screen.name : ""
  readonly property real _want: ScaleWatch.scales[_screenName] || 0

  visible: false

  on_WantChanged: settle.restart()

  // let a scale the compositor is still sending land first
  Timer {
    id: settle
    interval: 300
    onTriggered: {
      if (!root.window || !root.window.visible || !(root._want > 0)) return
      const have = root.window.devicePixelRatio
      if (Math.abs(root._want - have) < 0.01) return
      console.info("scale: " + (root.name || "window") + " on " + root._screenName + " drawn at " + have
                   + ", monitor at " + root._want + ": mapped again")
      root.shown = false
      Qt.callLater(() => root.shown = true)
    }
  }
}
