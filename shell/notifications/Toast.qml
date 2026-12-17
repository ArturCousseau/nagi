import QtQuick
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
// Click on the card: the default action (if any) and dismiss. ×: dismiss.
Item {
  id: root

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
  implicitHeight: content.implicitHeight + 2 * Theme.notification.padding

  function _time(t) {
    const s = Math.max(0, (root.now - t) / 1000)
    if (s < 60) return "now"
    if (s < 3600) return Math.floor(s / 60) + " min"
    return Qt.formatTime(new Date(t), "HH:mm")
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

    SurfaceBorder {}
  }

  HoverHandler { id: hover }

  // the card itself: default action + dismiss
  MouseArea {
    anchors.fill: parent
    cursorShape: Qt.PointingHandCursor
    onClicked: Notifications.activate(root.nid)
  }

  Column {
    id: content
    x: Theme.notification.padding
    y: Theme.notification.padding
    width: root.width - 2 * Theme.notification.padding
    spacing: Theme.notification.rowGap

    // ------------------------------------------------------ preview
    Rectangle {
      visible: root.preview !== ""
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
      }

      Label {
        anchors.left: icon.right
        anchors.leftMargin: icon.visible ? Theme.notification.iconGap : 0
        anchors.right: time.left
        anchors.rightMargin: Theme.notification.iconGap
        anchors.verticalCenter: parent.verticalCenter
        elide: Text.ElideRight
        text: root.entry ? root.entry.appName : ""
        font.pixelSize: Theme.size.textSmall
        color: Theme.color.fgSubtle
      }

      Label {
        id: time
        anchors.right: close.left
        anchors.rightMargin: Theme.notification.iconGap
        anchors.verticalCenter: parent.verticalCenter
        text: root.entry ? root._time(root.entry.time) : ""
        font.pixelSize: Theme.size.textSmall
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
      color: root.critical ? Theme.color.active : Theme.color.fg
    }

    Label {
      width: parent.width
      visible: text !== ""
      text: root.entry ? Notifications.richBody(root.entry.body) : ""
      textFormat: Text.StyledText
      wrapMode: Text.Wrap
      maximumLineCount: Theme.notification.bodyLines
      elide: Text.ElideRight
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
      height: Theme.button.height
      visible: root.buttons.length > 0 || root.critical

      Row {
        spacing: root.preview === "" ? Theme.space.lg : Theme.space.sm

        Repeater {
          model: root.buttons

          Button {
            required property var modelData
            required property int index
            link: root.preview === ""
            text: modelData.text
            variant: root.critical && index === 0 ? "destructive" : "normal"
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
          color: Theme.color.active
        }

        Label {
          anchors.verticalCenter: parent.verticalCenter
          text: "stays until dismissed"
          font.pixelSize: Theme.size.textSmall
          color: Theme.color.active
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
    color: Theme.color.border

    Rectangle {
      width: parent.width * root.remaining
      height: parent.height
      color: Theme.color.fg
    }
  }
}
