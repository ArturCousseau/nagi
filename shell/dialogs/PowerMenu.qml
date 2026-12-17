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
      width: row.implicitWidth + 2 * Theme.power.padding
      height: row.implicitHeight + 2 * Theme.power.padding
      x: win.px((win.width - width) / 2)
      y: win.px((win.height - height) / 2)
      color: Theme.color.bgAlt
      radius: Theme.radius.panel

      SurfaceBorder {}

      // clicks on the card's padding don't close it
      MouseArea { anchors.fill: parent }

      Row {
        id: row
        x: Theme.power.padding
        y: Theme.power.padding
        spacing: Theme.power.gap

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
            color: isSelected ? Theme.color.surfaceAlt : "transparent"

            Column {
              anchors.centerIn: parent
              spacing: Theme.space.md

              Icon {
                anchors.horizontalCenter: parent.horizontalCenter
                name: tile.modelData.icon
                size: Theme.power.iconSize
                color: tile.isSelected ? Theme.color.fg : Theme.color.fgMuted
              }

              Label {
                anchors.horizontalCenter: parent.horizontalCenter
                text: tile.modelData.label
                font.pixelSize: Theme.size.textSmall
                color: tile.isSelected ? Theme.color.fg : Theme.color.fgMuted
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
