import QtQuick
import QtQuick.Effects
import Quickshell
import qs

// The emblem behind the login: branding/emblem.svg (the ocean palette), or emblem-light.svg in a
// light theme, far out of focus and faint. Decoration only. The file is square: `emblemWidth` wide and as tall. The
// greeter's copy carries branding/ next to shell/ and themes/ (install/greeter-files.sh).
Item {
  id: root

  width: Theme.greeter.emblemWidth
  height: width
  opacity: Theme.greeter.emblemOpacity

  Image {
    anchors.fill: parent
    source: Quickshell.shellDir + "/../branding/" + (Theme.scheme === "light" ? "emblem-light.svg" : "emblem.svg")
    sourceSize.width: root.width * 2
    sourceSize.height: root.height * 2
    smooth: true

    layer.enabled: true
    layer.effect: MultiEffect {
      blurEnabled: true
      blur: 1
      blurMax: Theme.greeter.emblemBlur
    }
  }
}
