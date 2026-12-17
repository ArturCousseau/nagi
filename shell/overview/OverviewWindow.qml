pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs
import qs.components
import qs.components.thumbnails
import qs.services
import qs.windows
import "../windows/js/layout.js" as L

// The overview's view (state in shell/windows/Overview): a layer over the whole focused
// monitor with exclusive keyboard focus, the screen almost covered (color.scrim). At the
// top the workspace strip (OverviewWorkspace: miniatures, the current one stamped, a "new"
// one at the end); under it the current workspace's windows (alt-tab's AltTabCell, placed
// by js/layout.js, the selected one with the stamp red border; live captures: the selected
// one and its neighbours, ThumbnailGate.liveAround); key hints at the foot.
// Keys: arrows / Tab move the selection; Enter focuses it and closes; Esc closes; Q closes
// the selected window; 1–9, 0 (the key's place on the keyboard, any layout) show that
// workspace; with Shift they move the selected window there (silent); Shift + ←/→ move it
// to the strip's previous / next workspace ("new" included).
// Pointer: hover selects (once the pointer moves); a click on a window focuses it and closes; on a strip workspace, shows it (the
// overview stays); a window dragged onto a strip workspace moves there (the target dashed
// meanwhile); a click on the empty background closes.
LazyLoader {
  active: Overview.open

  PanelWindow {
    id: win

    screen: {
      const m = Hyprland.focusedMonitor
      return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
    }

    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "nagi-overview"
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    color: "transparent"

    readonly property real dpr: devicePixelRatio > 0 ? devicePixelRatio : 1
    function px(v) { return Math.round(v * dpr) / dpr }

    function run(action, arg) {
      const e = Overview.command(action, arg || "")
      if (e) console.info("overview: " + action + (arg ? " " + arg : "") + ": " + e)
    }

    // hover selects, as in alt-tab: only once the pointer moves
    PointerGate {
      id: gate
      frame: keys
    }
    function pointer(item, x, y, address) {
      if (gate.moved(item, x, y) && address !== Overview.selected) win.run("select", address)
    }

    // ---------------------------------------------------------------- drag

    // the window being dragged ("" = none), the cell it came from, the pointer (keys' coords)
    property string dragging: ""
    property Item dragCell: null
    property point dragAt: Qt.point(0, 0)
    // the strip workspace under the pointer (-1: none, or the current one)
    property int dropIndex: -1

    function dragMove(cell, p) {
      win.dragging = cell.address
      win.dragCell = cell
      win.dragAt = p
      win.dropIndex = win.stripIndexAt(p)
    }

    function dragEnd(drop) {
      const i = win.dropIndex
      const a = win.dragging
      win.dragging = ""
      win.dragCell = null
      win.dropIndex = -1
      if (!drop || i < 0 || a === "") return
      const entry = Overview.strip[i]
      if (!entry) return
      const e = Overview.moveWindow(a, entry.isNew ? "new" : entry.target)
      if (e) console.info("overview: drop: " + e)
    }

    function stripIndexAt(p) {
      for (let i = 0; i < stripCells.count; i++) {
        const item = stripCells.itemAt(i)
        if (!item) continue
        const q = item.mapFromItem(keys, p.x, p.y)
        if (q.x >= 0 && q.y >= 0 && q.x < item.width && q.y < item.cellHeight)
          return Overview.strip[i] && !Overview.strip[i].current ? i : -1
      }
      return -1
    }

    // the strip's targets; replaced only when they change, so the cells keep their frames
    property var targets: []
    function syncTargets() {
      const next = Overview.strip.map(e => e.target)
      if (next.join(" ") !== win.targets.join(" ")) win.targets = next
    }
    Connections {
      target: Overview
      function onStripChanged() { win.syncTargets() }
    }
    Component.onCompleted: win.syncTargets()

    // the windows' area, for the layout (a property of the state, set outside the bindings)
    function pushArea() {
      const a = { width: area.width, height: area.height }
      if (a.width !== Overview.area.width || a.height !== Overview.area.height) Overview.area = a
    }

    Item {
      id: keys
      anchors.fill: parent
      focus: true
      Component.onCompleted: forceActiveFocus()

      Keys.onPressed: event => {
        const shift = (event.modifiers & Qt.ShiftModifier) !== 0
        const k = event.key
        // 1–9, 0: the key by its name (wtype, a layout with digits), else by its place
        // (xkb keycodes 10–19: the digit row, whatever Shift makes of it)
        const digit = k >= Qt.Key_0 && k <= Qt.Key_9 ? (k === Qt.Key_0 ? 10 : k - Qt.Key_0)
          : event.nativeScanCode >= 10 && event.nativeScanCode <= 19 ? event.nativeScanCode - 9 : 0
        event.accepted = true
        if (k === Qt.Key_Escape) win.run("close")
        else if (k === Qt.Key_Return || k === Qt.Key_Enter) win.run("commit")
        else if (k === Qt.Key_Q && !event.isAutoRepeat) win.run("close-window")
        else if (shift && k === Qt.Key_Left) win.run("move", "prev")
        else if (shift && k === Qt.Key_Right) win.run("move", "next")
        else if (k === Qt.Key_Left) win.run("select", "left")
        else if (k === Qt.Key_Right) win.run("select", "right")
        else if (k === Qt.Key_Up) win.run("select", "up")
        else if (k === Qt.Key_Down) win.run("select", "down")
        else if (k === Qt.Key_Backtab || (k === Qt.Key_Tab && shift)) win.run("select", "prev")
        else if (k === Qt.Key_Tab) win.run("select", "next")
        else if (digit > 0 && !event.isAutoRepeat) win.run(shift ? "move" : "workspace", String(digit))
        else event.accepted = false
      }

      Rectangle {
        anchors.fill: parent
        color: Theme.color.scrim
        opacity: Theme.overview.scrimOpacity
      }

      MouseArea {
        anchors.fill: parent
        onClicked: win.run("close")
      }

      // ------------------------------------------------------------ strip

      Row {
        id: strip

        readonly property int count: win.targets.length
        readonly property real room: keys.width - 2 * Theme.overview.marginX
        readonly property real cellWidth: count === 0 ? 0
          : Math.min(Theme.overview.stripCellWidth, (room - (count - 1) * Theme.overview.stripGap) / count)
        readonly property real cellHeight: Theme.overview.stripCellWidth > 0
          ? cellWidth * Theme.overview.stripCellHeight / Theme.overview.stripCellWidth : 0

        x: win.px((keys.width - width) / 2)
        y: Theme.overview.marginTop
        spacing: Theme.overview.stripGap

        Repeater {
          id: stripCells
          model: win.targets

          OverviewWorkspace {
            required property string modelData
            required property int index
            target: modelData
            width: win.px(strip.cellWidth)
            cellHeight: win.px(strip.cellHeight)
            dropTarget: win.dropIndex === index
            onClicked: win.run("workspace", entry && entry.isNew ? "new" : modelData)
          }
        }
      }

      // ------------------------------------------------------------ windows

      Item {
        id: area
        x: Theme.overview.marginX
        y: win.px(strip.y + strip.height + Theme.overview.sectionGap)
        width: keys.width - 2 * Theme.overview.marginX
        height: Math.max(0, hints.y - Theme.overview.hintsGap - y)
        onWidthChanged: Qt.callLater(win.pushArea)
        onHeightChanged: Qt.callLater(win.pushArea)
        Component.onCompleted: Qt.callLater(win.pushArea)

        // reading order, and the live budget around the selection along it
        readonly property var order: L.sequence(Overview.layout.rects)
        readonly property var live: {
          const around = ThumbnailGate.liveAround(order.length, order.indexOf(Overview.index))
          return around.map(p => order[p])
        }

        Repeater {
          model: Overview.items

          AltTabCell {
            id: cell
            required property string modelData
            required property int index
            readonly property var rect: Overview.layout.rects[index] || null

            address: modelData
            visible: rect !== null
            x: rect ? win.px(rect.x) : 0
            y: rect ? win.px(rect.y) : 0
            width: rect ? win.px(rect.width) : 0
            thumbHeight: rect ? win.px(rect.height) : 0
            selected: modelData === Overview.selected
            capturing: true
            marked: false
            live: area.live.indexOf(index) !== -1

            MouseArea {
              id: pointerArea
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              preventStealing: true
              property point start: Qt.point(0, 0)
              property bool moved: false

              onPressed: mouse => {
                start = Qt.point(mouse.x, mouse.y)
                moved = false
              }
              onEntered: win.pointer(pointerArea, mouseX, mouseY, cell.address)
              onPositionChanged: mouse => {
                win.pointer(pointerArea, mouse.x, mouse.y, cell.address)
                if (!pressed) return
                if (!moved && Math.abs(mouse.x - start.x) + Math.abs(mouse.y - start.y) < Qt.styleHints.startDragDistance) return
                moved = true
                win.dragMove(cell, mapToItem(keys, mouse.x, mouse.y))
              }
              onReleased: if (moved) win.dragEnd(true)
              onCanceled: win.dragEnd(false)
              onClicked: if (!moved) Overview.pick(cell.address)
            }
          }
        }
      }

      // ------------------------------------------------------------ hints

      Row {
        id: hints
        anchors.horizontalCenter: parent.horizontalCenter
        y: win.px(keys.height - Theme.overview.marginBottom - height)
        spacing: Theme.overview.hintGap

        Repeater {
          model: ["click focuses a window", "drag moves it to a workspace"]

          Label {
            required property string modelData
            height: Theme.alttab.keyHeight
            verticalAlignment: Text.AlignVCenter
            text: modelData
            font.pixelSize: Theme.size.textSmall
            color: Theme.color.fgSubtle
          }
        }

        Repeater {
          model: [
            { key: "1–9", text: "jump" },
            { key: "shift 1–9", text: "move" },
            { key: "q", text: "close window" },
            { key: "esc", text: "close" }
          ]

          KeyHint {
            required property var modelData
            key: modelData.key
            text: modelData.text
          }
        }
      }

      // ------------------------------------------------------------ drag ghost

      Item {
        id: ghost
        readonly property real ratio: win.dragCell && win.dragCell.width > 0 ? win.dragCell.thumbHeight / win.dragCell.width : 0
        visible: win.dragging !== ""
        width: Theme.overview.dragWidth
        height: width * ratio
        x: win.dragAt.x - width / 2
        y: win.dragAt.y - height / 2
        rotation: Theme.overview.dragTilt
        opacity: Theme.overview.dragOpacity

        Rectangle {
          anchors.fill: parent
          color: Theme.color.surface
        }

        ShaderEffectSource {
          anchors.fill: parent
          sourceItem: win.dragCell ? win.dragCell.picture : null
          hideSource: false
          live: true
        }
      }
    }
  }
}
