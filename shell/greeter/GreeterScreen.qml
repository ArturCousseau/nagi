import QtQuick
import Quickshell
import qs
import qs.components
import qs.greeter
import "../wallpaper/js/source.js" as Source

// What one screen of the greeter shows: the background and the emblem; those of
// Greeter.forms (js/data.js formScreens: the main display, else the cursor's, the lid
// considered) also the form, and Greeter.screenName the keyboard. Its window is
// GreeterWindow (the layer over everything) or, demo only, GreeterDemoWindow (always the form).
Item {
  id: root

  property var modelData
  // the keyboard is here; a name that is no screen (yet): the first
  readonly property bool keyboard: {
    if (Greeter.windowed) return true
    // a screen going away: its window goes too
    if (!Greeter.screenPicked || !modelData) return false
    const name = Greeter.screenName
    const there = Quickshell.screens.some(s => s.name === name)
    return there ? modelData.name === name : modelData === Quickshell.screens[0]
  }
  readonly property bool main: keyboard || (Greeter.screenPicked && !!modelData && Greeter.forms.indexOf(modelData.name) !== -1)

  // the demo's way out: the pointer moving is input. pointChanged also comes with the
  // pointer at rest (seen: ~2 a second, offscreen too), so only a new position counts
  HoverHandler {
    enabled: Greeter.demo
    property point last: Qt.point(-1, -1)
    onPointChanged: {
      const p = point.scenePosition
      if (p.x === last.x && p.y === last.y) return
      last = p
      Greeter.touch()
    }
  }

  // layout.greeter akane (44f): the theme's picture (greeter.wallpaper, the copy carries
  // default/wallpapers/greeter) on every screen, in the size of the screen; plain: the emblem
  readonly property bool akane: Theme.layout.greeter === "akane"
  readonly property real dpr: Screen.devicePixelRatio > 0 ? Screen.devicePixelRatio : 1
  readonly property string picture: akane && Theme.greeter.wallpaper !== ""
    ? Source.sized(Quickshell.shellDir + "/../default/wallpapers/greeter/" + Theme.greeter.wallpaper + "/1920x1080.png",
                   Math.round(width * root.dpr), Math.round(height * root.dpr))
    : ""

  Image {
    anchors.fill: parent
    visible: root.picture !== ""
    source: root.picture !== "" ? Source.url(root.picture, "") : ""
    fillMode: Image.PreserveAspectCrop
    asynchronous: true
    smooth: true
  }

  GreeterEmblem {
    visible: !root.akane
    x: Math.round(parent.width - Theme.greeter.emblemInset - width / 2)
    y: Math.round((parent.height - height) / 2)
  }

  Loader {
    anchors.fill: parent
    active: root.main
    focus: true

    // a form without the keyboard shows the other one's dots (GreeterField.mirror)
    sourceComponent: GreeterView { mirror: !root.keyboard }
  }

  // the demo, on every screen: what it is and the way out (40a2: a corner line was missed)
  Rectangle {
    visible: Greeter.demo
    width: parent.width
    height: Theme.greeter.demoBand
    color: Theme.color.warning

    Label {
      anchors.centerIn: parent
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.bg
      text: "DEMO — password: nagitest · Esc to exit"
    }
  }
}
