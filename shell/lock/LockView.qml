import QtQuick
import Quickshell
import qs
import qs.components
import "../wallpaper/js/source.js" as Source

// One screen of the lock screen (the canvas "Tela de bloqueio"):
//   background  the wallpaper in blur once Nagi has one; for now color.bg
//   left        big time (font.display, lock.timeSize), the date
//               ("Sat 5 Dec", as the bar), the user row (icon + login name), the
//               password field and the line under it (PasswordField)
//   bottom      凪 at the left; at the right the bar's battery and network applets
//               (their own Widget.qml) and the keyboard layout, lowercase; both
//               centred lock.cornerMargin above the bottom edge
// The clock group sits lock.marginX from the left, its centre lock.offsetY from the
// screen's centre.
// layout.lock "akane" (44d, the canvas's Lock): the picture behind (Settings.lockWallpaper:
// a user theme's own picture, the wallpaper the user chose, or the theme's lock variant), the time in
// ValueText with its own gradient, the user's name above the field (no icon), the field
// with its hint inside; at the bottom left the status (battery, Wi-Fi, "N new"), the 凪 top
// right.
Item {
  id: root

  property bool demo: false
  property var screen: null

  readonly property var locale: Qt.locale("en_US")
  // test only: NAGI_FIXED_TIME freezes the time in the nested session (visual shots)
  readonly property string _fixed: Quickshell.env("NAGI_NESTED") === "1" ? Quickshell.env("NAGI_FIXED_TIME") : ""
  readonly property date shownDate: _fixed !== "" ? new Date(_fixed) : clock.date

  function takeFocus() {
    field.takeFocus()
  }

  readonly property bool akane: Theme.layout.lock === "akane"

  Rectangle {
    anchors.fill: parent
    color: Theme.color.bg
  }

  // pixels of the screen this is on: the wallpaper is decoded at that size
  readonly property real dpr: Screen.devicePixelRatio > 0 ? Screen.devicePixelRatio : 1
  readonly property size pixels: Qt.size(Math.round((screen ? screen.width : width) * dpr),
                                         Math.round((screen ? screen.height : height) * dpr))

  Image {
    anchors.fill: parent
    visible: root.akane && status === Image.Ready
    source: root.akane ? Source.url(Source.sized(Settings.lockWallpaper, root.pixels.width, root.pixels.height),
                                    Quickshell.env("HOME")) : ""
    fillMode: Image.PreserveAspectCrop
    sourceSize: root.pixels
    asynchronous: true
    onStatusChanged: if (status === Image.Error) console.warn("lock: can't read " + Settings.lockWallpaper)

    // a light theme's text over whatever the picture is (lock.veil; 0: nothing)
    Rectangle {
      anchors.fill: parent
      visible: Theme.lock.veil > 0
      color: Theme.color.bg
      opacity: Theme.lock.veil
    }
  }

  SystemClock {
    id: clock
    precision: SystemClock.Minutes
  }

  // ------------------------------------------------------------ clock group
  Item {
    id: group
    x: Theme.lock.marginX
    y: Math.round((root.height - height) / 2 + Theme.lock.offsetY)
    readonly property Item big: root.akane ? bigTime : time
    width: Math.max(big.width, field.width)
    height: field.y + field.height - big.y

    ValueText {
      id: bigTime
      visible: root.akane
      pixelSize: Theme.lock.timeSize
      topColor: Theme.color.valueBigTop
      bottomColor: Theme.color.valueBigBottom
      fadeStart: Theme.lock.timeStop
      letterSpacing: Theme.lock.timeSpacing
      text: root.shownDate.toLocaleString(root.locale, Settings.clock.timeFormat)
    }

    Label {
      id: time
      visible: !root.akane
      font.family: Theme.font.display
      font.weight: Theme.font.displayWeight
      font.pixelSize: Theme.lock.timeSize
      color: Theme.color.fg
      text: root.shownDate.toLocaleString(root.locale, Settings.clock.timeFormat)
    }

    Label {
      id: date
      anchors.top: group.big.baseline
      anchors.topMargin: Theme.lock.dateGap
      font.pixelSize: Theme.lock.dateSize
      color: root.akane ? Theme.color.fgStrong : Theme.color.fgMuted
      text: root.shownDate.toLocaleString(root.locale, "ddd d MMM")
    }

    Row {
      id: userRow
      anchors.top: date.bottom
      anchors.topMargin: Theme.lock.userGap
      spacing: Theme.space.xs

      Icon {
        visible: !root.akane
        anchors.verticalCenter: parent.verticalCenter
        name: "user"
        color: Theme.color.fgSubtle
      }

      Label {
        anchors.verticalCenter: parent.verticalCenter
        font.pixelSize: Theme.lock.userSize
        color: Theme.color.fgSubtle
        text: Lock.user
      }
    }

    PasswordField {
      id: field
      anchors.top: userRow.bottom
      anchors.topMargin: Theme.lock.fieldGap
      demo: root.demo
    }
  }

  // ------------------------------------------------------------ corners
  // the corners' items are centred on this line, lock.cornerMargin above the bottom edge
  // (and lock.cornerMargin from the side edges)
  Item {
    id: cornerLine
    y: root.height - Theme.lock.cornerMargin
    width: root.width
  }

  Label {
    anchors.left: root.akane ? undefined : parent.left
    anchors.right: root.akane ? parent.right : undefined
    anchors.verticalCenter: root.akane ? undefined : cornerLine.top
    anchors.top: root.akane ? parent.top : undefined
    anchors.leftMargin: Theme.lock.cornerMargin
    anchors.rightMargin: Theme.lock.markRight
    anchors.topMargin: Theme.lock.markTop
    font.family: Theme.font.display
    font.weight: root.akane ? Theme.font.displayBoldWeight : Theme.font.displayWeight
    font.pixelSize: Theme.lock.markSize
    color: root.akane ? Theme.color.fg : Theme.color.fgSubtle
    text: "凪"
  }

  LockStatus {
    visible: root.akane
    x: Theme.lock.marginX
    y: root.height - Theme.lock.statusBottom - height
    screen: root.screen
  }

  Row {
    visible: !root.akane
    anchors.right: parent.right
    anchors.verticalCenter: cornerLine.top
    anchors.rightMargin: Theme.lock.cornerMargin
    spacing: Theme.space.lg

    // the canvas: "82%", the Wi-Fi icon and the layout in fgMuted, the battery icon in fg,
    // ~15 px between all of them (space.lg here and inside the battery widget)
    // (the bar keeps its own look: these are this entry's settings)
    Repeater {
      model: [
        { id: "battery", settings: { muted: true, spacing: "lg" } },
        { id: "network", settings: { muted: true } }
      ]

      // the bar's own applet widget (applets/README.md contract), from the repo
      Loader {
        id: applet
        required property var modelData
        anchors.verticalCenter: parent.verticalCenter
        visible: status === Loader.Ready && !(item && item.hidden === true)
        Component.onCompleted: setSource("file://" + Quickshell.shellDir + "/../applets/" + modelData.id + "/Widget.qml", {
          backendData: null, settings: modelData.settings, theme: Theme, screen: root.screen, panelOpen: false
        })
        onStatusChanged: if (status === Loader.Error) console.warn("lock: " + modelData.id + " widget failed to load")
      }
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: text !== ""
      color: Theme.color.fgMuted
      text: keyboard.code.toLowerCase()
    }
  }

  KeyboardLayout {
    id: keyboard
  }
}
