import QtQuick
import qs.launcher
import "js/shortcuts.js" as Table

// "Add app…"'s list (ListPicker), in Settings > Shortcuts: the apps the launcher lists that have no
// key yet, with their icons.
ListPicker {
  id: root

  property var taken: ({})

  placeholder: "Search apps…"
  empty: "No app found"
  entries: Table.pickable(Launcher.appEntries, taken, text).map(a => ({ title: a.name, icon: a.icon, id: a.id }))
}
