pragma Singleton
import Quickshell
import qs
import "../windows/js/workspaces.js" as S

// A workspace's label (settings.json workspaces: kanji, its number or the user's own text),
// for the workspaces applet, its panel, alt-tab and the overview's strip.
Singleton {
  function label(id: int, name: string): string {
    return S.label(id, name, Settings.workspaces.labelOptions)
  }

  // the `list` layout's workspaces (windows/js/workspaces.js)
  function listed(workspaces: var, shown: int): var {
    return S.listed(workspaces, shown, Settings.workspaces.ids)
  }
}
