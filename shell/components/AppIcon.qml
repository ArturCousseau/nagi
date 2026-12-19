import QtQuick
import qs

// A notification's app icon in a square (toasts, the notification panel): `size` × `size`,
// color.surface behind, the icon (or the notification's image) filling it.
// No source, a load error, or the icon provider's placeholder → Nagi's `bell` (icons.json),
// `glyph` px, fgSubtle, centred in the square.
// The dock: `backing: false` (the app's own icon, nothing behind it; the square shows only
// when there is no icon) and `fallbackIcon: ""` (no glyph in it).
//
// The placeholder: for a name the icon theme lists but can't load at the requested size
// (dialog-question here), Quickshell's provider returns a magenta/black checkerboard with
// status Ready. So the icon shows only when it is Ready and a probe has checked the pixels.
Item {
  id: root

  property url source: ""
  property real size: Theme.notification.iconSize
  property real glyph: Theme.notification.iconGlyph
  property real radius: Theme.radius.chip
  property bool backing: true          // color.surface behind the icon
  property string fallbackIcon: "bell" // Nagi icon (icons.json) when there's none; "" = none

  implicitWidth: size
  implicitHeight: size

  Rectangle {
    anchors.fill: parent
    visible: root.backing || !icon.visible
    radius: root.radius
    color: Theme.color.surface
  }

  Image {
    id: icon
    property bool placeholder: false
    property bool checked: false  // the probe has looked at it: no checker frame flashes
    anchors.fill: parent
    visible: status === Image.Ready && checked && !placeholder
    source: root.source
    sourceSize.width: root.size * 2
    sourceSize.height: root.size * 2
    fillMode: Image.PreserveAspectCrop
    smooth: true
    mipmap: true
    asynchronous: true
    onSourceChanged: {
      placeholder = false
      checked = false
    }
    onStatusChanged: if (status === Image.Ready) probe.check(source, sourceSize)
  }

  // draws the loaded icon at 8×8 and looks for the provider's checkerboard: one diagonal
  // magenta, the other black (either way round). The placeholder is a tiny checker
  // stretched with smoothing, so only the corner pixels keep the pure colors.
  Canvas {
    id: probe
    width: 8
    height: 8
    z: -1  // under the icon; cleared after the read, so nothing of it shows

    property url target: ""
    function check(url, size) {
      if (target !== "" && String(target) !== String(url)) unloadImage(target)
      target = url
      loadImage(url, size)  // same request size as the Image: same provider answer
      if (isImageLoaded(url)) requestPaint()
    }
    onImageLoaded: requestPaint()

    onPaint: {
      if (target === "" || !isImageLoaded(target)) return
      const ctx = getContext("2d")
      ctx.clearRect(0, 0, 8, 8)
      ctx.drawImage(target, 0, 0, 8, 8)
      const d = ctx.getImageData(0, 0, 8, 8).data
      const at = (x, y) => (y * 8 + x) * 4
      const magenta = i => d[i] > 150 && d[i + 1] < 40 && d[i + 2] > 150 && d[i + 3] > 200
      const black = i => d[i] < 40 && d[i + 1] < 40 && d[i + 2] < 40 && d[i + 3] > 200
      const a = [at(0, 0), at(7, 7)]
      const b = [at(7, 0), at(0, 7)]
      icon.placeholder = (a.every(magenta) && b.every(black)) || (a.every(black) && b.every(magenta))
      icon.checked = true
      ctx.clearRect(0, 0, 8, 8)
    }
  }

  // no icon, or it didn't load: the bell
  Icon {
    visible: !icon.visible && root.fallbackIcon !== ""
    anchors.centerIn: parent
    name: root.fallbackIcon || "bell"
    size: root.glyph
    color: Theme.color.fgSubtle
  }
}
