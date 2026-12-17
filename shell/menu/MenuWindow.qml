pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs
import qs.components
import "js/view.js" as View
import "js/actions.js" as Actions

// The Nagi menu's window (state in Menu): a
// menu.width × menu.height layer window on the focused monitor, centred, its top at
// menu.topFraction of the screen's height; fixed size, the list scrolls. Overlay layer,
// exclusive keyboard focus while open; a click outside closes it.
//   search   (a submenu: ← and the path in a tag) the field; with a query, "N results"
//   list     sections and rows (MenuRow)
//   footer   凪 + path (or "Copied" for a moment) · the item's first action ↵ · Actions ctrl K
//   ctrl K   MenuActions over the list, above the footer, at the right
// Keys: ↑ ↓ and ctrl N / P move; ↵ the first action; → enters (at the end of the search);
// ← or Backspace with an empty search goes back; Esc closes the panel, else clears the
// search, else goes back, else closes. An action's own key (ctrl C, ctrl D…) runs it,
// except ctrl C with text selected in the field.
LazyLoader {
  active: Menu.open

  PanelWindow {
    id: win

    screen: {
      const m = Hyprland.focusedMonitor
      return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
    }

    anchors.top: true
    margins.top: screen ? Math.round(screen.height * Theme.menu.topFraction) : 0
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "nagi-menu"
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    color: "transparent"

    // the size never changes inside a binding chain (a theme reload): set on the next turn
    readonly property size wanted: Qt.size(Theme.menu.width, Theme.menu.height)
    property size applied: Qt.size(Theme.menu.width, Theme.menu.height)
    onWantedChanged: Qt.callLater(() => win.applied = win.wanted)
    implicitWidth: applied.width
    implicitHeight: applied.height

    readonly property real dpr: devicePixelRatio > 0 ? devicePixelRatio : 1
    function px(v) { return Math.round(v * dpr) / dpr }

    // the grab starts a moment after the window shows (as PanelHost): a click outside closes
    property bool grabbing: false
    Timer {
      running: win.visible
      interval: 50
      onTriggered: win.grabbing = true
    }
    HyprlandFocusGrab {
      active: win.grabbing
      windows: [win]
      onCleared: Menu.close("click outside")
    }

    // keys of both fields; true: handled
    function key(event) {
      const ctrl = (event.modifiers & Qt.ControlModifier) !== 0
      const alt = (event.modifiers & Qt.AltModifier) !== 0
      const shift = (event.modifiers & Qt.ShiftModifier) !== 0
      const panel = Menu.panelOpen
      const field = panel ? actions.field : input
      // ctrl shift P is an action's (Pin to Dock), not "up"
      const up = event.key === Qt.Key_Up || (ctrl && !shift && event.key === Qt.Key_P)
      const down = event.key === Qt.Key_Down || (ctrl && !shift && event.key === Qt.Key_N)
      const enter = event.key === Qt.Key_Return || event.key === Qt.Key_Enter
      // Qt's letter and digit codes are their upper case characters
      const letter = (event.key >= Qt.Key_A && event.key <= Qt.Key_Z) || (event.key >= Qt.Key_0 && event.key <= Qt.Key_9)
        ? String.fromCharCode(event.key) : ""
      const shortcut = (ctrl || alt) && letter !== "" && Menu.current
        ? Actions.find(Menu.current.actions, ctrl, shift, alt, letter) : -1
      if (ctrl && !shift && event.key === Qt.Key_K) {
        Menu.togglePanel()
      } else if (up || down) {
        if (panel) Menu.panelMove(up ? -1 : 1)
        else Menu.move(up ? -1 : 1)
      } else if (shortcut >= 0 && !(event.key === Qt.Key_C && field.selectedText !== "")) {
        Menu.act(shortcut)
      } else if (enter) {
        if (!panel) Menu.activate()
        else if (Menu.panelActions[Menu.panelSelected]) Menu.act(Menu.panelActions[Menu.panelSelected].index)
      } else if (event.key === Qt.Key_Escape) {
        if (panel) Menu.closePanel()
        else Menu.pressEscape()
      } else if (panel) {
        return false
      } else if (event.key === Qt.Key_Right && !ctrl && input.cursorPosition === input.text.length
                 && Menu.current && Menu.current.actions[0].type === "push") {
        Menu.activate()
      } else if ((event.key === Qt.Key_Left || event.key === Qt.Key_Backspace) && input.text === "") {
        Menu.back()
      } else if (event.key === Qt.Key_Tab || event.key === Qt.Key_Backtab) {
        // the field keeps the focus
      } else {
        return false
      }
      return true
    }

    function reveal() {
      list.forceLayout()
      const row = View.rowOfItem(Menu.rows, Menu.selected)
      if (Menu.selected === 0 || row < 0) {
        list.positionViewAtBeginning()
        return
      }
      if (row > 0 && Menu.rows[row - 1].type === "section") list.positionViewAtIndex(row - 1, ListView.Contain)
      list.positionViewAtIndex(row, ListView.Contain)
      if (Menu.selected === Menu.items.length - 1) list.positionViewAtEnd()
    }

    function focusField() {
      if (Menu.panelOpen) actions.field.forceActiveFocus()
      else input.forceActiveFocus()
    }

    Connections {
      target: Menu
      function onReveal() { Qt.callLater(win.reveal) }
      function onQueryChanged() { if (input.text !== Menu.query) input.text = Menu.query }
      function onPanelOpenChanged() {
        if (Menu.panelOpen) actions.field.text = ""
        Qt.callLater(win.focusField)
      }
    }

    Component.onCompleted: {
      input.text = Menu.query
      input.forceActiveFocus()
      Qt.callLater(win.reveal)
    }

    Binding {
      target: Menu
      property: "focused"
      value: input.activeFocus || actions.field.activeFocus
    }

    Rectangle {
      id: card
      anchors.fill: parent
      color: Theme.color.bgAlt
      radius: Theme.radius.panel
      border.width: Settings.surfaceBorders ? Theme.menu.border : 0
      border.color: Theme.color.border

      readonly property real edge: Settings.surfaceBorders ? Theme.menu.border : 0

      // -------------------------------------------------------- search
      Item {
        id: searchRow
        x: card.edge
        y: card.edge
        width: card.width - 2 * card.edge
        height: Theme.menu.searchHeight - card.edge

        Row {
          id: crumbs
          x: Theme.menu.searchPaddingX
          anchors.verticalCenter: parent.verticalCenter
          visible: Menu.depth > 0
          spacing: Theme.menu.searchGap

          Rectangle {
            width: Theme.menu.backSize
            height: Theme.menu.backSize
            color: backArea.containsMouse ? Theme.color.surfaceAlt : "transparent"
            border.width: Settings.surfaceBorders ? Theme.menu.border : 0
            border.color: Theme.color.border

            Icon {
              anchors.centerIn: parent
              name: "arrow-left"
              color: Theme.color.fgMuted
            }

            MouseArea {
              id: backArea
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              onClicked: {
                Menu.closePanel()
                Menu.back()
              }
            }
          }

          Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            width: tag.width + 2 * Theme.menu.tagPaddingX
            height: Theme.menu.tagHeight
            color: Theme.color.surface
            border.width: Settings.surfaceBorders ? Theme.menu.border : 0
            border.color: Theme.color.border

            Label {
              id: tag
              anchors.centerIn: parent
              width: Math.min(implicitWidth, searchRow.width / 2)
              elide: Text.ElideLeft
              text: Menu.pathLabels.join(" › ")
              textFormat: Text.PlainText
              color: Theme.color.fgMuted
            }
          }
        }

        MenuField {
          id: input
          x: crumbs.visible ? crumbs.x + crumbs.width + Theme.menu.searchGap : Theme.menu.searchPaddingX
          width: searchRow.width - x - (count.visible ? count.width + Theme.menu.trailingGap : 0) - Theme.menu.searchPaddingX
          height: searchRow.height
          font.pixelSize: Theme.menu.searchSize
          placeholder: "Search " + Menu.levelTitle + "…"
          onTextChanged: Menu.type(text)
          Keys.onPressed: event => event.accepted = win.key(event)
        }

        Label {
          id: count
          anchors.right: parent.right
          anchors.rightMargin: Theme.menu.searchPaddingX
          anchors.verticalCenter: parent.verticalCenter
          visible: Menu.searching
          text: Menu.items.length + (Menu.items.length === 1 ? " result" : " results")
          font.pixelSize: Theme.size.textSmall
          color: Theme.color.off
        }
      }

      Rectangle {
        id: searchLine
        x: card.edge
        y: Theme.menu.searchHeight
        width: card.width - 2 * card.edge
        height: Theme.menu.border
        color: Theme.color.border
      }

      // -------------------------------------------------------- list
      ListView {
        id: list
        x: card.edge
        anchors.top: searchLine.bottom
        anchors.bottom: footer.top
        width: card.width - 2 * card.edge
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        opacity: Menu.panelOpen ? Theme.menu.dimOpacity : 1
        model: Menu.rows
        currentIndex: -1
        header: Item { width: list.width; height: Theme.menu.listPadding }
        footer: Item { width: list.width; height: Theme.menu.listPadding }

        delegate: Item {
          id: line
          required property var modelData
          required property int index
          readonly property bool isSection: modelData.type === "section"
          readonly property int itemIndex: isSection ? -1 : modelData.at

          width: list.width
          height: isSection ? Theme.menu.sectionHeight : Theme.menu.rowHeight

          Label {
            visible: line.isSection
            x: Theme.menu.searchPaddingX
            anchors.verticalCenter: parent.verticalCenter
            text: line.isSection ? line.modelData.label : ""
            textFormat: Text.PlainText
            font.family: Theme.font.monoSmall
            font.pixelSize: Theme.size.monoSmall
            font.capitalization: Font.AllUppercase
            font.letterSpacing: Theme.menu.sectionSpacing
            color: Theme.color.off
          }

          Loader {
            width: parent.width
            active: !line.isSection
            sourceComponent: MenuRow {
              width: line.width
              entry: line.modelData
              selected: line.itemIndex === Menu.selected
              onHovered: if (!Menu.panelOpen) Menu.select(line.itemIndex)
              onClicked: {
                if (Menu.panelOpen) {
                  Menu.closePanel()
                  return
                }
                Menu.select(line.itemIndex)
                Menu.activate()
              }
            }
          }
        }
      }

      Label {
        anchors.horizontalCenter: list.horizontalCenter
        anchors.top: list.top
        anchors.topMargin: Theme.menu.rowHeight
        visible: Menu.items.length === 0 && !Menu.pending
        text: Menu.searching ? "No results" : "Nothing here"
        color: Theme.color.off
      }

      // a click beside the panel closes it
      MouseArea {
        anchors.fill: list
        enabled: Menu.panelOpen
        onClicked: Menu.closePanel()
      }

      // -------------------------------------------------------- footer
      Rectangle {
        id: footer
        x: card.edge
        y: card.height - card.edge - height
        width: card.width - 2 * card.edge
        height: Theme.menu.footerHeight
        color: Theme.color.bg

        Rectangle {
          width: parent.width
          height: Theme.menu.border
          color: Theme.color.border
        }

        Row {
          x: Theme.menu.footerPaddingX
          anchors.verticalCenter: parent.verticalCenter
          spacing: Theme.menu.footerGap

          Label {
            anchors.verticalCenter: parent.verticalCenter
            text: "凪"
            font.family: Theme.font.display
            font.weight: Theme.font.displayWeight
            font.pixelSize: Theme.menu.markSize
            color: Theme.color.fgSubtle
          }

          Label {
            anchors.verticalCenter: parent.verticalCenter
            text: Menu.notice || ["Nagi"].concat(Menu.pathLabels).join(" › ")
            textFormat: Text.PlainText
            color: Menu.notice ? Theme.color.fg : Theme.color.fgSubtle
          }
        }

        Row {
          anchors.right: parent.right
          anchors.rightMargin: Theme.menu.footerPaddingX
          anchors.verticalCenter: parent.verticalCenter
          visible: Menu.current !== null
          spacing: Theme.menu.footerGroupGap

          Item {
            anchors.verticalCenter: parent.verticalCenter
            width: primary.width
            height: primary.height

            Row {
              id: primary
              spacing: Theme.menu.footerGap

              Label {
                anchors.verticalCenter: parent.verticalCenter
                text: Menu.primaryLabel
              }

              MenuKeycap {
                text: "↵"
              }
            }

            MouseArea {
              anchors.fill: parent
              cursorShape: Qt.PointingHandCursor
              onClicked: {
                Menu.closePanel()
                Menu.activate()
              }
            }
          }

          Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            width: Theme.menu.border
            height: Theme.menu.footerDividerHeight
            color: Theme.color.border
          }

          Item {
            anchors.verticalCenter: parent.verticalCenter
            width: more.width
            height: more.height

            Row {
              id: more
              spacing: Theme.menu.footerGap

              Label {
                anchors.verticalCenter: parent.verticalCenter
                text: "Actions"
                color: Menu.panelOpen ? Theme.color.fg : Theme.color.fgSubtle
              }

              MenuKeycap {
                text: "ctrl K"
              }
            }

            MouseArea {
              anchors.fill: parent
              cursorShape: Qt.PointingHandCursor
              onClicked: Menu.togglePanel()
            }
          }
        }
      }

      // -------------------------------------------------------- action panel
      MenuActions {
        id: actions
        visible: Menu.panelOpen
        x: win.px(card.width - card.edge - Theme.menu.panelMargin - width)
        y: win.px(footer.y - Theme.menu.panelMargin - height)
        onKeyPressed: event => event.accepted = win.key(event)
      }
    }
  }
}
