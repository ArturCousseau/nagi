import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.services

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
  minimumSize: Qt.size(Math.min(Theme.settings.minWidth, implicitWidth), Math.min(Theme.settings.minHeight, implicitHeight))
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
