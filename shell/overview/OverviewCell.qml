import QtQuick
import QtQuick.Effects
import Quickshell
import qs
import qs.components
import qs.components.thumbnails
import qs.services
import qs.windows

// One window in the overview: its picture where it is on the monitor's miniature (Overview.placed),
// with the app's icon and name on a backing at its foot (and the title, when there is room; the
// selected one's name is whole), or in the row under it when it can't be seen there, with why
// ("minimized", "hidden", "group"). Until its picture comes: a plain block, the name already on
// it. The selected one: the stamp red border (glowing in Akane).
// It goes to a new place over motion.overviewMove, its picture stretched with it; a new picture is
// taken once its real size has settled.
Item {
  id: root

  property string address: ""
  property bool live: false
  // follow at once: something is being dragged
  property bool still: false
  // a window would be dropped on it
  property bool dropTarget: false

  readonly property var place: Overview.placed[root.address] || null
  readonly property bool aside: place !== null && place.aside !== ""
  readonly property bool selected: Overview.selected === root.address
  // the window's picture alone (for a drag ghost)
  readonly property Item picture: pic

  readonly property var win: Windows.windows.find(w => w.address === root.address) || null
  readonly property bool minimized: win !== null && win.minimized
  readonly property var entry: win && win.appId ? DesktopEntries.heuristicLookup(win.appId) : null
  readonly property string appName: entry && entry.name ? entry.name : win && win.appId ? win.appId : "Window"
  readonly property string iconName: entry && entry.icon ? entry.icon : win ? win.appId : ""

  visible: place !== null
  // a floating window part of the way off the monitor goes under the row at the foot
  z: !place ? 0 : aside ? 300 : (place.floating ? 100 : 0) + place.z
  x: place ? place.x : 0
  y: place ? place.y : 0
  width: place ? place.width : 0
  height: place ? place.height : 0

  // no way to go before the first place is drawn
  property bool _placed: false
  readonly property bool _moves: root._placed && !root.still && Theme.motion.enabled
  onPlaceChanged: if (root.place && !root._placed) Qt.callLater(() => { if (root) root._placed = true })
  Component.onCompleted: if (root.place) Qt.callLater(() => { if (root) root._placed = true })

  Behavior on x { enabled: root._moves; NumberAnimation { duration: Theme.motion.overviewMove; easing.type: Easing.OutCubic } }
  Behavior on y { enabled: root._moves; NumberAnimation { duration: Theme.motion.overviewMove; easing.type: Easing.OutCubic } }
  Behavior on width { enabled: root._moves; NumberAnimation { duration: Theme.motion.overviewMove; easing.type: Easing.OutCubic } }
  Behavior on height { enabled: root._moves; NumberAnimation { duration: Theme.motion.overviewMove; easing.type: Easing.OutCubic } }

  // the window's own size, for the new picture
  readonly property string size: {
    const r = Overview.rows[root.address]
    return r ? Math.round(r.width) + "x" + Math.round(r.height) : ""
  }
  onSizeChanged: if (root._placed) settled.restart()
  Timer {
    id: settled
    interval: 2 * Theme.motion.overviewMove
    onTriggered: if (!capture.live && !root.minimized) capture.refresh()
  }

  Rectangle {
    anchors.fill: parent
    visible: !capture.ready
    color: Theme.color.surface
  }

  Item {
    id: pic
    anchors.fill: parent
    opacity: root.minimized ? Theme.alttab.minimizedOpacity : 1

    Image {
      anchors.fill: parent
      visible: root.minimized && !capture.ready
      source: root.minimized ? Frames.url(root.address) : ""
      fillMode: Image.PreserveAspectFit
      cache: false
    }

    WindowThumbnail {
      id: capture
      anchors.fill: parent
      readonly property var source: root.win ? Windows.toplevel(root.address) : null
      toplevel: source ? source.wayland : null
      monitor: source ? source.monitor : ""
      fill: !root.aside
      live: root.live && !root.minimized
      paused: Windows.closing[root.address] === true
    }
  }

  Rectangle {
    anchors.fill: parent
    visible: !root.selected && !root.dropTarget && Theme.alttab.frame > 0
    color: "transparent"
    border.width: Theme.alttab.frame
    border.color: Theme.color.line
  }

  Rectangle {
    anchors.fill: parent
    visible: root.selected && !root.dropTarget
    color: "transparent"
    border.width: Theme.alttab.border
    border.color: Theme.color.active

    layer.enabled: visible && Theme.alttab.glow > 0
    layer.effect: MultiEffect {
      autoPaddingEnabled: true
      shadowEnabled: true
      shadowColor: Theme.color.active
      shadowOpacity: Theme.alttab.glowOpacity
      shadowBlur: Math.min(1, Theme.alttab.glow / 16)
    }
  }

  DashedFrame {
    anchors.fill: parent
    visible: root.dropTarget
    color: Theme.color.fgStrong
    lineWidth: Theme.alttab.border
    dash: Theme.overview.dash
  }

  // ------------------------------------------------------------ the name

  Rectangle {
    id: tag

    readonly property real pad: Theme.alttab.kanjiPadding
    // over the picture: inside it, but never so narrow that the name is gone
    readonly property real room: Math.max(root.width - 2 * Theme.overview.labelInset, root.selected ? 0 : Theme.overview.asideWidth / 2)
    readonly property real named: icon.width + Theme.alttab.labelSpacing / 2 + name.implicitWidth + 2 * pad
    readonly property real titled: named + Theme.alttab.labelSpacing / 2 + title.implicitWidth

    visible: !root.aside
    x: width + Theme.overview.labelInset <= root.width ? Theme.overview.labelInset : (root.width - width) / 2
    y: root.height - height - Theme.overview.labelInset
    width: Math.ceil(root.selected ? Math.max(named, Math.min(titled, room)) : Math.min(titled, room))
    height: Theme.alttab.labelHeight + 2 * pad
    color: Theme.color.bgAlt

    Row {
      x: tag.pad
      y: tag.pad
      height: Theme.alttab.labelHeight
      spacing: Theme.alttab.labelSpacing / 2

      AppIcon {
        id: icon
        anchors.verticalCenter: parent.verticalCenter
        size: Theme.alttab.iconSize
        backing: false
        fallbackIcon: ""
        source: root.iconName === "" ? ""
          : root.iconName.charAt(0) === "/" ? "file://" + root.iconName
          : Quickshell.iconPath(root.iconName, "application-x-executable")
      }

      Label {
        id: name
        anchors.verticalCenter: parent.verticalCenter
        width: Math.min(implicitWidth, tag.width - 2 * tag.pad - icon.width - parent.spacing)
        elide: Text.ElideRight
        text: root.appName
        textFormat: Text.PlainText
        font.pixelSize: Theme.alttab.labelSize
        color: root.selected ? Theme.color.fgStrong : Theme.color.fg
      }

      Label {
        id: title
        anchors.verticalCenter: parent.verticalCenter
        width: Math.max(0, tag.width - tag.named - parent.spacing)
        visible: width >= Math.min(implicitWidth, 2 * Theme.alttab.labelSize)
        elide: Text.ElideRight
        text: root.win ? root.win.title : ""
        textFormat: Text.PlainText
        font.pixelSize: Theme.alttab.labelSize
        color: Theme.color.off
      }
    }
  }

  // in the row under the miniature: icon and name, then why it is there
  Column {
    visible: root.aside
    anchors.top: parent.bottom
    anchors.topMargin: Theme.space.xs
    anchors.horizontalCenter: parent.horizontalCenter

    Row {
      anchors.horizontalCenter: parent.horizontalCenter
      height: Theme.alttab.labelHeight
      spacing: Theme.alttab.labelSpacing / 2

      AppIcon {
        id: asideIcon
        anchors.verticalCenter: parent.verticalCenter
        size: Theme.alttab.iconSize
        backing: false
        fallbackIcon: ""
        source: icon.source
      }

      Label {
        anchors.verticalCenter: parent.verticalCenter
        width: Math.min(implicitWidth, root.width - asideIcon.width - parent.spacing)
        elide: Text.ElideRight
        text: root.appName
        textFormat: Text.PlainText
        font.pixelSize: Theme.alttab.labelSize
        color: root.selected ? Theme.color.fgStrong : Theme.color.fg
      }
    }

    Label {
      anchors.horizontalCenter: parent.horizontalCenter
      text: root.place ? root.place.aside : ""
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.off
    }
  }
}
