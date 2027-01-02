import QtQuick
import QtQuick.Effects
import qs

// The chosen item's stamp in a panel (35b): an applet.markSize square in color.active after
// the name. `hollow` (the panel is off): only an outline in color.offMuted.
// applet.markGlow > 0 (Akane): a red glow round it (applet.markGlowOpacity); never when hollow.
Rectangle {
  property bool hollow: false
  readonly property bool glowing: !hollow && Theme.applet.markGlow > 0

  width: Theme.applet.markSize
  height: width
  radius: Theme.radius.chip
  color: hollow ? "transparent" : Theme.color.active
  border.width: hollow ? Theme.size.dividerWidth : 0
  border.color: Theme.color.offMuted

  // (not where it is drawn by software, with no effects: the stamp would go too)
  layer.enabled: glowing && GraphicsInfo.api !== GraphicsInfo.Software
  layer.effect: MultiEffect {
    autoPaddingEnabled: true
    shadowEnabled: true
    shadowColor: Theme.color.active
    shadowOpacity: Theme.applet.markGlowOpacity
    shadowBlur: Math.min(1, Theme.applet.markGlow / 16)
  }
}
