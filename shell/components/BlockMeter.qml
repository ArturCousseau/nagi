import QtQuick
import Quickshell
import qs

// Fixed-width block bar: ▓▓▓▓▓▓▓▓▒░░░░░. Never stretches.
// The shown value animates to `value`: duration grows with the jump size,
// from motion.blockMin to motion.blockMax, cubic ease-in-out.
// At rest it always lands on whole blocks (see target).
// Each block has a fractional fill f (0–1): ░ empty, ▒ partial, ▓ full,
// and its color mixes from color.border to fillColor (color.fg) by f.
// Drawn as ONE Label (StyledText, a <font color> per block) so the glyphs sit on
// the font's own advance grid: separate text items at fractional x positions
// made the gaps between blocks irregular.
Item {
  id: root

  // arrangement (Theme.layout.meter): fixed (`blocks`, at most) | full (as many as maxWidth
  // holds: the meter spans the panel; with no maxWidth, `blocks`)
  readonly property string layout: Theme.layout.meter
  property real value: 0
  property int blocks: 14
  // the room there is (logical px; 0: no limit): blocks that don't fit are left out, so the
  // bar never crosses a panel's padding (36a). The value is spread over the ones shown
  property real maxWidth: 0
  readonly property real blockAdvance: one.advanceWidth * pixelSize / baseSize
  readonly property int count: maxWidth > 0 && blockAdvance > 0
                               ? Math.max(1, Math.min(layout === "full" ? 1000 : blocks, Math.floor(maxWidth / blockAdvance + 0.001))) : blocks
  property bool animated: Theme.motion.enabled
  // color of a full block (empty is always color.border); muted panels pass fgSubtle
  property color fillColor: Theme.color.fg
  // scale of the window this meter is on. The window's devicePixelRatio is the real
  // (fractional) one; Screen.devicePixelRatio is the rounded output scale (2 at 1.5).
  property real screenScale: QsWindow.window ? QsWindow.window.devicePixelRatio : Screen.devicePixelRatio
  // the size wanted (logical px; 0: size.monoTarget). The applet panels ask applet.blockSize
  property int targetSize: 0
  // logical px, snapped so the physical size is a multiple of 11 (1.5 → 14.67; 22 → 22)
  readonly property real pixelSize: Theme.monoSize(screenScale, targetSize)
  // whole logical px the font is requested at (see label): the smallest one
  // ≥ pixelSize whose physical size is also a multiple of 11 (1.5 → 22 = 33 phys)
  readonly property int baseSize: _baseSize(pixelSize, screenScale)

  function _baseSize(px, s) {
    const scale = s > 0 ? s : 1
    for (let k = 1; k <= 24; k++) {
      const logical = 11 * k / scale
      if (logical + 1e-6 >= px && Math.abs(logical - Math.round(logical)) < 1e-6) return Math.round(logical)
    }
    return Math.max(1, Math.round(px))
  }

  // At rest the meter shows whole blocks only: the animation target is the
  // value rounded to a whole block (at least 1 when > 0, all blocks only at
  // 100 %). Fractional blocks exist only while animating.
  readonly property real target: {
    const v = Math.max(0, Math.min(1, value))
    if (v >= 1) return 1
    if (v <= 0) return 0
    return Math.max(1, Math.min(count - 1, Math.round(v * count))) / count
  }
  // Plain property, no binding to target: a live binding would snap shown to
  // the target for a frame on every change, fighting the animation.
  property real shown: 0
  Component.onCompleted: shown = target

  // duration of the running (or last) animation, for the log/tests
  readonly property int lastDuration: anim.duration

  // Sizes snapped to whole physical px (height to an even count, so a centered
  // meter lands on whole px too): the glyph grid then starts on a pixel boundary.
  implicitWidth: Math.round(label.implicitWidth * label.scale * screenScale) / screenScale
  implicitHeight: 2 * Math.round(label.implicitHeight * label.scale * screenScale / 2) / screenScale
  width: implicitWidth
  height: implicitHeight

  // An isolated change eases in and out (InOutCubic). A change that arrives
  // while animating continues from the shown value with ease-out only
  // (OutCubic), so it never restarts slow. Duration follows the distance left.
  // target is always the latest value, so a stale value can't pull it back.
  onTargetChanged: {
    const retarget = anim.running
    anim.stop()
    if (!root.animated) {
      root.shown = root.target
      return
    }
    const distance = Math.abs(root.target - root.shown)
    anim.from = root.shown
    anim.to = root.target
    anim.easing.type = retarget ? Easing.OutCubic : Easing.InOutCubic
    anim.duration = Theme.motion.blockMin + (Theme.motion.blockMax - Theme.motion.blockMin) * distance
    anim.start()
  }

  // jump to the target without animating (a meter that reappears showing
  // something else, e.g. the OSD switching from volume to brightness)
  function snap() {
    anim.stop()
    shown = target
  }

  onAnimatedChanged: {
    if (!animated) {
      anim.stop()
      shown = target
    }
  }

  NumberAnimation {
    id: anim
    target: root
    property: "shown"
  }

  // block i fill f = clamp(shown × count − i, 0, 1)
  function _markup() {
    const border = Theme.color.border
    const fg = root.fillColor
    let out = ""
    for (let i = 0; i < root.count; i++) {
      const f = Math.max(0, Math.min(1, root.shown * root.count - i))
      const ch = f <= 0 ? "░" : (f >= 1 ? "▓" : "▒")
      // runtime color from the Theme, serialized as #rrggbb
      const c = Qt.tint(border, Qt.rgba(fg.r, fg.g, fg.b, f)).toString()
      out += "<font color=\"" + c + "\">" + ch + "</font>"
    }
    return out
  }

  TextMetrics {
    id: one
    text: "░"
    font: label.font
  }

  Label {
    id: label
    textFormat: Text.StyledText
    text: root._markup()
    // pixel font: always native, whatever font.renderType says (crisp only on whole px)
    renderType: Text.NativeRendering
    font.family: Theme.font.mono
    // Qt rounds font sizes to whole logical px (14.67 → 15 = 22.5 physical,
    // so glyph pixels and advances land on fractions and the gaps between
    // blocks go irregular). Ask for a whole size that is also crisp
    // (22 = 33 physical) and scale the item down to the exact size
    // (33 → 22 physical: each font pixel 3 → 2 physical px).
    font.pixelSize: root.baseSize
    scale: root.pixelSize / root.baseSize
    transformOrigin: Item.TopLeft
  }
}
