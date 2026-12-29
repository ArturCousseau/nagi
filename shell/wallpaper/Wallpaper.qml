import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.components
import qs.services
import "js/source.js" as Source

// What is behind the windows on one screen: color.bg, and over it Settings.wallpaper
// (`nagi theme wallpaper`), cropped to fill. Background layer: no space reserved, no input,
// no keyboard. No image set, or one that can't be read (a warning): the colour alone. One of
// Nagi's own is drawn from the size that fits this screen.
PanelWindow {
  id: win

  required property var modelData
  screen: modelData

  anchors { top: true; bottom: true; left: true; right: true }
  exclusionMode: ExclusionMode.Ignore
  WlrLayershell.layer: WlrLayer.Background
  WlrLayershell.namespace: "nagi-wallpaper"
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
  mask: Region {}
  color: Theme.color.bg
  visible: scaleFix.shown

  // mapped again when the monitor's scale changes (ScaleFix)
  ScaleFix {
    id: scaleFix
    window: win
    name: "wallpaper"
  }

  readonly property size pixels: Qt.size(Math.round(win.screen.width * win.devicePixelRatio),
                                         Math.round(win.screen.height * win.devicePixelRatio))
  readonly property string source: Source.url(Source.sized(Settings.wallpaper, pixels.width, pixels.height),
                                              Quickshell.env("HOME"))

  // the shell came back (Startup): the first picture fades in over the colour that stood in
  // for it
  property bool drawn: false
  NumberAnimation {
    id: fadeIn
    target: picture
    property: "opacity"
    from: 0
    to: 1
    duration: Theme.motion.wallpaperIn
  }

  Image {
    id: picture
    anchors.fill: parent
    source: win.source
    fillMode: Image.PreserveAspectCrop
    // decoded at the screen's pixels, not the file's
    sourceSize: win.pixels
    asynchronous: true
    onStatusChanged: {
      if (status === Image.Error) console.warn("wallpaper: can't read " + Settings.wallpaper)
      else if (status === Image.Ready && Startup.again && !win.drawn && Theme.motion.enabled) fadeIn.start()
      if (status === Image.Ready) win.drawn = true
    }
  }
}
