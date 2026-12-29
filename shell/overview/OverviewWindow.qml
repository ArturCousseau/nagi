pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import Quickshell.Wayland
import qs
import qs.components
import qs.components.thumbnails
import qs.services
import qs.windows
import "../windows/js/arrange.js" as L

// The overview's view (state in shell/windows/Overview): a layer over the whole focused
// monitor with exclusive keyboard focus, the screen almost covered (color.backdrop). At the
// top the workspace strip (OverviewWorkspace: miniatures, the one shown stamped, a "new"
// one at the end); under it that workspace's windows where they are on their monitor
// (OverviewCell; live captures: the selected one and its neighbours,
// ThumbnailGate.liveAround), and the ones that can't be seen there in a row; key hints at the
// foot, or for a while why something was refused.
// Keys: arrows / Tab move the selection, by place; Enter focuses it and closes; Esc closes (or ends
// a drag); Q closes the selected window; 1–9, 0 (the key's place on the keyboard, any layout) show
// that workspace; with Shift they move the selected window there (silent); Shift + ←/→ move it to
// the strip's previous / next workspace ("new" included). Ctrl + Shift + arrows swap it: what a
// remapper may make of SUPER + Shift + arrows, which Hyprland's binds take (as SUPER + Tab and
// the resize keys: default/hypr/switcher.lua).
// Pointer: hover selects (once the pointer moves); a click on a window focuses it and closes; on a
// strip workspace, shows it (the overview stays); a window dragged onto a strip workspace moves
// there, onto another tiled one swaps with it (the target dashed meanwhile); a floating one
// goes along with the pointer, and its sides pull; the edge between tiled windows moves,
// Hyprland itself with it; a click on the empty background closes.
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

    // what is being dragged: null, or
    //   { kind: "window", cell, address }           a ghost: onto the strip, or another tiled one
    //   { kind: "float", cell, address, row, from, sides }  it follows (sides: only those are pulled)
    //   { kind: "edge", edge, from, at }            an edge between tiled windows
    property var drag: null
    // Esc in the middle: the button's way up does nothing more
    property bool dropped: false
    property point dragAt: Qt.point(0, 0)
    // the strip workspace under the pointer (-1: none, or the one shown)
    property int dropIndex: -1
    // the window it would swap with
    property string dropWindow: ""

    function onMonitor(p) {
      const s = Overview.stage, m = Overview.monitor
      return s.k > 0 && m ? Qt.point(m.x + (p.x - area.x - s.x) / s.k, m.y + (p.y - area.y - s.y) / s.k) : Qt.point(0, 0)
    }

    function dragStart(cell, p, sides) {
      const row = Overview.plan.shown.find(r => r.address === cell.address)
      const floats = row && row.floating && L.fixed(row) === ""
      win.dropped = false
      win.drag = floats ? { kind: "float", cell: cell, address: cell.address, row: row, from: win.onMonitor(p), sides: sides }
        : { kind: "window", cell: cell, address: cell.address }
      win.dragMove(p)
    }

    function edgeStart(edge, p) {
      win.dropped = false
      const at = win.onMonitor(p)
      win.drag = { kind: "edge", edge: edge, from: edge.axis === "x" ? at.x : at.y, at: edge.at }
    }

    function dragMove(p) {
      const d = win.drag
      if (!d) return
      win.dragAt = p
      const at = win.onMonitor(p)
      if (d.kind === "edge") return Overview.moveEdge(d.edge, d.at + (d.edge.axis === "x" ? at.x : at.y) - d.from)
      const pulls = d.kind === "float" && d.sides !== ""
      win.dropIndex = pulls ? -1 : win.stripIndexAt(p)
      if (d.kind === "float") {
        const dx = at.x - d.from.x, dy = at.y - d.from.y
        Overview.preview = win.dropIndex >= 0 ? null
          : { address: d.address, rect: pulls ? L.pulled(d.row, d.sides, dx, dy, Overview.monitor) : L.moved(d.row, dx, dy, Overview.monitor) }
        return
      }
      const over = win.dropIndex >= 0 ? null : L.windowAt(Overview.plan.shown, at.x, at.y)
      const own = Overview.plan.shown.find(r => r.address === d.address) || null
      win.dropWindow = over && own && L.swapProblem(own, over) === "" ? over.address : ""
    }

    function dragEnd(drop) {
      const d = win.drag, i = win.dropIndex, onto = win.dropWindow, rect = Overview.preview ? Overview.preview.rect : null
      win.drag = null
      win.dropIndex = -1
      win.dropWindow = ""
      Overview.preview = null
      if (!d) return
      if (!drop) {
        win.dropped = true
        if (d.kind === "edge") Overview.moveEdge(d.edge, d.at)
        return
      }
      if (d.kind === "edge") return
      const entry = i >= 0 ? Overview.strip[i] : null
      const e = entry ? Overview.moveWindow(d.address, entry.isNew ? "new" : entry.target)
        : d.kind === "float" ? (rect ? Overview.place(d.address, rect) : "")
        : onto !== "" ? Overview.swap(d.address, onto) : ""
      if (e) console.info("overview: drop: " + e)
    }

    function stripIndexAt(p) {
      for (let i = 0; i < stripCells.count; i++) {
        const item = stripCells.itemAt(i)
        if (!item) continue
        const q = item.mapFromItem(keys, p.x, p.y)
        if (q.x >= 0 && q.y >= 0 && q.x < item.width && q.y < item.cellHeight)
          return Overview.strip[i] && Overview.strip[i].target !== Overview.target ? i : -1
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
      const a = { x: area.x, y: area.y, width: area.width, height: area.height }
      if (JSON.stringify(a) !== JSON.stringify(Overview.area)) Overview.area = a
    }

    Item {
      id: keys
      anchors.fill: parent
      focus: true
      Component.onCompleted: forceActiveFocus()

      Keys.onPressed: event => {
        const shift = (event.modifiers & Qt.ShiftModifier) !== 0
        const ctrl = (event.modifiers & Qt.ControlModifier) !== 0
        const k = event.key
        const arrow = k === Qt.Key_Left ? "left" : k === Qt.Key_Right ? "right" : k === Qt.Key_Up ? "up" : k === Qt.Key_Down ? "down" : ""
        // 1–9, 0: the key by its name (wtype, a layout with digits), else by its place
        // (xkb keycodes 10–19: the digit row, whatever Shift makes of it)
        const digit = k >= Qt.Key_0 && k <= Qt.Key_9 ? (k === Qt.Key_0 ? 10 : k - Qt.Key_0)
          : event.nativeScanCode >= 10 && event.nativeScanCode <= 19 ? event.nativeScanCode - 9 : 0
        event.accepted = true
        if (k === Qt.Key_Escape) {
          if (win.drag) win.dragEnd(false)
          else win.run("close")
        }
        else if (k === Qt.Key_Return || k === Qt.Key_Enter) win.run("commit")
        else if (k === Qt.Key_Q && !event.isAutoRepeat) win.run("close-window")
        else if (arrow !== "" && ctrl && shift) win.run("swap", arrow)
        else if (shift && arrow === "left") win.run("move", "prev")
        else if (shift && arrow === "right") win.run("move", "next")
        else if (arrow !== "") win.run("select", arrow)
        else if (k === Qt.Key_Backtab || (k === Qt.Key_Tab && shift)) win.run("select", "prev")
        else if (k === Qt.Key_Tab) win.run("select", "next")
        else if (digit > 0 && !event.isAutoRepeat) win.run(shift ? "move" : "workspace", String(digit))
        else event.accepted = false
      }

      Keys.onReleased: event => {
        if (event.isAutoRepeat || [Qt.Key_Meta, Qt.Key_Super_L, Qt.Key_Super_R].indexOf(event.key) === -1) return
        event.accepted = true
        Overview.modifierUp()
      }

      // which change each frame has, and when it went out
      Connections {
        target: keys.Window.window
        property int serial: 0
        function onAfterAnimating() { serial = Overview.timing.serial }
        function onFrameSwapped() { Overview.drawn(serial) }
      }

      Rectangle {
        anchors.fill: parent
        color: Theme.color.backdrop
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
        onYChanged: Qt.callLater(win.pushArea)
        Component.onCompleted: Qt.callLater(win.pushArea)

        // the live budget around the selection, in reading order
        readonly property var rects: Overview.items.map(a => Overview.placed[a] || null)
        readonly property var live: {
          const order = L.sequence(area.rects)
          return ThumbnailGate.liveAround(order.length, order.indexOf(Overview.items.indexOf(Overview.selected))).map(p => Overview.items[order[p]])
        }

        // the monitor
        Rectangle {
          x: win.px(Overview.stage.x)
          y: win.px(Overview.stage.y)
          width: win.px(Overview.stage.width)
          height: win.px(Overview.stage.height)
          color: Theme.color.bg

          Label {
            anchors.centerIn: parent
            visible: Overview.plan.shown.length === 0
            text: "no windows"
            color: Theme.color.off
          }

          MouseArea {
            anchors.fill: parent
            onClicked: win.run("close")
          }
        }

        Repeater {
          model: ScriptModel { values: Overview.items }

          OverviewCell {
            id: cell
            required property string modelData

            address: modelData
            live: area.live.indexOf(modelData) !== -1
            still: win.drag !== null && win.drag.kind !== "window"
            dropTarget: win.dropWindow === modelData

            MouseArea {
              id: pointerArea
              anchors.fill: parent
              hoverEnabled: true
              preventStealing: true
              property point start: Qt.point(0, 0)
              property bool moved: false
              // the sides of a floating one under the pointer (kept while pressed)
              property string sides: ""

              cursorShape: sides === "" ? Qt.PointingHandCursor
                : sides === "left" || sides === "right" ? Qt.SizeHorCursor
                : sides === "top" || sides === "bottom" ? Qt.SizeVerCursor
                : sides === "top left" || sides === "bottom right" ? Qt.SizeFDiagCursor : Qt.SizeBDiagCursor

              function look(x, y) {
                if (!pressed) sides = cell.place && cell.place.floating ? L.sidesAt(x, y, width, height, Theme.overview.edgeGrab / 2) : ""
              }

              onPressed: mouse => {
                look(mouse.x, mouse.y)
                start = Qt.point(mouse.x, mouse.y)
                moved = false
              }
              onEntered: win.pointer(pointerArea, mouseX, mouseY, cell.address)
              onPositionChanged: mouse => {
                look(mouse.x, mouse.y)
                // in a drag only noted: the cells go under a resting pointer afterwards
                if (win.drag === null) win.pointer(pointerArea, mouse.x, mouse.y, cell.address)
                else gate.moved(pointerArea, mouse.x, mouse.y)
                if (!pressed) return
                const p = mapToItem(keys, mouse.x, mouse.y)
                if (moved) {
                  if (!win.dropped) win.dragMove(p)
                  return
                }
                if (Math.abs(mouse.x - start.x) + Math.abs(mouse.y - start.y) < Qt.styleHints.startDragDistance) return
                moved = true
                win.dragStart(cell, mapToItem(keys, start.x, start.y), sides)
                win.dragMove(p)
              }
              onReleased: if (moved && !win.dropped) win.dragEnd(true)
              onCanceled: win.dragEnd(false)
              onClicked: if (!moved) Overview.pick(cell.address)
            }
          }
        }

        // the edges between tiled windows: what takes hold of them, over the windows, under the
        // floating ones
        Repeater {
          model: ScriptModel { values: Overview.edges.map(e => e.id) }

          MouseArea {
            id: grip
            required property string modelData
            readonly property var edge: Overview.edges.find(e => e.id === modelData) || null
            readonly property bool upright: edge !== null && edge.axis === "x"
            readonly property var line: edge && Overview.monitor ? L.toStage(upright
              ? { x: edge.at, y: edge.from, width: edge.gap, height: edge.to - edge.from }
              : { x: edge.from, y: edge.at, width: edge.to - edge.from, height: edge.gap }, Overview.stage, Overview.monitor) : { x: 0, y: 0, width: 0, height: 0 }
            readonly property real grab: Math.max(Theme.overview.edgeGrab, upright ? line.width : line.height)

            z: 50
            x: upright ? line.x + (line.width - grab) / 2 : line.x
            y: upright ? line.y : line.y + (line.height - grab) / 2
            width: upright ? grab : line.width
            height: upright ? line.height : grab
            enabled: edge !== null
            hoverEnabled: true
            preventStealing: true
            cursorShape: upright ? Qt.SizeHorCursor : Qt.SizeVerCursor
            // a pointer resting where the overview opens marks nothing until it moves
            property bool marked: false
            onExited: marked = false
            onPressed: mouse => { if (edge) win.edgeStart(edge, mapToItem(keys, mouse.x, mouse.y)) }
            onPositionChanged: mouse => {
              if (gate.moved(grip, mouse.x, mouse.y)) marked = true
              if (pressed && !win.dropped) win.dragMove(mapToItem(keys, mouse.x, mouse.y))
            }
            onReleased: if (!win.dropped) win.dragEnd(true)
            onCanceled: win.dragEnd(false)

            // the edge itself, while the pointer has it
            Rectangle {
              anchors.centerIn: parent
              visible: grip.marked || grip.pressed
              width: grip.upright ? Theme.alttab.border : parent.width
              height: grip.upright ? parent.height : Theme.alttab.border
              color: Theme.color.fgSubtle
            }
          }
        }
      }

      // ------------------------------------------------------------ hints

      Label {
        anchors.horizontalCenter: parent.horizontalCenter
        y: hints.y
        height: Theme.alttab.keyHeight
        verticalAlignment: Text.AlignVCenter
        visible: Overview.notice !== ""
        text: Overview.notice
        textFormat: Text.PlainText
        color: Theme.color.fg
      }

      // the resize keys are shown while they are Nagi's own
      FileView {
        id: ownKeys
        path: Settings.configDir() + "/keys.json"
        blockLoading: true
        printErrors: false
        readonly property bool resize: /"resize\.(narrower|wider|shorter|taller)"/.test(text())
      }

      Row {
        id: hints
        anchors.horizontalCenter: parent.horizontalCenter
        y: win.px(keys.height - Theme.overview.marginBottom - height)
        spacing: Theme.overview.hintGap
        opacity: Overview.notice === "" ? 1 : 0

        Repeater {
          model: ["drag to swap or move", "drag an edge to resize"]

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
            { key: "super shift arrows", text: "swap" }
          ].concat(ownKeys.resize ? [] : [{ key: "super − =", text: "resize" }], [
            { key: "1–9", text: "jump" },
            { key: "shift 1–9", text: "move" },
            { key: "q", text: "close window" },
            { key: "esc", text: "close" }
          ])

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
        readonly property Item cell: win.drag && win.drag.cell ? win.drag.cell : null
        readonly property real ratio: cell && cell.width > 0 ? cell.height / cell.width : 0
        visible: cell !== null && (win.drag.kind === "window" || win.dropIndex >= 0)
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
          sourceItem: ghost.visible && ghost.cell ? ghost.cell.picture : null
          hideSource: false
          live: true
        }
      }
    }
  }
}
