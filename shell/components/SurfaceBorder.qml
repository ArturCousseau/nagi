import QtQuick
import Quickshell
import qs

// The thin line round a surface (border.surface, color.line): the last child of the
// surface's Rectangle, on top of its content, same corners. Off with Settings
// appearance.surfaceBorders (Settings > Appearance > Surface borders). Never takes input.
// The greeter's copy has no Settings (nothing there reads ~/.config): there it is on, the
// default, without a ReferenceError (40a2).
// The width is a whole number of physical pixels (border.surface × the screen's scale, rounded,
// at least 1): at a fractional scale Qt drew a 1.5 px line as 1 or 2 px from one run to the
// next, so the same panel had a thinner border sometimes (44a, fixed in 44d).
Rectangle {
  // the window's scale, given by a surface where QsWindow.window isn't reachable: in the OSD it
  // was null and Screen read 1, so the line came out 1.5 px at scale 1.5, half of it blurred
  // (and lost at the bottom edge on the real screen, 44d2)
  property real windowScale: 0
  readonly property real dpr: windowScale > 0 ? windowScale
                            : QsWindow.window ? QsWindow.window.devicePixelRatio : (Screen.devicePixelRatio > 0 ? Screen.devicePixelRatio : 1)
  readonly property real line: Theme.border.surface <= 0 ? 0 : Math.max(1, Math.round(Theme.border.surface * dpr)) / dpr

  anchors.fill: parent
  radius: parent.radius
  color: "transparent"
  border.width: (typeof Settings === "undefined" || Settings.surfaceBorders) ? line : 0
  border.color: Theme.color.line
  z: 1
  enabled: false
}
