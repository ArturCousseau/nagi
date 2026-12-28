import QtQuick
import QtQuick.Effects
import Quickshell
import qs
import qs.components
import qs.components.thumbnails
import qs.services

// One window in alt-tab and the overview: its thumbnail (live while ThumbnailGate allows, else one frame)
// with the kanji of its workspace in the corner (`marked`), a stamp red border when selected; under it
// the app's icon, name and the window's title. A minimized window: its thumbnail dimmed (the
// frame kept when it was minimized, under one asked from where it is parked) and "minimized".
// Captures only while `capturing`; live only while `live` (the caller's share of
// thumbnails.maxLive: ThumbnailGate.liveAround), else one frame.
// layout.switcher akane (44e): the selected one's red border glows (alttab.glow), the others have
// a thin color.line frame (alttab.frame), the kanji sits at the top left, and the stamp square
// (StampMark) follows the selected one's name. Sizes are alttab.* tokens; the dock's thumbnails
// (MinimizedTile) share WindowThumbnail, not this.
Item {
  id: root

  property string address: ""
  property bool selected: false
  property real thumbHeight: Theme.alttab.cellHeight
  property bool capturing: AltTab.shown
  property bool live: true
  // the workspace's kanji in the corner (the overview's windows are all of one: off there)
  property bool marked: true
  // the window's picture alone (for a drag ghost)
  readonly property Item picture: pic

  readonly property bool akane: Theme.layout.switcher === "akane"
  readonly property var win: Windows.windows.find(w => w.address === root.address) || null
  readonly property bool minimized: win !== null && win.minimized
  readonly property var entry: win && win.appId ? DesktopEntries.heuristicLookup(win.appId) : null
  readonly property string appName: entry && entry.name ? entry.name : win && win.appId ? win.appId : "Window"
  readonly property string iconName: entry && entry.icon ? entry.icon : win ? win.appId : ""
  // the workspace it belongs to: a kanji (or number) for 1–10, else its name
  readonly property string mark: {
    if (!win) return ""
    const home = Windows.homeOf(win)
    if (/^[0-9]+$/.test(home)) return WorkspaceLabels.label(Number(home), "")
    return home.replace(/^(name|special):/, "")
  }

  height: thumbHeight + Theme.alttab.labelGap + Theme.alttab.labelHeight

  Item {
    id: thumb
    width: root.width
    height: root.thumbHeight

    Item {
      id: pic
      anchors.fill: parent
      anchors.margins: Theme.alttab.cellInset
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
        active: root.capturing
        live: root.live && !root.minimized
        paused: Windows.closing[root.address] === true
      }
    }

    // the others' frame round the picture (Akane: color.line; Shizuka: none)
    Rectangle {
      anchors.fill: pic
      anchors.margins: -Theme.alttab.frame
      visible: !root.selected && Theme.alttab.frame > 0
      color: "transparent"
      border.width: Theme.alttab.frame
      border.color: Theme.color.line
    }

    Rectangle {
      anchors.fill: parent
      visible: root.selected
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

    // decoration only; on a backing, so it reads over any window
    Rectangle {
      visible: root.marked && root.mark !== ""
      anchors.top: parent.top
      anchors.left: root.akane ? parent.left : undefined
      anchors.right: root.akane ? undefined : parent.right
      anchors.margins: Theme.alttab.kanjiInset
      width: Math.max(height, kanji.width + 2 * Theme.alttab.kanjiPadding)
      height: kanji.implicitHeight
      color: Theme.color.bgAlt

      Label {
        id: kanji
        anchors.centerIn: parent
        width: Math.min(implicitWidth, Theme.workspace.labelMaxWidth)
        elide: Text.ElideRight
        text: root.mark
        textFormat: Text.PlainText
        font.family: Theme.font.display
        font.weight: Theme.font.displayWeight
        color: Theme.color.fgSubtle
      }
    }

    Rectangle {
      visible: root.minimized
      anchors.horizontalCenter: parent.horizontalCenter
      anchors.bottom: parent.bottom
      anchors.bottomMargin: Theme.alttab.kanjiInset
      width: parked.implicitWidth + 2 * Theme.alttab.kanjiPadding
      height: parked.implicitHeight
      color: Theme.color.bgAlt

      Label {
        id: parked
        anchors.centerIn: parent
        text: "minimized"
        font.pixelSize: Theme.size.textSmall
        color: Theme.color.off
      }
    }
  }

  Item {
    anchors.top: thumb.bottom
    anchors.topMargin: Theme.alttab.labelGap
    width: root.width
    height: Theme.alttab.labelHeight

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
      anchors.left: icon.right
      anchors.leftMargin: Theme.alttab.labelSpacing
      anchors.verticalCenter: parent.verticalCenter
      width: Math.min(implicitWidth, root.width - icon.width - Theme.alttab.labelSpacing)
      elide: Text.ElideRight
      text: root.appName
      textFormat: Text.PlainText
      font.pixelSize: Theme.alttab.labelSize
      color: root.akane ? (root.selected ? Theme.color.fgStrong : Theme.color.item)
                        : (root.selected ? Theme.color.fg : Theme.color.fgSubtle)
    }

    // the selected one's stamp after its name (Akane)
    StampMark {
      id: mark
      visible: root.akane && root.selected
      anchors.left: name.right
      anchors.leftMargin: Theme.alttab.labelSpacing
      anchors.verticalCenter: parent.verticalCenter
    }

    Label {
      anchors.left: mark.visible ? mark.right : name.right
      anchors.leftMargin: Theme.alttab.labelSpacing
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      visible: width > 0
      elide: Text.ElideRight
      text: root.win ? root.win.title : ""
      textFormat: Text.PlainText
      font.pixelSize: Theme.alttab.labelSize
      color: Theme.color.off
    }
  }
}
