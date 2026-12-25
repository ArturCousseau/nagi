pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs
import qs.components
import "js/view.js" as View
import "js/items.js" as Items
import "js/place.js" as Place

// The launcher's window (state in Launcher): launcher.width × launcher.height, the same in
// every theme, on the focused monitor, centred, its top at launcher.topFraction of the
// screen's height. Overlay layer, exclusive keyboard focus while open (none while an item
// is dragged out); a click outside closes it. SUPER + left button moves it.
//   search   (akane: 凪 in a stamp-red square) ‹ when inside a command · the field · the
//            command's filter at the right (Tab / shift Tab change it)
//   body     the list on the whole width (no sidebar), a grid, a list with the detail panel
//            beside it, or a detail view: each command's view in its own Loader
//   footer   the place (its icon) or a notice · the first action ↵ · Actions Ctrl K
//   ctrl K   LauncherActions over the body, above the footer, at the right
// Keys: ↑ ↓ move (a grid: ← → too, with an empty search); ↵ the first action; an action's
// own key runs it; Esc closes the panel, else goes back one level, at the root closes;
// Backspace with an empty search goes back; Tab, or → at the end of the search, goes into an
// item that can be entered (a folder), else Tab changes the filter.
LazyLoader {
  active: Launcher.open

  PanelWindow {
    id: win

    screen: {
      const m = Hyprland.focusedMonitor
      return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
    }

    anchors.top: true
    margins.top: place ? place.y : centreTop

    // dragged with SUPER + left button (Launcher.positions): from the left edge, whole on the
    // screen it is on now; else centred by the compositor
    readonly property int centreTop: screen ? Math.round(screen.height * Theme.launcher.topFraction) : 0
    readonly property var place: {
      const at = screen ? Launcher.positions[screen.name] : undefined
      return at ? Place.clamp(at, applied, screen) : null
    }
    anchors.left: place !== null
    margins.left: place ? place.x : 0
    Binding {
      target: Launcher
      property: "geometry"
      value: win.screen ? {
        monitor: win.screen.name, search: Theme.launcher.searchHeight,
        x: win.place ? win.place.x : Math.round((win.screen.width - win.applied.width) / 2),
        y: win.place ? win.place.y : win.centreTop,
        width: win.applied.width, height: win.applied.height,
        screen: { x: win.screen.x, y: win.screen.y, width: win.screen.width, height: win.screen.height }
      } : null
    }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "nagi-launcher"
    WlrLayershell.keyboardFocus: Launcher.dragging ? WlrKeyboardFocus.None : WlrKeyboardFocus.Exclusive
    color: "transparent"

    // the size never changes inside a binding chain (a theme reload): set on the next turn
    readonly property size wanted: Qt.size(Theme.launcher.width, Theme.launcher.height)
    property size applied: Qt.size(Theme.launcher.width, Theme.launcher.height)
    onWantedChanged: Qt.callLater(() => win.applied = win.wanted)
    implicitWidth: applied.width
    implicitHeight: applied.height

    readonly property real dpr: devicePixelRatio > 0 ? devicePixelRatio : 1
    function px(v) { return Math.round(v * dpr) / dpr }

    readonly property bool akane: Theme.layout.launcher === "akane"
    readonly property real edge: Settings.surfaceBorders ? Theme.launcher.border : 0

    // the grab starts a moment after the window shows, and again after a drag that came
    // back (made again at once, Hyprland clears it as a click outside)
    property bool grabbing: false
    Timer {
      id: grabTimer
      running: win.visible
      interval: 50
      onTriggered: win.grabbing = true
    }
    HyprlandFocusGrab {
      active: win.grabbing
      windows: [win]
      onCleared: if (!Launcher.dragging) Launcher.close("click outside")
    }

    // keys of both fields; true: handled
    function key(event) {
      const ctrl = (event.modifiers & Qt.ControlModifier) !== 0
      const alt = (event.modifiers & Qt.AltModifier) !== 0
      const shift = (event.modifiers & Qt.ShiftModifier) !== 0
      const meta = (event.modifiers & Qt.MetaModifier) !== 0
      // recording a hotkey: every key is the answer (Esc cancels)
      if (Launcher.recording) {
        Launcher.recordKey(ctrl, alt, meta, shift, event.key)
        return true
      }
      const panel = Launcher.panelOpen
      const field = panel ? actions.field : input
      const enter = event.key === Qt.Key_Return || event.key === Qt.Key_Enter
      const letter = (event.key >= Qt.Key_A && event.key <= Qt.Key_Z) || (event.key >= Qt.Key_0 && event.key <= Qt.Key_9)
        ? String.fromCharCode(event.key) : enter ? "return" : ""
      const shortcut = (ctrl || alt) && letter !== "" && Launcher.editing === ""
        ? Launcher.shortcutIndex(ctrl, shift, alt, letter) : -1
      const grid = Launcher.mode === "grid" && !panel
      if (ctrl && !shift && event.key === Qt.Key_K) {
        Launcher.togglePanel()
      } else if (ctrl && !shift && event.key === Qt.Key_Z && Launcher.undo !== null) {
        Launcher.undoLast()
      } else if (Launcher.configuring && !panel && input.text === "" && Launcher.editing === ""
                 && (event.key === Qt.Key_Left || event.key === Qt.Key_Right)) {
        Launcher.configStep(event.key === Qt.Key_Left ? -1 : 1)
      } else if (event.key === Qt.Key_Up || event.key === Qt.Key_Down) {
        const d = event.key === Qt.Key_Up ? -1 : 1
        if (panel) Launcher.panelMove(d)
        else if (grid) Launcher.gridMove(d * Launcher.columns)
        else Launcher.move(d)
      } else if (grid && input.text === "" && (event.key === Qt.Key_Left || event.key === Qt.Key_Right)) {
        Launcher.gridMove(event.key === Qt.Key_Left ? -1 : 1)
      } else if (shortcut >= 0 && !(event.key === Qt.Key_C && field.selectedText !== "")) {
        Launcher.act(shortcut)
      } else if (enter) {
        if (ctrl || alt) return true
        if (!panel) Launcher.activate()
        else if (Launcher.panelActions[Launcher.panelSelected]) Launcher.act(Launcher.panelActions[Launcher.panelSelected].index)
      } else if (event.key === Qt.Key_Escape) {
        if (panel) Launcher.closePanel()
        else Launcher.pressEscape()
      } else if (panel) {
        return false
      } else if (event.key === Qt.Key_Backspace && input.text === "" && Launcher.depth > 0 && Launcher.editing === "") {
        Launcher.back()
      } else if (!ctrl && !alt && !shift && (event.key === Qt.Key_Tab
                 || (event.key === Qt.Key_Right && input.cursorPosition === input.text.length && input.selectedText === ""))
                 && Launcher.enter()) {
        return true
      } else if (event.key === Qt.Key_Tab || event.key === Qt.Key_Backtab) {
        Launcher.cycleFilter(event.key === Qt.Key_Backtab || shift ? -1 : 1)
      } else {
        return false
      }
      return true
    }

    function reveal() {
      if (body.item && body.item.reveal) body.item.reveal()
    }

    function focusField() {
      if (Launcher.panelOpen) actions.field.forceActiveFocus()
      else input.forceActiveFocus()
    }

    Connections {
      target: Launcher
      function onReveal() { Qt.callLater(win.reveal) }
      function onQueryChanged() { if (Launcher.editing === "" && input.text !== Launcher.query) input.text = Launcher.query }
      // the search field is the editor of a text row: its value in, then the search back
      function onEditingChanged() { input.text = Launcher.editing !== "" ? Launcher.editText : Launcher.query }
      function onPanelOpenChanged() {
        if (Launcher.panelOpen) actions.field.text = ""
        Qt.callLater(win.focusField)
      }
      function onDraggingChanged() {
        if (Launcher.dragging) {
          win.grabbing = false
          return
        }
        grabTimer.interval = Theme.motion.launcherRegrab
        grabTimer.restart()
        Qt.callLater(win.focusField)
      }
    }

    Component.onCompleted: {
      input.text = Launcher.query
      input.forceActiveFocus()
      Qt.callLater(win.reveal)
    }

    Binding {
      target: Launcher
      property: "focused"
      value: input.activeFocus || actions.field.activeFocus
    }

    Rectangle {
      id: card
      anchors.fill: parent
      color: Theme.color.bgAlt
      radius: Theme.radius.panel
      border.width: win.edge
      border.color: Theme.color.border

      // until its first frames are on screen (Launcher.timing)
      Connections {
        target: card.Window.window
        enabled: Launcher.timing.content === 0
        function onFrameSwapped() { Launcher.frameShown() }
      }

      // where a drag out is: back over the launcher, it stays open
      DropArea {
        anchors.fill: parent
        onEntered: drag => {
          Launcher.dragInside = true
          drag.accepted = true
        }
        onExited: Launcher.dragInside = false
        onDropped: drop => drop.accepted = false
      }

      // -------------------------------------------------------- search
      Item {
        id: searchRow
        x: win.edge
        y: win.edge
        width: card.width - 2 * win.edge
        height: Theme.launcher.searchHeight - win.edge

        Row {
          id: lead
          x: Theme.launcher.paddingX
          anchors.verticalCenter: parent.verticalCenter
          spacing: Theme.launcher.searchGap

          // the kanji is decoration: a stamp-red square (akane)
          Rectangle {
            visible: win.akane
            anchors.verticalCenter: parent.verticalCenter
            width: Theme.launcher.markSize
            height: Theme.launcher.markSize
            color: Theme.color.active

            Label {
              anchors.centerIn: parent
              text: "凪"
              font.family: Theme.font.display
              font.weight: Theme.font.displayWeight
              font.pixelSize: Theme.launcher.markGlyph
              color: Theme.color.activeFg
            }
          }

          Item {
            visible: Launcher.depth > 0
            anchors.verticalCenter: parent.verticalCenter
            width: Theme.launcher.backSize
            height: Theme.launcher.backSize

            Icon {
              anchors.centerIn: parent
              name: "arrow-left"
              color: backArea.containsMouse ? Theme.color.fgStrong : Theme.color.fgMuted
            }

            MouseArea {
              id: backArea
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              onClicked: Launcher.back()
            }
          }
        }

        LauncherField {
          id: input
          x: lead.width > 0 ? lead.x + lead.width + Theme.launcher.searchGap : Theme.launcher.paddingX
          width: searchRow.width - x - (filter.visible ? filter.width + Theme.launcher.searchGap : 0) - Theme.launcher.paddingX
          height: searchRow.height
          placeholder: Launcher.placeholder
          onTextChanged: Launcher.type(text)
          Keys.onPressed: event => event.accepted = win.key(event)
        }

        // the command's filter: a click (or Tab) goes to the next one
        Rectangle {
          id: filter
          visible: Launcher.filters.length > 0
          anchors.right: parent.right
          anchors.rightMargin: Theme.launcher.paddingX
          anchors.verticalCenter: parent.verticalCenter
          width: filterRow.width + 2 * Theme.launcher.filterPaddingX
          height: Theme.launcher.filterHeight
          color: "transparent"
          border.width: Theme.launcher.border
          border.color: Theme.color.border

          Row {
            id: filterRow
            anchors.centerIn: parent
            spacing: Theme.space.xs

            Icon {
              anchors.verticalCenter: parent.verticalCenter
              name: "filter"
              color: Theme.color.fgMuted
            }

            Label {
              anchors.verticalCenter: parent.verticalCenter
              text: Launcher.filterTitle
              textFormat: Text.PlainText
              font.pixelSize: Theme.launcher.footerTextSize
              color: Theme.color.fgStrong
            }
          }

          MouseArea {
            anchors.fill: parent
            cursorShape: Qt.PointingHandCursor
            onClicked: Launcher.cycleFilter(1)
          }
        }
      }

      Rectangle {
        id: searchLine
        x: win.edge
        y: Theme.launcher.searchHeight - Theme.launcher.border
        width: card.width - 2 * win.edge
        height: Theme.launcher.border
        color: Theme.color.line
      }

      // -------------------------------------------------------- body
      // each command's view is its own Loader: a new command builds a new one
      Loader {
        id: body
        x: win.edge
        anchors.top: searchLine.bottom
        anchors.bottom: footer.top
        width: card.width - 2 * win.edge
        opacity: Launcher.panelOpen ? Theme.launcher.dimOpacity : 1
        readonly property string view: Launcher.top.kind + ":" + Launcher.top.key + ":" + Launcher.mode
        onViewChanged: {
          active = false
          active = true
        }
        sourceComponent: Launcher.configuring ? configView
                       : Launcher.mode === "grid" ? gridView
                       : Launcher.mode === "detail" ? detailView
                       : Launcher.showDetail ? splitView : listView
      }

      Component {
        id: listView
        LauncherList {}
      }

      Component {
        id: configView
        LauncherConfigure {}
      }

      Component {
        id: splitView
        Item {
          function reveal() { split.reveal() }
          LauncherList {
            id: split
            width: Theme.launcher.detailListWidth
            height: parent.height
          }
          Rectangle {
            x: Theme.launcher.detailListWidth
            width: Theme.launcher.border
            height: parent.height
            color: Theme.color.line
          }
          LauncherDetail {
            x: Theme.launcher.detailListWidth + Theme.launcher.border
            width: parent.width - x
            height: parent.height
            detail: Launcher.current ? Launcher.current.detail : null
          }
        }
      }

      Component {
        id: gridView
        LauncherGrid {}
      }

      Component {
        id: detailView
        LauncherDetail {
          detail: Launcher.detailView
        }
      }

      // what the body says when it has nothing to list
      Label {
        anchors.horizontalCenter: body.horizontalCenter
        anchors.top: body.top
        anchors.topMargin: Theme.launcher.rowHeight
        width: body.width - 4 * Theme.launcher.paddingX
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        visible: text !== ""
        text: Launcher.error !== "" ? Launcher.error
            : Launcher.pending ? "Searching…"
            : Launcher.command !== null && Launcher.command.search === "backend" && Launcher.items.length === 0
              && Launcher.query.trim().length < Launcher.command.minQuery ? "Type to search"
            : Launcher.mode === "detail" ? (Launcher.detailView === null ? "Nothing to show" : "")
            : Launcher.configuring ? (Launcher.items.length === 0 ? "No options" : "")
            : Launcher.items.length === 0 ? (Launcher.searching ? "No results" : "Nothing here") : ""
        textFormat: Text.PlainText
        font.pixelSize: Theme.launcher.noticeSize
        color: Launcher.error !== "" ? Theme.color.warning : Theme.color.off
      }

      // a click beside the panel closes it
      MouseArea {
        anchors.fill: body
        enabled: Launcher.panelOpen
        onClicked: Launcher.closePanel()
      }

      // -------------------------------------------------------- footer
      Item {
        id: footer
        x: win.edge
        y: card.height - win.edge - height
        width: card.width - 2 * win.edge
        height: Theme.launcher.footerHeight

        Rectangle {
          width: parent.width
          height: Theme.launcher.border
          color: Theme.color.line
        }

        Row {
          x: Theme.launcher.footerPaddingLeft
          anchors.verticalCenter: parent.verticalCenter
          spacing: Theme.launcher.footerIconGap

          Item {
            anchors.verticalCenter: parent.verticalCenter
            width: Theme.launcher.footerTile
            height: Theme.launcher.footerTile

            LauncherIcon {
              anchors.fill: parent
              visible: Launcher.whereIcon !== null
              icon: Launcher.whereIcon
              size: Theme.launcher.footerTile
              radius: Theme.launcher.footerTileRadius
              glyph: Theme.launcher.footerGlyph
            }

            // akane: the kanji in a square, as the icons
            TileIcon {
              anchors.fill: parent
              visible: Launcher.whereIcon === null && win.akane
              icon: "mark:凪"
              size: Theme.launcher.footerTile
              radius: Theme.launcher.footerTileRadius
              glyph: Theme.launcher.footerGlyph
            }

            Label {
              anchors.centerIn: parent
              visible: Launcher.whereIcon === null && !win.akane
              text: "凪"
              font.family: Theme.font.display
              font.weight: Theme.font.displayWeight
              font.pixelSize: Theme.launcher.keySize
              color: Theme.color.fgSubtle
            }
          }

          Label {
            id: noticeLabel
            anchors.verticalCenter: parent.verticalCenter
            text: Launcher.notice || Launcher.where
            textFormat: Text.PlainText
            font.pixelSize: Theme.launcher.footerTextSize
            color: Launcher.notice ? Theme.color.fgStrong : Theme.color.fgSubtle

            // "Moved to trash · Undo": a click on the notice undoes it
            MouseArea {
              anchors.fill: parent
              enabled: Launcher.undo !== null
              cursorShape: Qt.PointingHandCursor
              onClicked: Launcher.undoLast()
            }
          }

          KeyCaps {
            anchors.verticalCenter: parent.verticalCenter
            visible: Launcher.undo !== null
            keys: ["Ctrl", "Z"]
          }
        }

        Row {
          anchors.right: parent.right
          anchors.rightMargin: Theme.launcher.footerPaddingRight
          anchors.verticalCenter: parent.verticalCenter
          visible: Launcher.editing !== "" || Launcher.current !== null || (Launcher.currentConfig !== null && Launcher.primaryLabel !== "")
          spacing: Theme.launcher.footerGap

          Item {
            anchors.verticalCenter: parent.verticalCenter
            width: primary.width
            height: primary.height

            Row {
              id: primary
              spacing: Theme.launcher.footerKeyGap

              Label {
                anchors.verticalCenter: parent.verticalCenter
                text: Launcher.primaryLabel
                textFormat: Text.PlainText
                font.pixelSize: Theme.launcher.footerTextSize
                color: Theme.color.fgMuted
              }

              KeyCap {
                text: "↵"
              }
            }

            MouseArea {
              anchors.fill: parent
              cursorShape: Qt.PointingHandCursor
              onClicked: {
                Launcher.closePanel()
                Launcher.activate()
              }
            }
          }

          Rectangle {
            visible: !Launcher.configuring
            anchors.verticalCenter: parent.verticalCenter
            width: Theme.launcher.border
            height: Theme.launcher.dividerHeight
            color: Theme.color.border
          }

          Item {
            visible: !Launcher.configuring
            anchors.verticalCenter: parent.verticalCenter
            width: more.width
            height: more.height

            Row {
              id: more
              spacing: Theme.launcher.footerKeyGap

              Label {
                anchors.verticalCenter: parent.verticalCenter
                text: "Actions"
                font.pixelSize: Theme.launcher.footerTextSize
                color: Launcher.panelOpen ? Theme.color.fgStrong : Theme.color.fgMuted
              }

              KeyCaps {
                anchors.verticalCenter: parent.verticalCenter
                keys: ["Ctrl", "K"]
              }
            }

            MouseArea {
              anchors.fill: parent
              cursorShape: Qt.PointingHandCursor
              onClicked: Launcher.togglePanel()
            }
          }
        }
      }

      // -------------------------------------------------------- action panel
      LauncherActions {
        id: actions
        visible: Launcher.panelOpen
        x: win.px(card.width - win.edge - Theme.launcher.panelRight - width)
        y: win.px(footer.y - Theme.launcher.panelBottom - height)
        onKeyPressed: event => event.accepted = win.key(event)
      }
    }
  }
}
