pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs
import qs.components

// The power menu (`nagi power menu`, super+esc): one row of five tiles, icon over label,
// on a color.bgAlt card (power.padding inside, power.gap between tiles), centred on the
// focused monitor, the screen behind it darkened like a dialog.
//   Lock · Suspend · Restart · Shut down · Log out
// The selected tile has a color.surfaceAlt background and fg text; the others fgMuted.
// Keys: ←/→ and Tab / Shift+Tab move, Home/End, Enter or Space chooses, Esc closes.
// Hover selects, a click chooses, a click outside closes.
// Theme.layout.divider line + focus square (Akane, 44c): no padding and no gap, a divider
// between the tiles from edge to edge, the selected tile not filled: its label color.fgStrong
// and the stamp after it.
// Lock and Suspend run at once; Restart, Shut down and Log out open their dialog.
LazyLoader {
  active: Dialogs.menuOpen

  PanelWindow {
    id: win

    screen: {
      const m = Hyprland.focusedMonitor
      return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
    }

    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "nagi-power"
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    color: "transparent"

    readonly property real dpr: devicePixelRatio > 0 ? devicePixelRatio : 1
    function px(v) { return Math.round(v * dpr) / dpr }

    readonly property var entries: [
      { id: "lock", label: "Lock", icon: "lock" },
      { id: "suspend", label: "Suspend", icon: "moon" },
      { id: "reboot", label: "Restart", icon: "refresh" },
      { id: "poweroff", label: "Shut down", icon: "power" },
      { id: "logout", label: "Log out", icon: "logout" }
    ]
    property int selected: 0
    // the Akane arrangement: lines between the tiles, the selected one marked by the stamp
    readonly property bool lined: Theme.layout.divider === "line" && Theme.layout.focus === "square"
    readonly property real pad: lined ? 0 : Theme.power.padding

    function choose(i) {
      console.info("power: " + win.entries[i].id)
      Dialogs.choose(win.entries[i].id)
    }

    Rectangle {
      anchors.fill: parent
      color: Theme.color.scrim
      opacity: Theme.dialog.scrimOpacity
    }

    MouseArea {
      anchors.fill: parent
      onClicked: Dialogs.closeMenu()
    }

    Item {
      anchors.fill: parent
      focus: true

      Keys.onPressed: event => {
        const n = win.entries.length
        if (event.key === Qt.Key_Escape) {
          Dialogs.closeMenu()
        } else if (event.key === Qt.Key_Backtab || event.key === Qt.Key_Left
                   || (event.key === Qt.Key_Tab && (event.modifiers & Qt.ShiftModifier))) {
          win.selected = (win.selected + n - 1) % n
        } else if (event.key === Qt.Key_Tab || event.key === Qt.Key_Right) {
          win.selected = (win.selected + 1) % n
        } else if (event.key === Qt.Key_Home) {
          win.selected = 0
        } else if (event.key === Qt.Key_End) {
          win.selected = n - 1
        } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) {
          win.choose(win.selected)
        } else {
          return
        }
        event.accepted = true
      }
    }

    Rectangle {
      id: card
      width: row.implicitWidth + 2 * win.pad
      height: row.implicitHeight + 2 * win.pad
      x: win.px((win.width - width) / 2)
      y: win.px((win.height - height) / 2)
      color: Theme.color.bgAlt
      radius: Theme.radius.panel

      SurfaceBorder {}

      // clicks on the card's padding don't close it
      MouseArea { anchors.fill: parent }

      Row {
        id: row
        x: win.pad
        y: win.pad
        spacing: win.lined ? 0 : Theme.power.gap

        Repeater {
          model: win.entries

          Rectangle {
            id: tile
            required property var modelData
            required property int index
            readonly property bool isSelected: win.selected === index
            width: Theme.power.tileWidth
            height: Theme.power.tileHeight
            radius: Theme.radius.chip
            color: isSelected && !win.lined ? Theme.color.surfaceAlt : "transparent"

            // the line after every tile but the last (edge to edge: the card has no padding)
            Divider {
              visible: win.lined && tile.index < win.entries.length - 1
              horizontal: false
              anchors.right: parent.right
              anchors.verticalCenter: undefined
              y: 0
              height: parent.height
            }

            Column {
              anchors.centerIn: parent
              spacing: win.lined ? Theme.space.lg : Theme.space.md

              Icon {
                anchors.horizontalCenter: parent.horizontalCenter
                name: tile.modelData.icon
                size: Theme.power.iconSize
                color: tile.isSelected ? (win.lined ? Theme.color.fgStrong : Theme.color.fg) : Theme.color.fgMuted
              }

              Item {
                anchors.horizontalCenter: parent.horizontalCenter
                width: tileLabel.implicitWidth
                height: tileLabel.implicitHeight

                Label {
                  id: tileLabel
                  text: tile.modelData.label
                  font.pixelSize: Theme.size.textSmall
                  color: tile.isSelected ? (win.lined ? Theme.color.fgStrong : Theme.color.fg) : Theme.color.fgMuted
                }

                // after the label, outside the centred box: the label never moves
                StampMark {
                  visible: win.lined && tile.isSelected
                  anchors.verticalCenter: tileLabel.verticalCenter
                  x: tileLabel.width + Theme.applet.markGap
                }
              }
            }

            MouseArea {
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              onEntered: win.selected = tile.index
              onClicked: win.choose(tile.index)
            }
          }
        }
      }
    }
  }
}
