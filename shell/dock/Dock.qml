import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Io
import qs
import qs.components
import qs.components.thumbnails
import qs.services
import Quickshell.Hyprland
import "js/autohide.js" as Autohide
import "js/magnify.js" as Magnify

// The dock's window: a layer surface on the bottom edge, as wide as the screen (the card
// centred in it; the input mask is the card), as tall as the card + dock.marginBottom (the
// card at its top). Top layer. No keyboard
// focus (on demand while the menu is open).
// Autohide (dock.json `autohide`, decisions in js/autohide.js):
//   off      always shown; exclusive zone = the window's height (tiled windows stop above it,
//            the OSD sits above it)
//   always   no zone (windows use the whole screen); the card slides down out of the
//            screen and fades (motion.dockSlide). While hidden the window takes input only
//            on a dock.revealHeight strip at the bottom edge, as wide as the card: the
//            pointer resting there for motion.dockRevealDelay brings it up; leaving the
//            window hides it after motion.dockHideDelay. A menu, folder popover or tooltip
//            open keeps it up.
//   smart    as always, but shown while no window of its monitor touches its place
//            (`hyprctl -j monitors` + `clients`, read 60 ms after a window or workspace
//            event; no polling)
//   While it shows with autohide on, it tells services/ScreenInsets how tall it is (the OSD
//   stays above it).
// On the screen named by dock.json's `monitor` ("" or not connected: the main display, services/MainDisplay);
// it lists the windows of every monitor. Hidden while there is nothing to show.
// shell.qml creates it.
// Popups over it (xdg popups of this window, so the layer stays as tall as the card): the
// tooltip (a minimized tile: the window's title) of DockState.tooltipId, which follows DockState.hoveredId after
// motion.dockTooltipDelay (moving to another icon while one shows: at once; none while a
// menu or a popover is open), the menu of DockState.menuId and the folder popover of
// DockState.folderId.
// Magnification (dock.json `magnify`, js/magnify.js): the item under the pointer grows to
// `magnifyScale`, its neighbours less by their distance (dock.magnifyRange), following a
// damped pointer (MagnifyFollower); in over motion.dockMagnify when the pointer comes onto
// an item, back over the same time when it leaves the window. The card follows the row's
// width, centred. With it on the window is taller by a headroom above the card (the grown
// art); the exclusive zone, the ScreenInsets entry and the smart check keep the resting
// card's size, so windows and the OSD don't move. The input mask is the card (and the margin under it) plus the span of the
// items that stick out above it: the rest of the headroom lets clicks through. Only while
// shown; a reveal doesn't start it until the pointer moves over an item; hiding puts it back
// at once. A menu or folder popover open holds the wave where it is.
// Off: the window is as tall as the card + margin.
// The card never passes the screen less dock.marginSide each side (DockState.rowAvailable,
// js/fit.js): the icons shrink, then the rest goes into "⋯" (DockOverflow).
// Dragging items (DockDrag, DockDragGhost): the wave rests and the dock stays up.
PanelWindow {
  id: win

  screen: Quickshell.screens.find(s => DockConfig.monitor !== "" && s.name === DockConfig.monitor)
          || Quickshell.screens.find(s => s.name === MainDisplay.port) || Quickshell.screens[0] || null

  readonly property string mode: DockConfig.autohide
  // the card is up (DockState.autohideShown mirrors it for the CLI)
  property bool shown: true
  // a window of this monitor touches the dock's place (smart)
  property bool overlap: false
  readonly property bool held: DockState.menuId !== "" || DockState.folderId !== "" || DockState.tooltipId !== "" || DockState.drag !== null

  // the window's own width (as wide as the screen): ShellScreen's can stay behind a mode
  // change
  Binding {
    target: DockState
    property: "rowAvailable"
    value: win.width > 0 ? win.width - 2 * (Theme.dock.marginSide + Theme.dock.paddingX) : 0
  }

  Binding {
    target: DockState
    property: "cardWidth"
    value: row.width
  }

  function restMagnify() {
    win.armed = false
    follower.reset()
  }

  DockDrag {
    id: dockDrag
    win: win
    row: row
    Component.onCompleted: DockState.dragger = dockDrag
  }

  DockDragGhost {
    screen: win.screen
    dockHeight: win.implicitHeight
  }

  // magnification
  readonly property bool magnify: DockConfig.magnify
  readonly property real peak: DockConfig.magnifyScale
  // room above the card for the grown art (an icon with its badge, a minimized tile). Worked
  // out a moment later (_room), never inside the binding chain that changed it: it resizes
  // the window, and a resize from inside a property update group (the theme loading, a
  // Hyprland event) crashed Quickshell 0.3.2 at startup (Qt::endPropertyUpdateGroup)
  property int headroom: 0
  readonly property var _roomInputs: [magnify, peak, Theme.dock.iconSize, Theme.dock.badgeOffset,
    Theme.dock.thumbHeight, Theme.dock.paddingTop]
  on_RoomInputsChanged: Qt.callLater(win._room)
  function _room() {
    win.headroom = !win.magnify ? 0 : Magnify.headroom([
      { top: -Theme.dock.badgeOffset, bottom: Theme.dock.iconSize },
      { top: (Theme.dock.iconSize - Theme.dock.thumbHeight) / 2, bottom: (Theme.dock.iconSize + Theme.dock.thumbHeight) / 2 }
    ], win.peak, Theme.dock.paddingTop)
  }
  // the resting card + margin: what the zone, the OSD and the smart check see
  readonly property real restHeight: row.implicitHeight + Theme.dock.marginBottom
  readonly property real cardWidth: magnify ? row.restWidth : row.implicitWidth

  anchors.bottom: true
  // as wide as the screen, so the layer never changes width while the card grows and
  // shrinks (magnify, items coming in and going out: a layer resized every frame is drawn
  // stretched), nor when an app opens or closes; the input mask keeps clicks to
  // the card
  anchors.left: true
  anchors.right: true
  implicitHeight: headroom + restHeight
  exclusionMode: mode === "off" ? ExclusionMode.Normal : ExclusionMode.Ignore
  // with the first picture (Bar.qml says why)
  exclusiveZone: width !== implicitWidth ? Autohide.exclusiveZone(mode, restHeight) : 0
  // the card while shown (magnify: and what grows above it); only the reveal strip while
  // hidden (clicks go through the rest)
  mask: Region {
    item: !win.shown ? strip : cardHit
    Region { item: artHit; intersection: Intersection.Combine }
  }
  WlrLayershell.layer: WlrLayer.Top
  WlrLayershell.namespace: "nagi-dock"
  // none, except while the menu or a folder popover is open: a popup of a layer with no keyboard
  // interactivity gets no key from Hyprland's focus grab (Esc, arrows)
  WlrLayershell.keyboardFocus: DockState.menuId !== "" || DockState.folderId !== "" ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
  color: "transparent"

  readonly property bool wanted: DockState.pinnedEntries.length + DockState.openEntries.length + DockState.minimizedEntries.length > 0 && scaleFix.shown
  visible: wanted && !lost

  // Hyprland closes the layer with its monitor; when that comes before the new `screen`, the window
  // stays closed (visible is still true, so nothing maps it): mapped again on the screen it has now
  property bool lost: false
  onClosed: {
    // hidden by the dock itself: nothing to do
    if (!win.wanted || win.lost) return
    win.lost = true
    settled.restart()
  }
  Timer {
    id: settled
    interval: 100    // the screens' list is up to date
    onTriggered: {
      console.info("dock: its layer was closed: mapped again on " + (win.screen ? win.screen.name : "none"))
      win.lost = false
    }
  }

  // mapped again when the monitor's scale changes (Hyprland doesn't tell a mapped layer)
  ScaleFix {
    id: scaleFix
    window: win
    name: "dock"
  }

  // the input mask's two parts (a Region follows only its own item's geometry); artHit is
  // empty unless magnify
  Item {
    id: cardHit
    x: Math.floor(row.x)
    y: win.headroom
    width: Math.ceil(row.x + row.width) - x
    height: win.implicitHeight - win.headroom
  }
  Item {
    id: artHit
    readonly property var r: win.magnify && win.shown ? row.artRect : null
    x: r ? Math.floor(row.x + Theme.dock.paddingX + r.x) : 0
    y: r ? Math.floor(win.headroom + Theme.dock.paddingTop + r.top) : 0
    width: r ? Math.ceil(row.x + Theme.dock.paddingX + r.x + r.width) - x : 0
    height: r ? Math.max(0, win.headroom - y) : 0
  }

  // the whole window; the card and the reveal strip are inside it, so its HoverHandler sees
  // the pointer over the items too (a MouseArea that takes the hover hides it from the items
  // under it that aren't its parents)
  Item {
    id: whole
    anchors.fill: parent
    // after a restart: shown whole, its icons read (Startup)
    opacity: Startup.holding ? 0 : 1

    HoverHandler { id: windowHover }

    // slides down out of the window (and fades) when hidden
    Item {
      id: slide
      width: parent.width
      height: row.implicitHeight
      y: win.shown ? win.headroom : win.implicitHeight
      opacity: win.shown ? 1 : 0

      Behavior on y {
        NumberAnimation {
          duration: Theme.motion.enabled ? Theme.motion.dockSlide : 0
          easing.type: Easing.OutCubic
          // a popup opened while the card was on its way up anchors again where it ends
          onRunningChanged: if (!running) row.moved()
        }
      }
      Behavior on opacity {
        NumberAnimation { duration: Theme.motion.enabled ? Theme.motion.dockSlide : 0 }
      }

      // centred on whole px at rest; it widens both ways as the items grow
      DockRow {
        id: row
        x: Math.round((parent.width - win.cardWidth) / 2) - (width - win.cardWidth) / 2
        width: implicitWidth
        height: implicitHeight
        dpr: win.devicePixelRatio > 0 ? win.devicePixelRatio : 1
        peak: win.peak
        range: Theme.dock.magnifyRange
        pointer: follower.value
        presence: win.magnify ? follower.presence : 0
      }
    }

    // the bottom edge: where the pointer brings a hidden dock up
    Item {
      id: strip
      anchors.bottom: parent.bottom
      x: Math.round((parent.width - width) / 2)
      width: win.cardWidth
      height: Theme.dock.revealHeight

      HoverHandler { id: stripHover }
    }
  }

  // ------------------------------------------------------------ magnify

  // the pointer has moved over an item since the dock showed (a reveal doesn't magnify)
  property bool armed: false
  readonly property point hoverPos: windowHover.point.position
  readonly property bool popupOpen: DockState.menuId !== "" || DockState.folderId !== ""

  onHoverPosChanged: {
    if (!win.magnify || !win.shown || !windowHover.hovered || DockState.drag !== null) return
    if (!win.armed && DockState.hoveredId !== "") win.armed = true
    follower.target = Magnify.pointerInRow(win.hoverPos.x, whole.width, win.cardWidth, Theme.dock.paddingX)
  }

  // tests (dockDebugMagnify): the wave held on an item, no mouse
  property bool debugWave: false
  Connections {
    target: DockState
    function onDebugMagnifyIdChanged() {
      const c = row.restCenterOf(DockState.debugMagnifyId)
      if (!isNaN(c)) follower.target = c
      win.debugWave = !isNaN(c)
    }
  }

  MagnifyFollower {
    id: follower
    tracking: win.magnify && win.shown && DockState.drag === null
              && ((win.armed && windowHover.hovered && !win.popupOpen) || win.debugWave)
    hold: win.popupOpen
    tau: Theme.motion.enabled ? Theme.motion.dockMagnifyFollow : 0
    duration: Theme.motion.enabled ? Theme.motion.dockMagnify : 0
    onPresenceChanged: DockState.magnifyPresence = presence
    onTrackingChanged: DockState.magnifyTracking = tracking
  }

  onMagnifyChanged: {
    win.armed = false
    follower.reset()
  }

  // ------------------------------------------------------------ autohide

  function sync() {
    const d = Autohide.decide({
      mode: win.mode,
      shown: win.shown,
      hovered: win.shown && windowHover.hovered,
      edge: stripHover.hovered,
      held: win.held,
      overlap: win.overlap
    })
    if (d.show === win.shown) {
      revealTimer.stop()
      hideTimer.stop()
    } else if (d.delay === "now") {
      revealTimer.stop()
      hideTimer.stop()
      win.shown = d.show
    } else if (d.delay === "reveal") {
      hideTimer.stop()
      if (!revealTimer.running) revealTimer.start()
    } else {
      revealTimer.stop()
      if (!hideTimer.running) hideTimer.start()
    }
  }

  // a timer ends: act only if the decision still stands
  function settle(show) {
    const d = Autohide.decide({
      mode: win.mode, shown: win.shown, hovered: win.shown && windowHover.hovered,
      edge: stripHover.hovered, held: win.held, overlap: win.overlap
    })
    if (d.show === show && win.shown !== show) win.shown = show
  }

  Timer {
    id: revealTimer
    interval: Theme.motion.dockRevealDelay
    onTriggered: win.settle(true)
  }

  Timer {
    id: hideTimer
    interval: Theme.motion.dockHideDelay
    onTriggered: win.settle(false)
  }

  onModeChanged: {
    console.info("dock: autohide " + mode)
    win.checkOverlap()
    // the zone came or went: the windows move a moment later
    recheck.restart()
    win.sync()
  }
  onHeldChanged: win.sync()
  onOverlapChanged: win.sync()
  onShownChanged: {
    DockState.autohideShown = win.shown
    if (!win.shown) {
      // back to rest at once: it is on its way out of the screen
      win.armed = false
      follower.reset()
    }
    win.sync()
  }
  Connections {
    target: windowHover
    function onHoveredChanged() {
      DockState.magnifyHovered = windowHover.hovered
      if (!windowHover.hovered) win.armed = false
      win.sync()
    }
  }
  Connections {
    target: stripHover
    function onHoveredChanged() { win.sync() }
  }
  Component.onCompleted: {
    ScreenInsets.setRest(win.restHeight)
    win.checkOverlap()
    win.sync()
  }

  // what the OSD stays above (services/ScreenInsets)
  readonly property real inset: win.visible ? Autohide.bottomInset(win.mode, win.shown, win.restHeight) : 0
  property string _insetScreen: ""
  onInsetChanged: win._publishInset()
  onScreenChanged: win._publishInset()
  function _publishInset() {
    const name = win.screen ? win.screen.name : ""
    if (win._insetScreen && win._insetScreen !== name) ScreenInsets.setBottom("dock", win._insetScreen, 0)
    win._insetScreen = name
    if (name) ScreenInsets.setBottom("dock", name, win.inset)
  }
  Component.onDestruction: {
    if (win._insetScreen) ScreenInsets.setBottom("dock", win._insetScreen, 0)
    ScreenInsets.setRest(0)
  }
  onRestHeightChanged: ScreenInsets.setRest(win.restHeight)

  // ---- smart: does a window touch the dock's place?

  function checkOverlap() {
    if (win.mode !== "smart") {
      win.overlap = false
      DockState.autohideOverlap = false
      return
    }
    overlapDebounce.restart()
  }

  Timer {
    id: overlapDebounce
    interval: 60
    onTriggered: if (!overlapProc.running) overlapProc.running = true
  }

  Timer {
    id: recheck
    interval: 500
    onTriggered: win.checkOverlap()
  }

  Process {
    id: overlapProc
    command: ["sh", "-c", "hyprctl -j monitors && printf '\\n--\\n' && hyprctl -j clients"]
    stdout: StdioCollector {
      id: overlapOut
    }
    onExited: code => {
      if (code !== 0 || win.mode !== "smart" || !win.screen) return
      const snap = Autohide.parseSnapshot(overlapOut.text)
      if (!snap) return
      // the resting card + margin (magnify's room around it doesn't count)
      const rect = {
        x: Math.round((win.screen.width - win.cardWidth) / 2),
        y: win.screen.height - win.restHeight,
        width: win.cardWidth,
        height: win.restHeight
      }
      const o = Autohide.overlaps(snap, win.screen.name, rect)
      win.overlap = o
      DockState.autohideOverlap = o
    }
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (win.mode === "smart" && win._overlapEvents.indexOf(event.name) >= 0) win.checkOverlap()
    }
  }

  // the Hyprland events after which a window may have come to or left the dock's place
  readonly property var _overlapEvents: ["openwindow", "closewindow", "movewindow", "movewindowv2",
    "changefloatingmode", "fullscreen", "pin", "workspace", "workspacev2", "focusedmon",
    "focusedmonv2", "activespecial", "activespecialv2", "activewindowv2", "monitoradded",
    "monitorremoved", "configreloaded"]

  Connections {
    target: DockState
    function onHoveredIdChanged() {
      if (DockState.hoveredId === "" || DockState.menuId !== "" || DockState.folderId !== "" || DockState.drag !== null) {
        tooltipDelay.stop()
        DockState.tooltipId = ""
      } else if (DockState.tooltipId !== "") {
        DockState.tooltipId = DockState.hoveredId
      } else {
        tooltipDelay.restart()
      }
    }
    function onFolderIdChanged() { onMenuIdChanged() }
    function onMenuIdChanged() {
      if (DockState.menuId !== "" || DockState.folderId !== "") {
        tooltipDelay.stop()
        DockState.tooltipId = ""
      }
    }
  }

  Timer {
    id: tooltipDelay
    interval: Theme.motion.dockTooltipDelay
    onTriggered: if (DockState.hoveredId !== "" && DockState.menuId === "" && DockState.folderId === "") DockState.tooltipId = DockState.hoveredId
  }

  DockTooltip {
    target: win.visible ? row.itemFor(DockState.tooltipId) : null
    entry: DockState.view(DockState.tooltipId)
    layoutRev: row.layoutRev
  }

  // the still frames of windows being minimized (components/thumbnails/Frames), taken in this
  // window off screen, as big as the tile shows them (grown by the wave at its peak)
  FrameCapturer {
    maxWidth: Math.ceil(Theme.dock.thumbWidth * win.peak)
    maxHeight: Math.ceil(Theme.dock.thumbHeight * win.peak)
    dpr: win.devicePixelRatio > 0 ? win.devicePixelRatio : 1
  }

  // the keyboard comes to this window while the menu is open (on demand): the menu's keys
  Item {
    focus: true
    Keys.onPressed: event => DockState.folderId === "overflow" ? dockOverflow.key(event)
                           : DockState.folderId !== "" ? folderPopover.key(event) : dockMenu.key(event)
  }

  DockOverflow {
    id: dockOverflow
    target: win.visible && DockState.folderId === "overflow" ? row.itemFor("overflow") : null
    dockWindow: win
    layoutRev: row.layoutRev
  }

  FolderPopover {
    id: folderPopover
    target: win.visible && DockState.folderId !== "overflow" ? row.itemFor(DockState.folderId) : null
    entry: DockState.view(DockState.folderId)
    dockWindow: win
    layoutRev: row.layoutRev
  }

  DockMenu {
    id: dockMenu
    // an item in "⋯": its menu opens over "⋯"
    target: !win.visible ? null : DockState.isHidden(DockState.menuId) ? row.itemFor("overflow") : row.itemFor(DockState.menuId)
    entry: DockState.view(DockState.menuId)
    dockWindow: win
    layoutRev: row.layoutRev
  }
}
