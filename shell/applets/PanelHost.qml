import QtQuick
import Quickshell
import Quickshell.Hyprland
import qs

// Popup for one applet's Panel.qml, just under the bar, its left edge on the applet's
// open chip, slid back inside the screen (space.lg from the edge, like the bar's content).
// `centered` (applets in the bar's center section, e.g. the clock): centred on the screen.
// Closes with Esc, a click outside (Hyprland focus grab), or a click on the applet
// again (the slot toggles). The Panel.qml gets the same five properties as Widget.qml;
// it loads when the panel opens and unloads when it closes.
PopupWindow {
  id: host

  required property Item slot        // the AppletSlot (anchor + chip position)
  required property string appletId
  property string source: ""         // file:// URL of Panel.qml
  property bool open: false
  // contract properties, from the slot
  property var backendData: null
  property var settings: ({})
  property var shellScreen: null
  // left edge of the open chip, in slot coordinates
  property real chipX: 0
  // centre the panel on the screen instead of starting it at the chip
  property bool centered: false

  readonly property var barWindow: slot.QsWindow.window

  visible: open && loader.status === Loader.Ready
  color: "transparent"
  implicitWidth: loader.item ? Math.max(1, loader.item.implicitWidth) : 1
  implicitHeight: loader.item ? Math.max(1, loader.item.implicitHeight) : 1

  anchor {
    id: popupAnchor
    window: host.barWindow
    adjustment: PopupAdjustment.Slide
    edges: Edges.Top | Edges.Left
    gravity: Edges.Bottom | Edges.Right
    rect.width: 1
    rect.height: 1

    onAnchoring: {
      const win = host.barWindow
      if (!win) return
      const p = win.contentItem.mapFromItem(host.slot, host.chipX, 0)
      const margin = Theme.space.lg
      const maxX = win.width - host.implicitWidth - margin
      const x = host.centered ? (win.width - host.implicitWidth) / 2 : p.x
      // On a whole physical pixel: the popup's x in logical px (an integer, the protocol's) is
      // a multiple of the smallest `step` for which step × scale is whole (scale 1.5: 2, 1.25: 4),
      // so the panel's 1 logical px border is drawn with the same physical pixels wherever
      // the chip is (44d; before, a shift of the bar's clock by one px changed it from 1 to 2)
      const dpr = win.devicePixelRatio > 0 ? win.devicePixelRatio : 1
      let step = 1
      while (step < 16 && Math.abs(step * dpr - Math.round(step * dpr)) > 0.001) step++
      const left = Math.max(margin, Math.min(x, maxX))
      let aligned = Math.round(left / step) * step
      if (aligned > maxX && aligned - step >= margin) aligned -= step
      popupAnchor.rect.x = Math.round(aligned)
      popupAnchor.rect.y = win.height + Theme.panel.gap
    }
  }

  // also on a source change: a panel reopened after a bar reload opens before the new
  // slot's source is set
  onOpenChanged: {
    _load()
    if (open) Panels.refreshAsked(appletId)
  }
  onSourceChanged: _load()

  function _load() {
    if (open && source !== "") {
      if (String(loader.source) === source) return
      loader.setSource(source, {
        backendData: host.backendData,
        settings: host.settings,
        theme: Theme,
        screen: host.shellScreen,
        panelOpen: true
      })
    } else {
      loader.source = ""
    }
  }

  onImplicitHeightChanged: if (visible) popupAnchor.updateAnchor()
  // re-place when the panel's size changes while open
  onImplicitWidthChanged: if (visible) popupAnchor.updateAnchor()

  // The grab starts a moment after the popup is shown: started together, the popup's
  // surface doesn't exist yet, the grab only holds the bar, and every click inside the
  // panel counts as outside.
  property bool grabbing: false
  onVisibleChanged: {
    grabbing = false
    if (visible) grabDelay.restart()
  }
  Timer {
    id: grabDelay
    interval: 50
    onTriggered: host.grabbing = host.visible
  }

  HyprlandFocusGrab {
    active: host.grabbing
    windows: host.barWindow ? [host, host.barWindow] : [host]
    onCleared: Panels.close(host.appletId, "click outside")
  }

  Item {
    anchors.fill: parent
    focus: true
    Keys.onEscapePressed: Panels.close(host.appletId, "Esc")

    Loader {
      id: loader
      onStatusChanged: {
        if (status === Loader.Error) {
          console.warn("panel " + host.appletId + ": Panel.qml failed to load (see the QML error above)")
          // later: this runs inside the panelOpen → open binding chain
          Qt.callLater(() => Panels.close(host.appletId, "load error"))
        }
      }
    }
  }

  // the panel's footer link to its Settings page (PanelBody only emits it: components/
  // can't import this folder, the greeter's copy has no applets/)
  Connections {
    target: loader.status === Loader.Ready ? loader.item : null
    ignoreUnknownSignals: true
    function onSettingsLinkClicked(page) { Panels.openSettings(page) }
  }

  Binding { target: loader.item; property: "backendData"; value: host.backendData; when: loader.status === Loader.Ready }
  Binding { target: loader.item; property: "settings"; value: host.settings; when: loader.status === Loader.Ready }
  Binding { target: loader.item; property: "theme"; value: Theme; when: loader.status === Loader.Ready }
  Binding { target: loader.item; property: "screen"; value: host.shellScreen; when: loader.status === Loader.Ready }
}
