pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Effects
import Quickshell
import Quickshell.Hyprland
import qs
import qs.components
import qs.components.thumbnails
import qs.services
import qs.windows

// One workspace in the overview's strip: a miniature of its monitor with each window (not
// minimized, seen in its group) where it sits, one frame each (no live capture: the budget is the current
// workspace's), a plain block until the frame comes; a `border` frame, stamp red for the
// one shown under the strip (`current`: Overview.target), dashed while a dragged window is over
// it (`dropTarget`). Under it the label (kanji), on a stamp for that one. The "new" one is empty.
Item {
  id: root

  property string target: ""
  property bool dropTarget: false
  property real cellHeight: Theme.overview.stripCellHeight

  signal clicked()

  readonly property var entry: Overview.strip.find(e => e.target === root.target) || null
  readonly property bool current: entry !== null && target === Overview.target
  // the windows' addresses; replaced only when they change, so the frames stay
  property var addresses: []
  onEntryChanged: {
    const next = root.entry ? root.entry.windows : []
    if (next.join(" ") !== root.addresses.join(" ")) root.addresses = next
  }

  readonly property var monitor: {
    const name = root.entry ? root.entry.monitor : ""
    return Arrangement.monitor(name || (Hyprland.focusedMonitor ? Hyprland.focusedMonitor.name : ""))
  }
  readonly property real _mw: monitor && monitor.width > 0 ? monitor.width : 1
  readonly property real _mh: monitor && monitor.height > 0 ? monitor.height : 1

  height: cellHeight + Theme.overview.stripLabelGap + stamp.height

  Item {
    id: cell
    width: root.width
    height: root.cellHeight

    Item {
      id: inner
      anchors.fill: parent
      anchors.margins: Theme.overview.stripInset
      clip: true

      readonly property real k: Math.min(width / root._mw, height / root._mh)
      readonly property real ox: (width - root._mw * k) / 2
      readonly property real oy: (height - root._mh * k) / 2

      Repeater {
        model: root.addresses

        Item {
          id: mini
          required property string modelData
          // Hyprland's report, else what Quickshell knows
          readonly property var win: Arrangement.rows[mini.modelData] || Windows.windows.find(w => w.address === mini.modelData) || null
          readonly property real mx: root.monitor ? root.monitor.x : 0
          readonly property real my: root.monitor ? root.monitor.y : 0

          visible: win !== null && win.width > 0 && win.current !== false
          z: win && win.z ? win.z + (win.floating ? 1000 : 0) : 0
          x: win ? inner.ox + (win.x - mx) * inner.k : 0
          y: win ? inner.oy + (win.y - my) * inner.k : 0
          width: win ? win.width * inner.k : 0
          height: win ? win.height * inner.k : 0

          Rectangle {
            anchors.fill: parent
            visible: !shot.ready
            color: Theme.color.surface
          }

          WindowThumbnail {
            id: shot
            anchors.fill: parent
            readonly property var source: Windows.toplevel(mini.modelData)
            toplevel: source ? source.wayland : null
            monitor: source ? source.monitor : ""
            live: false
            active: Overview.open
            paused: Windows.closing[mini.modelData] === true
          }
        }
      }
    }

    Rectangle {
      anchors.fill: parent
      visible: !root.dropTarget
      color: "transparent"
      border.width: Theme.overview.stripBorder
      border.color: root.current ? Theme.color.active : Theme.color.border

      // Akane (44e): the current one's red frame glows, as alt-tab's selected thumbnail
      layer.enabled: root.current && Theme.alttab.glow > 0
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
      color: Theme.color.fgSubtle
      lineWidth: Theme.overview.stripBorder
      dash: Theme.overview.dash
    }

    MouseArea {
      anchors.fill: parent
      cursorShape: Qt.PointingHandCursor
      onClicked: root.clicked()
    }
  }

  // decoration only
  Rectangle {
    id: stamp
    anchors.horizontalCenter: parent.horizontalCenter
    y: root.cellHeight + Theme.overview.stripLabelGap
    width: Math.max(height, kanji.width + 2 * Theme.overview.stampPaddingX)
    height: kanji.implicitHeight
    color: root.current ? Theme.color.active : "transparent"

    Label {
      id: kanji
      anchors.centerIn: parent
      width: Math.min(implicitWidth, Theme.workspace.labelMaxWidth)
      elide: Text.ElideRight
      text: root.entry ? root.entry.label : ""
      textFormat: Text.PlainText
      font.family: Theme.font.display
      font.weight: Theme.font.displayWeight
      color: root.current ? Theme.color.activeFg : Theme.color.fgSubtle
    }
  }
}
