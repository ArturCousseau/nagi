pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components
import qs.services

// Notifications panel (the bell): the history. 35b: the panels' one grammar,
// notification.panelWidth wide.
//   header: "Notifications" 報; on the right "Do not disturb" (applet.metaSize, fgSubtle) and
//           the switch (Notifications.setDnd). DnD is not a bar toggle: the bell shows it.
//   list:   sections by day, newest first: "today", "yesterday", then the topbar's date
//           ("Sat 28 Nov"), a divider between them. Each item: app icon in a square
//           (AppIcon: the bell when there is none) · app name (applet.metaSize) ··· time
//           (settings.json clock.format, font.display); title (applet.itemSize, medium; stamp red when critical);
//           body (applet.secondarySize), at most notification.listBodyLines lines, elided.
//           Hover = surfaceAlt, × instead of the time. Click = the default action (if any),
//           remove, and the app's window: the panel closes (Notifications.activate); × = remove. Past notification.listMaxHeight the list scrolls.
//   empty:  "no notifications" in place of the list
//   footer: "Clear all" left (no dialog), "Notification settings" right (runs
//           `nagi settings open notifications`)
// Opening it marks everything read (the bell's dot goes away) and takes the toasts off the
// screen; while it is open new notifications land at the top of the list, read (critical
// ones unread: the dot stays after the panel closes, until it is opened again).
AppletPanel {
  id: root

  readonly property var locale: Qt.locale("en_US")

  bodyWidth: theme.notification.panelWidth
  title: "Notifications"
  kanji: "報"
  switchChecked: Notifications.dnd
  onSwitchToggled: Notifications.setDnd(!Notifications.dnd)
  settingsLabel: "Notification settings"
  settingsPage: "notifications"

  Component.onCompleted: Notifications.setPanelOpen(true)
  Component.onDestruction: Notifications.setPanelOpen(false)

  // "today" / "yesterday" follow the clock while the panel is open
  property real now: Date.now()
  Timer {
    interval: 60000
    repeat: true
    running: true
    onTriggered: root.now = Date.now()
  }

  function dayLabel(time) {
    const start = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
    const days = Math.round((start(root.now) - start(time)) / 86400000)
    if (days <= 0) return "today"
    if (days === 1) return "yesterday"
    return new Date(time).toLocaleString(root.locale, "ddd d MMM")
  }

  // [{ label, items }], newest first
  readonly property var groups: {
    const out = []
    const list = Notifications.entries.slice().reverse()
    for (const e of list) {
      const label = root.dayLabel(e.time)
      if (out.length === 0 || out[out.length - 1].label !== label) out.push({ label: label, items: [] })
      out[out.length - 1].items.push(e)
    }
    return out
  }

  // ------------------------------------------------------------ footer: Clear all
  footerContent: FooterLink {
    text: "Clear all"
    onClicked: Notifications.clear()
  }

  // ------------------------------------------------------------ header: Do not disturb
  headerContent: Label {
    text: "Do not disturb"
    font.pixelSize: root.theme.applet.metaSize
    color: root.theme.color.fgSubtle
  }

  // ------------------------------------------------------------ empty
  Label {
    visible: root.groups.length === 0
    text: "no notifications"
    font.pixelSize: root.theme.applet.secondarySize
    color: root.theme.color.off
  }

  // ------------------------------------------------------------ list
  // space.sm wider on each side than the content, so the hover background reaches past the
  // icon and the time (like the other panels' rows) without being clipped
  // layout.divider line (Akane): the list reaches the panel's edges (applet.paddingX) so the
  // divider between two days runs edge to edge; the rows keep their space.sm
  readonly property real inset: root.theme.layout.divider === "line" ? root.theme.applet.paddingX : root.theme.space.sm

  Flickable {
    id: flick
    visible: root.groups.length > 0
    x: -root.inset
    width: root.contentWidth + 2 * root.inset
    height: Math.min(contentHeight, root.theme.notification.listMaxHeight)
    contentWidth: width
    contentHeight: list.implicitHeight
    clip: true
    interactive: contentHeight > height
    boundsBehavior: Flickable.StopAtBounds

    Column {
      id: list
      x: root.inset - root.theme.space.sm
      width: root.contentWidth + 2 * root.theme.space.sm

      Repeater {
        model: root.groups

        Column {
          id: group
          required property var modelData
          required property int index
          width: list.width

          // a divider between two days (applet.sectionGap above and below)
          Item {
            visible: group.index > 0
            width: parent.width
            height: visible ? 2 * root.theme.applet.sectionGap + root.theme.size.dividerWidth : 0

            Divider {
              horizontal: true
              x: root.theme.space.sm
              width: parent.width - 2 * root.theme.space.sm
              bleed: root.inset
              y: root.theme.applet.sectionGap
            }
          }

          Label {
            x: root.theme.space.sm
            bottomPadding: root.theme.applet.itemGap - root.theme.space.sm
            text: group.modelData.label
            font.pixelSize: root.theme.applet.labelSize
            color: root.theme.color.off
          }

          Repeater {
            model: group.modelData.items

            Item {
              id: item
              required property var modelData
              readonly property var entry: modelData
              readonly property bool critical: entry.urgency === "critical"
              readonly property real pad: root.theme.space.sm

              width: list.width
              height: content.implicitHeight + 2 * pad

              HoverHandler { id: hover }

              Rectangle {
                anchors.fill: parent
                visible: hover.hovered
                radius: root.theme.radius.chip
                color: root.theme.color.surfaceAlt
              }

              // the item
              MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: Notifications.activate(item.entry.id)
              }

              AppIcon {
                id: icon
                x: item.pad
                y: item.pad
                source: item.entry.image || item.entry.appIcon
                size: root.theme.notification.listIconSize
                glyph: root.theme.notification.listIconGlyph
              }

              Column {
                id: content
                x: icon.x + icon.width + root.theme.applet.iconGap
                y: item.pad
                width: item.width - x - item.pad
                spacing: root.theme.space.xs

                // app name ··· time (× on hover)
                Item {
                  width: parent.width
                  height: appName.implicitHeight

                  Label {
                    id: appName
                    anchors.left: parent.left
                    anchors.right: time.left
                    anchors.rightMargin: root.theme.notification.iconGap
                    elide: Text.ElideRight
                    text: item.entry.appName
                    font.pixelSize: root.theme.applet.metaSize
                    color: root.theme.color.fgSubtle
                  }

                  Label {
                    id: time
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    visible: !hover.hovered
                    text: new Date(item.entry.time).toLocaleString(root.locale, Settings.clock.timeFormat)
                    font.family: root.theme.font.display
                    font.weight: root.theme.font.displayWeight
                    font.pixelSize: root.theme.applet.metaSize
                    color: root.theme.color.fgSubtle
                  }

                  Icon {
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    visible: hover.hovered
                    name: "close"
                    size: root.theme.applet.closeSize
                    color: closeArea.containsMouse ? root.theme.color.fg : root.theme.color.fgMuted

                    MouseArea {
                      id: closeArea
                      anchors.fill: parent
                      anchors.margins: -root.theme.space.xs
                      hoverEnabled: true
                      cursorShape: Qt.PointingHandCursor
                      onClicked: Notifications.dismiss(item.entry.id)
                    }
                  }
                }

                Label {
                  width: parent.width
                  visible: text !== ""
                  elide: Text.ElideRight
                  text: item.entry.summary
                  textFormat: Text.PlainText
                  font.pixelSize: root.theme.applet.itemSize
                  font.weight: root.theme.font.textMediumWeight
                  color: item.critical ? root.theme.color.danger : root.theme.color.fg
                }

                Label {
                  width: parent.width
                  visible: text !== ""
                  text: Notifications.richBody(item.entry.body)
                  textFormat: Text.StyledText
                  wrapMode: Text.Wrap
                  maximumLineCount: root.theme.notification.listBodyLines
                  elide: Text.ElideRight
                  font.pixelSize: root.theme.applet.secondarySize
                  color: root.theme.color.fgMuted
                  linkColor: root.theme.color.fg
                  onLinkActivated: link => Qt.openUrlExternally(link)

                  HoverHandler {
                    enabled: parent.hoveredLink !== ""
                    cursorShape: Qt.PointingHandCursor
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}
