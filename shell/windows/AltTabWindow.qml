pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs
import qs.components
import qs.components.thumbnails
import "js/alttab.js" as A

// Alt-tab's view (state in AltTab): a layer over
// the whole focused monitor with exclusive keyboard focus. After motion.altTabDelay
// (AltTab.shown) it draws: the screen dimmed, a card at the centre with one row of cells
// (AltTabCell), key hints under it. Until then it is transparent and only listens, so a
// quick tap switches without drawing or capturing anything.
// Keys: Tab / Shift+Tab (with ALT held, the Hyprland binds take them) and the arrows move;
// letting ALT go, or Enter, switches; Q closes the selected window; Esc cancels. Pointer:
// moving over a cell selects it, a click switches; a click outside the card cancels.
LazyLoader {
  active: AltTab.open

  PanelWindow {
    id: win

    screen: {
      const m = Hyprland.focusedMonitor
      return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
    }

    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "nagi-alttab"
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    color: "transparent"

    readonly property real dpr: devicePixelRatio > 0 ? devicePixelRatio : 1
    function px(v) { return Math.round(v * dpr) / dpr }

    function run(action) {
      AltTab.command(action, "")
    }

    // a pointer resting where the card appears selects nothing until it moves
    PointerGate {
      id: gate
      frame: keys
    }
    function pointer(item, x, y, index) {
      if (gate.moved(item, x, y)) AltTab.select(index)
    }

    Item {
      id: keys
      anchors.fill: parent
      focus: true
      Component.onCompleted: forceActiveFocus()

      Keys.onPressed: event => {
        const shift = (event.modifiers & Qt.ShiftModifier) !== 0
        event.accepted = true
        if (event.key === Qt.Key_Backtab || (event.key === Qt.Key_Tab && shift)
            || event.key === Qt.Key_Left || event.key === Qt.Key_Up) win.run("prev")
        else if (event.key === Qt.Key_Tab || event.key === Qt.Key_Right || event.key === Qt.Key_Down) win.run("next")
        else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) win.run("commit")
        else if (event.key === Qt.Key_Escape) win.run("cancel")
        else if (event.key === Qt.Key_Q && !event.isAutoRepeat) win.run("close")
        else event.accepted = false
      }

      // the left ALT let go. Its key depends on the layout: Meta with Shift held, and
      // Key_unknown with grp:alts_toggle (task 41b); its scancode (64) doesn't
      Keys.onReleased: event => {
        if (event.isAutoRepeat || (event.key !== Qt.Key_Alt && event.key !== Qt.Key_Meta
                                   && event.nativeScanCode !== 64)) return
        event.accepted = true
        AltTab.altUp()
      }

      // which change each frame has, and when it went out
      Connections {
        target: keys.Window.window
        property int serial: 0
        function onAfterAnimating() { serial = AltTab.timing.serial }
        function onFrameSwapped() { if (AltTab.shown) AltTab.drawn(serial) }
      }

      Item {
        anchors.fill: parent
        visible: AltTab.shown

        Rectangle {
          anchors.fill: parent
          color: Theme.color.scrim
          opacity: Theme.alttab.scrimOpacity
        }

        MouseArea {
          anchors.fill: parent
          onClicked: win.run("cancel")
        }

        Rectangle {
          id: card

          readonly property var cells: A.strip(AltTab.items.length,
            keys.width - 2 * (Theme.alttab.screenMargin + Theme.alttab.padding),
            { width: Theme.alttab.cellWidth, height: Theme.alttab.cellHeight, minWidth: Theme.alttab.cellMinWidth, gap: Theme.alttab.cellGap })
          property real offset: 0
          // the thumbnails that may be live: the selected one and its neighbours
          readonly property var live: ThumbnailGate.liveAround(AltTab.items.length, AltTab.index)

          function follow() {
            card.offset = A.scrollFor(Math.max(0, AltTab.index), card.offset, card.cells, Theme.alttab.cellGap)
          }
          onCellsChanged: follow()
          Component.onCompleted: follow()
          Connections {
            target: AltTab
            function onIndexChanged() { card.follow() }
          }

          width: cells.view + 2 * Theme.alttab.padding
          height: cells.height + Theme.alttab.labelGap + Theme.alttab.labelHeight + 2 * Theme.alttab.padding
          x: win.px((keys.width - width) / 2)
          y: win.px((keys.height - height) / 2)
          color: Theme.color.bgAlt
          radius: Theme.radius.panel

          // a click between cells isn't a click outside
          MouseArea { anchors.fill: parent }

          // the strip, clipped; alttab.glow more on every side so the selected border's glow shows
          Item {
            x: Theme.alttab.padding - Theme.alttab.glow
            y: Theme.alttab.padding - Theme.alttab.glow
            width: card.cells.view + 2 * Theme.alttab.glow
            height: card.height - 2 * Theme.alttab.padding + 2 * Theme.alttab.glow
            clip: true

            Row {
              x: Theme.alttab.glow - win.px(card.offset)
              y: Theme.alttab.glow
              spacing: Theme.alttab.cellGap

              Repeater {
                model: AltTab.items

                AltTabCell {
                  id: cell
                  required property string modelData
                  required property int index
                  address: modelData
                  selected: index === AltTab.index
                  live: card.live.indexOf(index) !== -1
                  width: card.cells.width
                  thumbHeight: card.cells.height

                  MouseArea {
                    id: area
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onEntered: win.pointer(area, mouseX, mouseY, cell.index)
                    onPositionChanged: mouse => win.pointer(area, mouse.x, mouse.y, cell.index)
                    onClicked: AltTab.pick(cell.index)
                  }
                }
              }
            }
          }

          // Akane: the card has the theme's line (Shizuka: none, as before)
          SurfaceBorder { visible: Theme.layout.switcher === "akane" }
        }

        Row {
          anchors.horizontalCenter: parent.horizontalCenter
          y: win.px(card.y + card.height + Theme.alttab.hintsGap)
          spacing: Theme.alttab.hintGap

          Repeater {
            model: [
              { key: "alt tab", text: "next" },
              { key: "shift", text: "back" },
              { key: "q", text: "close" }
            ]

            KeyHint {
              required property var modelData
              key: modelData.key
              text: modelData.text
              onScrim: true
            }
          }

          Label {
            height: Theme.alttab.keyHeight
            verticalAlignment: Text.AlignVCenter
            text: "release alt to switch"
            font.pixelSize: Theme.size.textSmall
            color: Theme.color.scrimHint
          }
        }
      }
    }
  }
}
