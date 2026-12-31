import QtQuick
import Quickshell.Io
import "js/xkb.js" as Xkb

// "Add layout…"'s list (ListPicker): every layout and variant XKB has (`nagi keyboard available
// --json`), without the ones in use, its code at the right.
ListPicker {
  id: root

  property var pairs: []
  property var all: []

  placeholder: "Search layouts…"
  empty: "No layout found"
  ready: false
  entries: Xkb.search(all, text, pairs).map(l => ({ title: l.name, note: l.layout + (l.variant ? " " + l.variant : ""), layout: l.layout, variant: l.variant }))

  Process {
    running: true
    command: [SettingsState.nagi, "keyboard", "available", "--json"]
    stdout: StdioCollector { id: out }
    onExited: {
      try { root.all = JSON.parse(out.text) } catch (e) { console.warn("settings: no layouts from `nagi keyboard available`") }
      root.ready = true
    }
  }
}
