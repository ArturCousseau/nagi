import QtQuick
import Quickshell.Io
import qs
import qs.components
import "../wallpaper/js/source.js" as Source
import "../js/themes.js" as Themes

// A small drawing of a theme's desktop: its wallpaper, the bar, and a card with a number, a
// meter and a line, in the colors, the arrangement (layout.headline) and the meter's style
// (meter.style: a full bar for the blocks, a thin line, a thin line with a knob) of its own
// theme.json: a new theme needs nothing here. A user's theme is drawn over its base, as the
// shell does (js/themes.js). A theme.json that can't be read: only the frame.
Item {
  id: root

  property string theme: ""

  function parsed(text) {
    try { return JSON.parse(text) } catch (e) { return null }
  }

  // Nagi's theme of that id, or (none) the user's over its base
  readonly property var nagiSpec: root.parsed(file.text())
  readonly property var own: !nagiSpec && userFile.text() !== "" ? Themes.readUser(userFile.text(), Theme._isRepo) : null
  readonly property var spec: {
    if (!root.own) return root.nagiSpec
    const base = root.parsed(baseFile.text())
    if (!base) return null
    const made = Themes.combine(base, root.own.theme, root.theme, Theme.userThemesDir + root.theme)
    if (made.image !== "" && made.image === root.foundImage) made.tokens.wallpaper = made.image
    return made.tokens
  }

  // the user's theme names a picture of its folder: drawn once it is seen to be there
  readonly property string picture: root.own && root.own.theme && typeof root.own.theme.wallpaper === "string"
    && Themes.IMAGE.test(root.own.theme.wallpaper) ? Theme.userThemesDir + root.theme + "/" + root.own.theme.wallpaper : ""
  property string foundImage: ""
  // asked one at a time, and the answer is for the file asked
  function look() {
    if (probe.running || root.picture === "") return
    probe.asked = root.picture
    probe.running = true
  }
  onPictureChanged: root.look()
  Component.onCompleted: root.look()
  Process {
    id: probe
    property string asked: ""
    command: ["test", "-f", asked]
    onExited: code => {
      root.foundImage = code === 0 ? asked : ""
      if (asked !== root.picture) Qt.callLater(root.look)
    }
  }
  readonly property var meter: spec && spec.meter ? spec.meter : ({})
  readonly property bool smooth: meter.style === "bar" || meter.style === "slider"
  readonly property bool stacked: !!spec && !!spec.layout && spec.layout.headline === "stacked"

  function tone(name) {
    const c = root.spec ? root.spec.color : null
    return c && typeof c[name] === "string" ? c[name] : "transparent"
  }

  FileView {
    id: file
    path: root.theme !== "" ? Theme.themesDir + root.theme + "/theme.json" : ""
    blockLoading: true
    printErrors: false
  }
  FileView {
    id: userFile
    path: root.theme !== "" ? Theme.userThemesDir + root.theme + "/theme.json" : ""
    blockLoading: true
    printErrors: false
    watchChanges: true
    onFileChanged: reload()
  }
  FileView {
    id: baseFile
    path: root.own ? Theme.themesDir + root.own.base + "/theme.json" : ""
    blockLoading: true
    printErrors: false
  }

  Rectangle {
    anchors.fill: parent
    color: root.tone("bg")
    clip: true

    Image {
      anchors.fill: parent
      source: root.spec && typeof root.spec.wallpaper === "string"
        ? Source.url(Source.resolve(root.spec.wallpaper, Theme.themesDir + "../default/wallpapers"), "") : ""
      sourceSize.height: height * 2
      fillMode: Image.PreserveAspectCrop
      asynchronous: true
    }

    Rectangle {
      width: parent.width
      height: Theme.settings.miniBar
      color: root.tone("bg")
      Rectangle {
        anchors.bottom: parent.bottom
        width: parent.width
        height: Theme.size.dividerWidth
        color: root.tone("barLine")
      }
    }

    Rectangle {
      x: Theme.settings.miniInset
      y: Theme.settings.miniBar + Theme.settings.miniInset
      width: Theme.settings.miniCard
      height: lines.height + 2 * Theme.settings.miniInset
      color: root.tone("bgAlt")
      border.width: Theme.size.dividerWidth
      border.color: root.tone("line")

      Column {
        id: lines
        x: Theme.settings.miniInset
        y: Theme.settings.miniInset
        width: parent.width - 2 * x
        spacing: Theme.settings.miniGap

        Item {
          width: parent.width
          height: number.height + (root.stacked ? Theme.settings.miniGap / 2 + Theme.settings.miniMeter : 0)

          Label {
            id: number
            height: Theme.settings.miniNumber
            verticalAlignment: Text.AlignVCenter
            text: "64"
            font.family: Theme.font.display
            font.weight: root.stacked ? Theme.font.displayBoldWeight : Theme.font.displayWeight
            font.pixelSize: Theme.settings.miniNumber
            color: root.tone("valueTop")
          }

          Item {
            x: root.stacked ? 0 : number.width + Theme.settings.miniGap
            y: root.stacked ? number.height + Theme.settings.miniGap / 2 : (number.height - height) / 2
            width: parent.width - x
            height: Theme.settings.miniMeter
            Rectangle {
              id: bar
              width: parent.width
              height: root.smooth ? Theme.settings.miniMeterThin : parent.height
              y: Math.floor((parent.height - height) / 2)
              radius: root.smooth && root.meter.radius > 0 ? height / 2 : 0
              color: root.tone("border")
              Rectangle {
                width: parent.width * 0.64
                height: parent.height
                radius: parent.radius
                color: root.tone("fg")
              }
            }
            Rectangle {
              visible: root.meter.style === "slider"
              x: Math.round(parent.width * 0.64 - width / 2)
              width: parent.height
              height: width
              radius: root.meter.knobRadius > 0 ? width / 2 : 0
              color: root.tone("fg")
            }
          }
        }

        Rectangle {
          width: parent.width * 0.7
          height: Theme.settings.miniLine
          color: root.tone("offMuted")
        }
      }
    }
  }

  Rectangle {
    anchors.fill: parent
    color: "transparent"
    border.width: Theme.size.dividerWidth
    border.color: Theme.color.line
  }
}
