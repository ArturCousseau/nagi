import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs
import qs.components
import qs.services

// The OSD card (content and timing in Osd): osd.width × osd.height for every type (it never
// resizes when the type changes), centred at the bottom of the focused monitor,
// osd.marginBottom above the dock's resting height (ScreenInsets.rest), always: the window
// ignores exclusive zones, so the dock shown, hidden (autohide), reserving a zone, absent
// from this monitor or a fullscreen window never moves it.
// Background color.bgAlt, radius.panel, no border. layout.feedback "akane": OsdAkane's
// arrangement (osd.width × osd.height from the theme: 360 × 84). Overlay layer, no keyboard focus,
// empty input region: it never takes focus or clicks.
// Fades in and out over motion.osdFade (instant when motion is off). A new show while
// it's up swaps the content in place: no fade, the meter keeps animating from where it is.
PanelWindow {
  id: win

  screen: {
    const m = Hyprland.focusedMonitor
    return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
  }

  anchors.bottom: true
  // fixed: above the dock's resting height (services/ScreenInsets)
  margins.bottom: Theme.osd.marginBottom + ScreenInsets.rest
  implicitWidth: Theme.osd.width
  implicitHeight: Theme.osd.height
  exclusionMode: ExclusionMode.Ignore
  exclusiveZone: 0
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.namespace: "nagi-osd"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
  mask: Region {}
  color: "transparent"

  visible: Osd.open || card.opacity > 0

  Binding { target: Osd; property: "onScreen"; value: win.visible }

  readonly property real dpr: devicePixelRatio > 0 ? devicePixelRatio : 1
  function px(v) { return Math.round(v * dpr) / dpr }

  Connections {
    target: Osd
    function onShown(snapMeter) {
      if (snapMeter) (card.akane ? akaneCard.meter : meter).snap()
    }
  }

  Rectangle {
    id: card
    anchors.fill: parent
    color: Theme.color.bgAlt
    radius: Theme.radius.panel
    opacity: Osd.open ? 1 : 0

    SurfaceBorder { windowScale: win.dpr }

    Behavior on opacity {
      enabled: Theme.motion.enabled
      NumberAnimation { duration: Theme.motion.osdFade; easing.type: Easing.InOutQuad }
    }

    readonly property bool isValue: Osd.kind === "value"
    readonly property color tint: card.isValue ? (Osd.muted ? Theme.color.off : Theme.color.fg)
                                : !Osd.on ? Theme.color.offMuted
                                : Osd.warning ? Theme.color.warning : Theme.color.fg

    // value: icon, meter and number as one group, centred in the card. The number box
    // is as wide as "100", right aligned, so the group keeps its place from 5 to 100
    // ("muted" takes the same box, right aligned). Same gap (space.md) on both sides of
    // the meter.
    // state: icon and label on the left (osd.padding), status and mark on the right.
    readonly property real gap: Theme.space.md
    readonly property real numberWidth: Math.ceil(numberMetrics.advanceWidth * win.dpr) / win.dpr
    readonly property real groupWidth: icon.width + gap + meter.width + gap + numberWidth
    readonly property real groupX: win.px((card.width - groupWidth) / 2)

    readonly property bool akane: Theme.layout.feedback === "akane"

    OsdAkane {
      id: akaneCard
      dpr: win.dpr
      visible: card.akane
    }

    Item {
      id: plain
      anchors.fill: parent
      visible: !card.akane

      TextMetrics {
        id: numberMetrics
        text: "100"
        font: number.font
      }

      Icon {
        id: icon
        x: card.isValue ? card.groupX : Theme.osd.padding
        y: win.px((card.height - height) / 2)
        name: Osd.icon
        color: card.tint
      }

      // ---------------------------------------------------------- value

      BlockMeter {
        id: meter
        visible: card.isValue
        x: win.px(icon.x + icon.width + card.gap)
        y: win.px((card.height - height) / 2)
        value: Osd.value
        fillColor: Osd.muted ? Theme.color.offDim : Theme.color.fg
      }

      Label {
        id: number
        visible: card.isValue && !Osd.muted
        x: win.px(meter.x + meter.width + card.gap)
        width: card.numberWidth
        horizontalAlignment: Text.AlignRight
        anchors.verticalCenter: parent.verticalCenter
        text: Math.round(Osd.value * 100)
        font.family: Theme.font.display
        font.weight: Theme.font.displayWeight
        font.pixelSize: Theme.osd.valueSize
        color: Theme.color.fg
      }

      Label {
        visible: card.isValue && Osd.muted
        x: number.x
        width: card.numberWidth
        horizontalAlignment: Text.AlignRight
        anchors.verticalCenter: parent.verticalCenter
        text: "muted"
        font.pixelSize: Theme.size.textSmall
        color: Theme.color.off
      }

      // ---------------------------------------------------------- state

      Label {
        visible: !card.isValue
        x: win.px(icon.x + icon.width + Theme.space.lg)
        width: (status.visible ? status.x - Theme.space.md : card.width - Theme.osd.padding) - x
        elide: Text.ElideRight
        anchors.verticalCenter: parent.verticalCenter
        text: Osd.label
        color: card.tint
      }

      Label {
        id: status
        visible: !card.isValue && text !== ""
        x: Osd.mark ? mark.x - Theme.space.sm - implicitWidth : card.width - Theme.osd.padding - implicitWidth
        anchors.verticalCenter: parent.verticalCenter
        text: Osd.status
        font.pixelSize: Theme.size.textSmall
        color: Osd.on ? Theme.color.fgSubtle : Theme.color.off
      }

      // on: the stamp (color.active); off: an empty square
      Rectangle {
        id: mark
        visible: !card.isValue && Osd.mark
        width: Theme.osd.markSize
        height: width
        x: win.px(card.width - Theme.osd.padding - width)
        y: win.px((card.height - height) / 2)
        radius: Theme.radius.chip
        color: Osd.on ? Theme.color.active : "transparent"
        border.width: Osd.on ? 0 : Theme.osd.markBorder
        border.color: Theme.color.off
      }
    }
  }
}
