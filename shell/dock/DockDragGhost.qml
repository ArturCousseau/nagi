pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.components

// The icon under the pointer while a dock item is dragged (DockState.drag): an overlay
// layer of the dock's screen, the whole of it, that takes no input (the drag stays with the
// dock's window, whose coordinates DockState.dragPoint is in). At dock.dragOutOpacity
// where dropping unpins; dropped there, it shrinks away (motion.dockDrag).
LazyLoader {
  id: root

  property var screen: null
  property real dockHeight: 0

  active: DockState.drag !== null

  PanelWindow {
    id: win

    screen: root.screen
    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "nagi-dock-drag"
    color: "transparent"
    mask: Region {}

    readonly property var drag: DockState.drag
    readonly property var entry: drag ? DockState.view(drag.id) : null
    readonly property bool unpins: drag !== null && drag.action === "unpin"
    readonly property int size: DockState.fit.size

    AppIcon {
      x: Math.round(DockState.dragPoint.x - win.size / 2)
      y: Math.round(win.height - root.dockHeight + DockState.dragPoint.y - win.size / 2)
      width: win.size
      height: win.size
      size: win.size
      source: win.entry ? win.entry.icon : ""
      backing: false
      fallbackIcon: ""
      opacity: !win.unpins ? 1 : win.drag.dropped ? 0 : Theme.dock.dragOutOpacity
      scale: win.unpins && win.drag.dropped ? 0 : 1

      Behavior on opacity { NumberAnimation { duration: Theme.motion.enabled ? Theme.motion.dockDrag : 0 } }
      Behavior on scale { NumberAnimation { duration: Theme.motion.enabled ? Theme.motion.dockDrag : 0; easing.type: Easing.InCubic } }
    }
  }
}
