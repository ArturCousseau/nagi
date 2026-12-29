pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.components
import qs.services
import "../services/js/capture.js" as C

// The selection layer on one monitor (state in Capture): the screen dimmed outside what is
// chosen, a thin stamp red frame (region: with corner handles), its size in logical px, and
// on the focused monitor the mode bar and its key hints: centred capture.barMargin over the
// bottom edge (and over an autohide dock that shows, ScreenInsets); a selection (or a window)
// that comes within capture.barAvoidGap of them puts them just over it (C.barPlacement).
// Pointer: region: drag draws, a corner resizes, a drag inside moves, a double click inside
// confirms; window: hover highlights, a click chooses; screen: a click on the monitor chooses.
// Keys: Enter confirms; Esc cancels; arrows move the region 1 px (Shift: 10), Ctrl: resize
// it; R / W / S region, window, screen; Space the next one; C capture, V record; A audio; M mic; B camera;
// D delay; F freeze. Frozen: the monitor's still frame under it all.
PanelWindow {
  id: win

  required property var modelData
  screen: modelData

  anchors { top: true; bottom: true; left: true; right: true }
  exclusionMode: ExclusionMode.Ignore
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.namespace: "nagi-capture"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
  color: "transparent"
  visible: scaleFix.shown

  ScaleFix { id: scaleFix; window: win; name: "capture" }

  readonly property real dpr: devicePixelRatio > 0 ? devicePixelRatio : 1
  function px(v) { return Math.round(v * dpr) / dpr }

  readonly property bool isHome: Capture.home === win.modelData.name
  readonly property bool akane: Theme.layout.capture === "akane"
  // the target in this window's coordinates, and the part of it on this monitor
  readonly property var local: Capture.target
    ? { x: Capture.target.x - win.modelData.x, y: Capture.target.y - win.modelData.y, w: Capture.target.w, h: Capture.target.h }
    : null
  readonly property bool shows: !!local && local.x < width && local.y < height && local.x + local.w > 0 && local.y + local.h > 0
  readonly property real holeLeft: shows ? Math.max(0, local.x) : 0
  readonly property real holeTop: shows ? Math.max(0, local.y) : 0
  readonly property real holeRight: shows ? Math.min(width, local.x + local.w) : 0
  readonly property real holeBottom: shows ? Math.min(height, local.y + local.h) : 0

  Item {
    id: root
    anchors.fill: parent
    focus: true
    opacity: Capture.committing ? 0 : 1

    // confirmed: gone as soon as the compositor shows the empty frame. Closed before that, Hyprland
    // fades the last one it had, and its border was in the picture (1 in 60). So the empty frame
    // is followed from its start, after opacity went to 0 (an older one may still be on its way here),
    // and then a second one: its swap waits until the first was taken
    property int emptied: 0
    Connections {
      target: Capture.committing ? root.Window.window : null
      function onAfterAnimating() { if (root.emptied === 0) root.emptied = 1 }
      function onAfterSynchronizing() { if (root.emptied === 1) root.emptied = 2 }
      function onFrameSwapped() {
        if (root.emptied === 2) {
          root.emptied = 3
          root.Window.window.requestUpdate()
        } else if (root.emptied === 3) {
          root.emptied = 4
          Capture.hidden(win.modelData.name)
        }
      }
    }

    Keys.onPressed: event => {
      const step = event.modifiers & Qt.ShiftModifier ? 10 : 1
      const resize = !!(event.modifiers & Qt.ControlModifier)
      if (event.key === Qt.Key_Escape) Capture.cancel()
      else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) Capture.confirm()
      else if (event.key === Qt.Key_Left) Capture.nudge(-step, 0, resize)
      else if (event.key === Qt.Key_Right) Capture.nudge(step, 0, resize)
      else if (event.key === Qt.Key_Up) Capture.nudge(0, -step, resize)
      else if (event.key === Qt.Key_Down) Capture.nudge(0, step, resize)
      else if (event.modifiers & (Qt.ControlModifier | Qt.AltModifier | Qt.MetaModifier)) return
      else if (event.key === Qt.Key_R) Capture.setMode("region")
      else if (event.key === Qt.Key_W) Capture.setMode("window")
      else if (event.key === Qt.Key_S) Capture.setMode("screen")
      else if (event.key === Qt.Key_Space) Capture.cycleMode()
      else if (event.key === Qt.Key_C) Capture.setRecord(false)
      else if (event.key === Qt.Key_V) Capture.setRecord(true)
      else if (event.key === Qt.Key_A) Capture.toggleAudio()
      else if (event.key === Qt.Key_M) Capture.toggleMic()
      else if (event.key === Qt.Key_B) Capture.toggleCamera()
      else if (event.key === Qt.Key_D) Capture.cycleDelay()
      else if (event.key === Qt.Key_F) Capture.toggleFreeze()
      else return
      event.accepted = true
    }

    // ------------------------------------------------------------ frozen

    // this monitor's frame from when the selection began, pixel for pixel under the dim
    Image {
      readonly property var frame: Capture.still ? Capture.frozen.frames.find(f => f.name === win.modelData.name) || null : null
      anchors.fill: parent
      visible: !!frame
      source: frame ? "file://" + Capture.frozen.dir + "/" + frame.name + ".ppm" : ""
      cache: false
    }

    // ------------------------------------------------------------ dim

    // four pieces around the hole (no hole: the first covers everything)
    component Shade: Rectangle {
      color: Theme.color.scrim
      opacity: Theme.capture.dimOpacity
    }
    Shade { width: win.width; height: win.shows ? win.holeTop : win.height }
    Shade { visible: win.shows; y: win.holeBottom; width: win.width; height: win.height - win.holeBottom }
    Shade { visible: win.shows; y: win.holeTop; width: win.holeLeft; height: win.holeBottom - win.holeTop }
    Shade { visible: win.shows; x: win.holeRight; y: win.holeTop; width: win.width - win.holeRight; height: win.holeBottom - win.holeTop }

    // ------------------------------------------------------------ pointer

    MouseArea {
      id: mouse
      anchors.fill: parent
      hoverEnabled: true

      // what the press took hold of: "" a new region, "inside" move, a corner resize
      property string grab: ""
      property point from
      property var start: null
      property string over: ""

      cursorShape: {
        if (Capture.mode !== "region") return Qt.PointingHandCursor
        const g = pressed ? grab : over
        if (g === "inside") return Qt.SizeAllCursor
        if (g === "nw" || g === "se") return Qt.SizeFDiagCursor
        if (g === "ne" || g === "sw") return Qt.SizeBDiagCursor
        return Qt.CrossCursor
      }

      function point(e) { return Qt.point(e.x + win.modelData.x, e.y + win.modelData.y) }

      function hover(p) {
        if (Capture.mode === "window") {
          const w = C.windowAt(Capture.windows, p.x, p.y)
          Capture.hovered = w ? w.address : ""
        } else if (Capture.mode === "screen") {
          Capture.output = win.modelData.name
        } else {
          over = C.grabAt(Capture.region, p.x, p.y, Theme.capture.handleHit)
        }
      }

      onPositionChanged: e => {
        const p = point(e)
        if (Capture.mode !== "region" || !pressed) {
          hover(p)
          return
        }
        if (grab === "inside") {
          Capture.region = C.moveRect(start, p.x - from.x, p.y - from.y, Capture.bounds)
        } else {
          // a corner: from the opposite one; a new region: from the press
          const a = grab === "" ? from : C.anchorOf(start, grab)
          const dx = grab === "" ? p.x : p.x - from.x + (grab.charAt(1) === "w" ? start.x : start.x + start.w)
          const dy = grab === "" ? p.y : p.y - from.y + (grab.charAt(0) === "n" ? start.y : start.y + start.h)
          Capture.region = C.dragRect(a.x, a.y, dx, dy, Capture.bounds)
        }
      }

      onPressed: e => {
        const p = point(e)
        if (Capture.mode !== "region") {
          hover(p)
          return
        }
        from = p
        start = Capture.region
        grab = C.grabAt(Capture.region, p.x, p.y, Theme.capture.handleHit)
        if (grab === "") Capture.region = null
      }

      onReleased: e => { if (Capture.mode === "region") hover(point(e)) }

      onDoubleClicked: e => {
        const p = point(e)
        if (Capture.mode === "region" && C.contains(Capture.region, p.x, p.y)) Capture.confirm()
      }

      onClicked: e => {
        if (Capture.mode === "region") return
        if (Capture.mode === "window" && !C.windowAt(Capture.windows, point(e).x, point(e).y)) return
        Capture.confirm()
      }
    }

    // ------------------------------------------------------------ frame

    Rectangle {
      visible: win.shows
      x: win.local ? win.local.x : 0
      y: win.local ? win.local.y : 0
      width: win.local ? win.local.w : 0
      height: win.local ? win.local.h : 0
      color: "transparent"
      border.width: Theme.capture.border
      border.color: Theme.color.selection
    }

    Repeater {
      model: ["nw", "ne", "sw", "se"]
      Rectangle {
        required property string modelData
        visible: win.shows && Capture.mode === "region"
        width: Theme.capture.handleSize
        height: Theme.capture.handleSize
        x: win.local ? win.px((modelData.charAt(1) === "w" ? win.local.x : win.local.x + win.local.w) - width / 2) : 0
        y: win.local ? win.px((modelData.charAt(0) === "n" ? win.local.y : win.local.y + win.local.h) - height / 2) : 0
        color: Theme.color.selection
      }
    }

    // "W × H", over the top left corner; no room there: inside it (Shizuka)
    Rectangle {
      id: sizeTag
      readonly property bool above: !!win.local && win.local.y >= height + Theme.capture.sizeGap
      visible: win.shows && !win.akane
      width: Math.ceil(sizeText.implicitWidth) + 2 * Theme.capture.sizePaddingX
      height: Theme.capture.sizeHeight
      x: win.local ? win.px(Math.max(0, Math.min(win.width - width, win.local.x + (above ? 0 : Theme.capture.sizeGap)))) : 0
      y: win.local ? win.px(Math.max(0, Math.min(win.height - height, above ? win.local.y - height - Theme.capture.sizeGap : win.local.y + Theme.capture.sizeGap))) : 0
      color: Theme.color.bgAlt
      radius: Theme.radius.chip

      Label {
        id: sizeText
        anchors.centerIn: parent
        text: win.local ? win.local.w + " × " + win.local.h : ""
        font.family: Theme.font.display
        font.weight: Theme.font.displayWeight
        font.pixelSize: Theme.capture.sizeSize
      }
    }

    // layout.capture akane (44e, the canvas's Capture): "W × H" big (ValueText, capture.sizeSize),
    // no backing, outside the selection: over its top left corner, else under its bottom left,
    // else inside (js/capture.js sizeLabelPlace)
    ValueText {
      id: bigSize
      readonly property var place: win.local
        ? C.sizeLabelPlace(win.local, { w: width, h: height }, { w: win.width, h: win.height }, Theme.capture.sizeGap)
        : null
      visible: win.shows && win.akane
      pixelSize: Theme.capture.sizeSize
      topColor: Theme.color.scrimValueTop
      bottomColor: Theme.color.scrimValueBottom
      text: win.local ? win.local.w + " × " + win.local.h : ""
      x: place ? win.px(place.x) : 0
      y: place ? win.px(place.y) : 0
    }

    // ------------------------------------------------------------ bar

    // the bar and its hints, placed together
    readonly property var place: C.barPlacement({ w: win.width, h: win.height },
      { w: Math.max(bar.width, hints.width), h: bar.height + Theme.capture.hintsGap + hints.height },
      Capture.mode === "screen" ? null : win.local, Theme.capture.barMargin,
      ScreenInsets.bottoms[win.modelData.name] || 0, Theme.capture.barAvoidGap, Theme.size.bar)
    // over the selection instead of at the bottom (logged when it changes)
    readonly property bool lifted: place.y < win.height - Theme.capture.barMargin - (ScreenInsets.bottoms[win.modelData.name] || 0)
                                   - (bar.height + Theme.capture.hintsGap + hints.height)
    onLiftedChanged: if (win.isHome) console.info("capture: mode bar " + (lifted ? "over the selection" : "at the bottom"))

    ModeBar {
      id: bar
      visible: win.isHome
      x: win.px((win.width - width) / 2)
      y: win.px(root.place.y)
    }

    Row {
      id: hints
      visible: win.isHome
      anchors.horizontalCenter: bar.horizontalCenter
      y: bar.y + bar.height + Theme.capture.hintsGap
      spacing: Theme.capture.hintGap

      CaptureHint { key: "↵"; text: Capture.record ? "record" : "capture" }
      CaptureHint { key: "space"; text: "switch mode" }
      CaptureHint { key: "esc"; text: "cancel" }
    }
  }
}
