import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.components
import qs.services
import "js/nav.js" as Nav

// The settings window (`nagi settings open [page]`): an ordinary toplevel, so it shows in
// alt-tab and the dock and can be moved and resized. One at a time: shell.qml loads it
// while SettingsState.open; a second `open` brings it to the workspace
// in view and focuses it (its address comes from hyprctl).
// Left the sidebar (Sidebar), right the page (PageView), color.bgAlt.
// Keys: ↑↓ on the sidebar change the page, Tab goes into the page (and on through its
// controls), Esc goes back (a sub-page → its parent, the page → the sidebar, the sidebar →
// closes), Ctrl+F searches every page.
FloatingWindow {
  id: win

  title: "Settings"
  color: Theme.color.bg
  // the size it opens at: settings.width × height, less where the monitor has no room for it
  // (SettingsState.command measures it, once: a resize by hand stays)
  implicitWidth: SettingsState.windowSize.width
  implicitHeight: SettingsState.windowSize.height
  // the smallest it goes; a smaller monitor lowers it (_fit), never back up while it is open
  property size _room: Qt.size(implicitWidth, implicitHeight)
  minimumSize: Qt.size(Math.min(Theme.settings.minWidth, _room.width), Math.min(Theme.settings.minHeight, _room.height))
  visible: true

  // where SelectBox puts its menu, above everything (QsWindow.window.overlay)
  readonly property Item overlay: overlayItem

  // closed by the compositor (killactive, the dock's Close): the state follows
  onVisibleChanged: if (!visible) SettingsState.open = false

  Connections {
    target: SettingsState
    function onRaiseCountChanged() {
      win.raise()
    }
  }

  // bring the window here and focus it: find its address among Hyprland's clients (this
  // process, this title)
  function raise() {
    clientsProc.running = true
  }

  Process {
    id: clientsProc
    command: ["hyprctl", "-j", "clients"]
    stdout: StdioCollector { id: clientsOut }
    onExited: code => {
      let list = []
      try { list = JSON.parse(clientsOut.text) } catch (e) {}
      const c = list.find(c => c.pid === Quickshell.processId && c.title === win.title)
      if (!c) {
        console.warn("settings: own window not found among the clients")
        return
      }
      const err = Windows.bring(c.address)
      if (err) console.warn("settings: " + err)
    }
  }

  // ---- its monitor changed (scale, size, position, another one): back inside the free area.
  // A window that fits keeps its size and place; it never grows back.
  readonly property string _monitor: screen ? [screen.name, screen.x, screen.y, screen.width, screen.height].join(" ") : ""
  on_MonitorChanged: _refit()
  Connections {
    target: ScaleWatch
    function onScalesChanged() {
      win._refit()
    }
  }

  property string _seen: ""
  property int _tries: 0
  function _refit() {
    win._seen = ""
    win._tries = 0
    fitTimer.restart()
  }
  // two equal readings first: the bar is mapped again after a scale change (ScaleFix; no
  // reserved room meanwhile), and a window being dragged to another monitor is left alone
  Timer {
    id: fitTimer
    interval: 400
    onTriggered: fitProc.running = true
  }
  Process {
    id: fitProc
    command: ["hyprctl", "-j", "--batch", "monitors ; clients"]
    stdout: StdioCollector { id: fitOut }
    onExited: win._fit(fitOut.text)
  }
  function _fit(text) {
    let monitors = [], clients = []
    try {
      [monitors, clients] = JSON.parse("[" + text.trim().replace(/\]\s*\[/, "],[") + "]")
    } catch (e) {
      console.warn("settings: monitors not read")
      return
    }
    const c = clients.find(c => c.pid === Quickshell.processId && c.title === win.title)
    const m = c ? monitors.find(m => m.id === c.monitor) : null
    if (!m || win._tries++ > 20) return
    const seen = JSON.stringify([c.at, c.size, m.x, m.y, m.width, m.height, m.scale, m.reserved])
    if (seen !== win._seen) {
      win._seen = seen
      fitTimer.restart()
      return
    }
    const r = Nav.refit(c, m, Theme.size.bar, Theme.settings.screenMargin)
    if (!r) return
    if (r.width < win.minimumSize.width || r.height < win.minimumSize.height) {
      // the compositor has to know the new minimum before the resize
      win._room = Qt.size(Math.min(win._room.width, r.width), Math.min(win._room.height, r.height))
      fitTimer.restart()
      return
    }
    console.info("settings: " + m.name + " changed: window to " + r.width + "×" + r.height + " at " + r.x + "," + r.y)
    Windows.place(c.address, r)
  }

  FocusScope {
    id: content
    anchors.fill: parent
    focus: true

    Shortcut {
      sequences: [StandardKey.Find]
      onActivated: sidebar.startSearch()
    }

    Sidebar {
      id: sidebar
      width: Theme.settings.sidebarWidth
      height: parent.height
      focus: true
      onEnterPage: page.enter()
      onCloseRequested: SettingsState.open = false
    }

    PageView {
      id: page
      x: sidebar.width
      width: parent.width - sidebar.width
      height: parent.height
      onLeave: sidebar.forceActiveFocus()
    }

    // the select menu (SelectBox) opens above everything
    Item {
      id: overlayItem
      anchors.fill: parent
      z: 100
    }
  }

  Component.onCompleted: console.info("settings: window " + win.implicitWidth + "×" + win.implicitHeight)
}
