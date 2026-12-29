import QtQuick
import Quickshell
import qs

// A level, in the theme's style (Theme.meter.style, 53b):
//   blocks  ▓▓▓▓▓▓▓▓▒░░░░░, drawn with the bundled Departure Mono whatever the theme's fonts are
//   bar     a smooth line, meter.height thick with meter.radius corners
//   slider  the bar with a knob (meter.knob, meter.knobRadius) where it can be set (`settable`);
//           what only shows a level (battery, countdowns, the OSD) has none
// The width is the same rule in the three (Theme.layout.meter): what the blocks take, or all of
// maxWidth. bar and slider show the value as it is; blocks lands on whole ones:
//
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

  property string style: Theme.meter.style
  readonly property bool smooth: style !== "blocks"
  property bool settable: false
  // being dragged: a smooth one follows the pointer, with no animation behind it
  property bool held: false
  // smooth: this wide, whatever layout.meter says (0: by the rule); blocks: the owner's `blocks`
  property real span: 0
  readonly property bool knobbed: style === "slider" && settable
  readonly property real knobSize: knobbed ? px(Theme.meter.knob) : 0

  function px(v) { return Math.max(1, Math.round(v * screenScale)) / screenScale }

  // the level asked for by a click or a drag at `x`: smooth, in steps of 1 %, 0 included (the
  // knob's centre goes under the pointer); blocks, the whole block under it, one at least
  function fractionAt(x) {
    if (!root.smooth) return Math.max(1, Math.min(root.count, Math.ceil(x / root.width * root.count))) / root.count
    const run = root.width - root.knobSize
    return run > 0 ? Math.round(Math.max(0, Math.min(1, (x - root.knobSize / 2) / run)) * 100) / 100 : 0
  }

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
  // the fillColor of a muted one: a smooth fill needs more distance from the track than the blocks'
  // two patterns do
  readonly property color mutedColor: smooth ? Theme.color.offMuted : Theme.color.offDim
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
    if (root.smooth) return v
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
  readonly property real smoothWidth: span > 0 ? span : layout === "full" && maxWidth > 0 ? maxWidth : count * blockAdvance
  implicitWidth: smooth ? Math.floor(smoothWidth * screenScale + 0.001) / screenScale
               : Math.round(label.implicitWidth * label.scale * screenScale) / screenScale
  implicitHeight: smooth ? Math.max(px(Theme.meter.height), knobSize)
                : 2 * Math.round(label.implicitHeight * label.scale * screenScale / 2) / screenScale
  width: implicitWidth
  height: implicitHeight

  // An isolated change eases in and out (InOutCubic). A change that arrives
  // while animating continues from the shown value with ease-out only
  // (OutCubic), so it never restarts slow. Duration follows the distance left.
  // target is always the latest value, so a stale value can't pull it back.
  onTargetChanged: {
    const retarget = anim.running
    anim.stop()
    if (!root.animated || (root.held && root.smooth)) {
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

  onStyleChanged: root.snap()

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

  // smooth: whole physical pixels on every edge, wherever the owner's layout puts the item
  // (reading every ancestor's x / y keeps it a live binding, as Divider's)
  function _offset(axis) {
    let v = 0
    for (let p = root; p; p = p.parent) v += p[axis]
    return Math.round(v * root.screenScale) / root.screenScale - v
  }

  Item {
    id: line
    visible: root.smooth
    x: visible ? root._offset("x") : 0
    y: visible ? root._offset("y") : 0
    width: root.width
    height: root.height

    readonly property real run: width - root.knobSize
    // the filled part: a pixel at least when there is a level, one short of the end under 100 %;
    // with a knob, up to its centre
    readonly property real fill: {
      if (root.shown <= 0 && !root.knobbed) return 0
      const w = Math.round((root.knobSize / 2 + root.shown * run) * root.screenScale)
      const all = Math.round(width * root.screenScale)
      return (root.shown >= 1 && !root.knobbed ? all : Math.max(1, Math.min(all - 1, w))) / root.screenScale
    }
    readonly property real part: width > 0 ? fill / width : 0

    // one rectangle, cut in two colors by a gradient with no fade: its corners stay whole
    // however short the filled part is. The two stops of the cut are a hair apart (far under a
    // pixel): at the same place Qt takes them in any order
    readonly property real hair: 0.00005
    Rectangle {
      id: track
      width: parent.width
      height: root.px(Theme.meter.height)
      y: Math.floor((parent.height - height) / 2 * root.screenScale) / root.screenScale
      radius: Math.min(Theme.meter.radius, height / 2)
      gradient: Gradient {
        orientation: Gradient.Horizontal
        GradientStop { position: 0; color: line.part > 0 ? root.fillColor : Theme.color.border }
        GradientStop { position: Math.max(0, line.part - line.hair); color: line.part > 0 ? root.fillColor : Theme.color.border }
        GradientStop { position: Math.min(1, line.part + line.hair); color: line.part < 1 ? Theme.color.border : root.fillColor }
        GradientStop { position: 1; color: line.part < 1 ? Theme.color.border : root.fillColor }
      }
    }

    Rectangle {
      visible: root.knobbed
      width: root.knobSize
      height: width
      x: Math.round(root.shown * line.run * root.screenScale) / root.screenScale
      y: Math.floor((parent.height - height) / 2 * root.screenScale) / root.screenScale
      radius: Math.min(Theme.meter.knobRadius, height / 2)
      color: root.fillColor
    }
  }

  Label {
    id: label
    visible: !root.smooth
    textFormat: Text.StyledText
    text: root.smooth ? "" : root._markup()
    // pixel font: always native, whatever font.renderType says (crisp only on whole px)
    renderType: Text.NativeRendering
    font.family: Theme.font.blocks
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
