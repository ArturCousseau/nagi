import QtQuick
import QtQuick.Effects
import Quickshell
import qs
import qs.components
import qs.services

// One notification card (the canvas's "normal" and "crítica"): notification.width wide,
// color.bgAlt, no border, notification.padding inside.
//   header  app icon (or the notification's image) in a square · app name ··· time  ×
//   title   titleSize, medium; stamp red when critical
//   body    fgMuted, b/i/a markup, at most notification.bodyLines lines, elided
//   actions underlined text (Button link), the app's actions minus "default";
//           critical: the first one in stamp red, "stays until dismissed" with a stamp mark
//   time bar (not critical): notification.progressHeight at the bottom edge, border track,
//           fg fill that shrinks; hover pauses it.
// Preview (hint x-nagi-preview, the canvas's "depois de capturar"): the picture first, fitted
//   in a notification.previewHeight well (color.bg); no icon in the header; the actions
//   are outline buttons (Edit, Open folder) instead of links.
// Click on the card: the default action (if any), dismiss, and the app's window (Notifications.activate). ×: dismiss.
// layout.feedback "akane" (44d, the canvas's Feedback): the app's name and the time (in the
// display font) side by side, the title in fgStrong, the actions underlined and not red, a
// time bar with no track; a critical card has a red ring and a red glow round it (the stack's
// window leaves notification.halo room for it).
Item {
  id: root

  readonly property bool akane: Theme.layout.feedback === "akane"

  required property int nid
  // ms since epoch, ticks while toasts show (for "now" / "N min")
  property real now: Date.now()

  readonly property var entry: Notifications.get(nid)
  readonly property bool critical: entry !== null && entry.urgency === "critical"
  readonly property int duration: entry && entry.timeout > 0 ? entry.timeout : Theme.notification.timeout
  readonly property var buttons: entry ? entry.actions.filter(a => a.id !== "default") : []
  readonly property string iconSource: entry ? (entry.image || entry.appIcon) : ""
  readonly property string preview: entry && entry.preview ? entry.preview : ""

  // 1 → 0 over `duration`; reaching 0 hides the toast. A card pushed back to the queue by a
  // critical one comes back with what it had left (startFrom).
  property real remaining: 1
  property real startFrom: 1

  width: Theme.notification.width
  // Akane with a picture (44e, the canvas's "After a capture"): the picture edge to edge on top,
  // a line under it, then the card's padding; the time at the header's right
  readonly property bool bleed: akane && preview !== ""
  readonly property real bleedHeight: bleed ? Theme.notification.previewHeight + Theme.size.dividerWidth : 0
  implicitHeight: bleedHeight + content.implicitHeight + 2 * Theme.notification.padding

  function _time(t) {
    const s = Math.max(0, (root.now - t) / 1000)
    if (s < 60) return "now"
    if (s < 3600) return Math.floor(s / 60) + " min"
    return new Date(t).toLocaleString(Qt.locale("en_US"), Settings.clock.timeFormat)
  }

  NumberAnimation {
    id: countdown
    target: root
    property: "remaining"
    from: root.startFrom
    to: 0
    duration: root.duration * root.startFrom
    paused: running && hover.hovered
    onFinished: if (root.remaining <= 0) Notifications.timedOut(root.nid)
  }

  Component.onCompleted: {
    root.startFrom = Notifications.takeSaved(root.nid)
    root.remaining = root.startFrom
    if (!root.critical && root.entry !== null) countdown.start()
  }

  Connections {
    target: Notifications
    function onRefreshed(id) {
      if (id !== root.nid) return
      root.startFrom = 1
      root.remaining = 1
      if (!root.critical) countdown.restart()
      else countdown.stop()
    }
    // a critical one takes this card's place: keep the time left for when it comes back
    function onBumping(id) {
      if (id !== root.nid) return
      countdown.stop()
      Notifications.saveRemaining(root.nid, root.remaining)
    }
  }

  Rectangle {
    anchors.fill: parent
    color: Theme.color.bgAlt
    radius: Theme.radius.panel

    SurfaceBorder {
      border.color: root.akane && root.critical ? Qt.alpha(Theme.color.danger, Theme.notification.ringOpacity) : Theme.color.line
    }

    layer.enabled: root.akane && root.critical && Theme.notification.glow > 0
    layer.effect: MultiEffect {
      autoPaddingEnabled: true
      blurMax: Math.max(1, Theme.notification.glow)
      shadowEnabled: true
      shadowColor: Theme.color.danger
      shadowOpacity: Theme.notification.glowOpacity
      shadowBlur: 1
    }
  }

  HoverHandler { id: hover }

  // the card itself
  MouseArea {
    anchors.fill: parent
    cursorShape: Qt.PointingHandCursor
    onClicked: Notifications.activate(root.nid)
  }

  Rectangle {
    visible: root.bleed
    x: Theme.border.surface
    y: Theme.border.surface
    width: root.width - 2 * Theme.border.surface
    height: Theme.notification.previewHeight - Theme.border.surface
    color: Theme.color.bg
    clip: true

    Image {
      anchors.fill: parent
      source: root.bleed ? "file://" + root.preview : ""
      fillMode: Image.PreserveAspectCrop
      asynchronous: true
      cache: false
      smooth: true
      mipmap: true
      sourceSize.width: width * 2
      sourceSize.height: height * 2
    }

    Rectangle {
      anchors.bottom: parent.bottom
      anchors.bottomMargin: -height
      width: parent.width
      height: Theme.size.dividerWidth
      color: Theme.color.line
    }
  }

  Column {
    id: content
    x: Theme.notification.padding
    y: root.bleedHeight + Theme.notification.padding
    width: root.width - 2 * Theme.notification.padding
    spacing: Theme.notification.rowGap

    // ------------------------------------------------------ preview
    Rectangle {
      visible: root.preview !== "" && !root.bleed
      width: parent.width
      height: Theme.notification.previewHeight
      color: Theme.color.bg

      Image {
        anchors.fill: parent
        source: root.preview !== "" ? "file://" + root.preview : ""
        fillMode: Image.PreserveAspectFit
        asynchronous: true
        // 38b: a path seen before (a file made again under the same name) never shows the old picture
        cache: false
        smooth: true
        mipmap: true
        sourceSize.width: width * 2
        sourceSize.height: height * 2
      }
    }

    // ------------------------------------------------------ header
    Item {
      width: parent.width
      height: Theme.notification.iconSize

      // the app's icon or the notification's image, in a square; the bell when it has none
      AppIcon {
        id: icon
        visible: root.preview === ""
        width: visible ? implicitWidth : 0
        source: root.iconSource
        size: Theme.notification.iconSize
        glyph: Theme.notification.iconGlyph
        radius: Theme.notification.iconRadius
      }

      Label {
        id: appName
        anchors.left: icon.right
        anchors.leftMargin: icon.visible ? Theme.notification.iconGap : 0
        anchors.right: root.akane ? undefined : time.left
        anchors.rightMargin: Theme.notification.iconGap
        anchors.verticalCenter: parent.verticalCenter
        width: root.akane ? Math.min(implicitWidth, parent.width - x - time.implicitWidth - 3 * Theme.notification.iconGap - close.width) : implicitWidth
        elide: Text.ElideRight
        text: root.entry ? root.entry.appName : ""
        font.pixelSize: Theme.notification.metaSize
        color: Theme.color.fgSubtle
      }

      Label {
        id: time
        anchors.left: root.akane && !root.bleed ? appName.right : undefined
        anchors.leftMargin: Theme.notification.iconGap
        anchors.right: root.akane && !root.bleed ? undefined : close.left
        anchors.rightMargin: Theme.notification.iconGap
        anchors.verticalCenter: parent.verticalCenter
        text: root.entry ? root._time(root.entry.time) : ""
        font.family: root.akane ? Theme.font.display : Theme.font.text
        font.weight: root.akane ? Theme.font.displayWeight : Theme.font.textWeight
        font.pixelSize: Theme.notification.metaSize
        color: Theme.color.fgSubtle
      }

      Icon {
        id: close
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        name: "close"
        size: Theme.notification.closeSize
        color: closeArea.containsMouse ? Theme.color.fg : Theme.color.fgMuted

        MouseArea {
          id: closeArea
          anchors.fill: parent
          anchors.margins: -Theme.space.xs
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: Notifications.dismiss(root.nid)
        }
      }
    }

    // ------------------------------------------------------ title, body
    Label {
      width: parent.width
      visible: text !== ""
      elide: Text.ElideRight
      text: root.entry ? root.entry.summary : ""
      textFormat: Text.PlainText
      font.pixelSize: Theme.notification.titleSize
      font.weight: Theme.font.textMediumWeight
      color: root.critical ? Theme.color.dangerText : Theme.color.fgStrong
    }

    Label {
      width: parent.width
      visible: text !== ""
      text: root.entry ? Notifications.richBody(root.entry.body) : ""
      textFormat: Text.StyledText
      wrapMode: Text.Wrap
      maximumLineCount: Theme.notification.bodyLines
      elide: Text.ElideRight
      font.pixelSize: Theme.notification.bodySize
      lineHeight: root.akane ? 1.3 : 1.0
      color: Theme.color.fgMuted
      linkColor: Theme.color.fg
      onLinkActivated: link => Qt.openUrlExternally(link)

      HoverHandler {
        enabled: parent.hoveredLink !== ""
        cursorShape: Qt.PointingHandCursor
      }
    }

    // ------------------------------------------------------ actions
    Item {
      width: parent.width
      height: root.akane && root.preview === "" ? Theme.notification.actionSize + 8 : Theme.button.height
      visible: root.buttons.length > 0 || root.critical

      Row {
        spacing: root.preview === "" ? Theme.notification.actionGap : Theme.space.sm

        Repeater {
          model: root.buttons

          Button {
            required property var modelData
            required property int index
            link: root.preview === ""
            text: modelData.text
            textSize: root.akane ? Theme.notification.actionSize : Theme.size.textSmall
            fixedHeight: root.akane && root.preview === "" ? Theme.notification.actionSize + 8 : -1
            variant: root.critical && index === 0 && !root.akane ? "destructive" : "normal"
            onClicked: Notifications.invoke(root.nid, modelData.id)
          }
        }
      }

      // critical: no time bar, this instead
      Row {
        visible: root.critical
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        spacing: Theme.space.sm

        Rectangle {
          anchors.verticalCenter: parent.verticalCenter
          width: Theme.notification.markSize
          height: width
          radius: Theme.radius.chip
          color: Theme.color.danger
        }

        Label {
          anchors.verticalCenter: parent.verticalCenter
          text: "stays until dismissed"
          font.pixelSize: Theme.size.textSmall
          color: Theme.color.dangerText
        }
      }
    }
  }

  // ------------------------------------------------------ time bar
  Rectangle {
    visible: !root.critical
    anchors.left: parent.left
    anchors.right: parent.right
    anchors.bottom: parent.bottom
    height: Theme.notification.progressHeight
    color: root.akane ? "transparent" : Theme.color.border

    Rectangle {
      width: parent.width * root.remaining
      height: parent.height
      color: Theme.color.fg
    }
  }
}
