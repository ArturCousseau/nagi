pragma Singleton
import QtQuick
import Quickshell
import qs
import qs.services
import "js/layout.js" as L

// The overview's state (`nagi overview …`; the view is shell/overview/OverviewWindow): open
// or not, the workspace strip, the current workspace's windows (minimized ones that came
// from it included, marked), their layout (js/layout.js, in the area the view gives) and
// the selected window. The selection follows the focused window until a key or command
// moves it (and again after a workspace switch). Moving a window is Windows.move (silent),
// switching workspace Windows.goTo: the overview stays open. Log lines start with "overview:".
Singleton {
  id: root

  property bool open: false
  readonly property var strip: Windows.strip
  readonly property var windows: Windows.onWorkspace(Windows.currentTarget)
  // the windows' addresses; replaced only when they change, so the view keeps its captures
  property var items: []
  // the windows' area in the view (logical px): set by the view
  property var area: ({ width: 0, height: 0 })
  readonly property var layout: L.layout(root.windows, root.area, Theme.overview.windowGap,
                                         Theme.alttab.labelGap + Theme.alttab.labelHeight)
  property string selected: ""
  readonly property int index: root.items.indexOf(root.selected)
  property bool _follow: true
  // the addresses in reading order, as last seen with the selected window among them
  property var _order: []

  onWindowsChanged: {
    const next = root.windows.map(w => w.address)
    if (next.join(" ") !== root.items.join(" ")) root.items = next
    root._fix()
  }
  onLayoutChanged: root._remember()
  onSelectedChanged: root._remember()

  Connections {
    target: Windows
    enabled: root.open
    function onActiveAddressChanged() { root._fix() }
    function onCurrentTargetChanged() {
      root._follow = true
      root._order = []
      root._fix()
    }
  }

  // computed here, not read from `layout`: its binding may not have caught up with `windows`.
  // Kept as it was while the selected window is missing: _fix needs where it stood
  function _remember() {
    const list = root.windows
    if (!list.some(w => w.address === root.selected)) return
    const rects = L.layout(list, root.area, Theme.overview.windowGap,
                           Theme.alttab.labelGap + Theme.alttab.labelHeight).rects
    const seq = rects.length > 0 ? L.sequence(rects) : L.byPosition(list)
    root._order = seq.map(i => list[i].address)
  }

  // keep the selection on a window of the list: the focused one while following; when the
  // selected one left, its neighbour (L.heir); else the first in reading order
  function _fix() {
    if (!root.open) return
    const list = root.windows
    const active = Windows.activeAddress
    if (root._follow && list.some(w => w.address === active)) {
      root.selected = active
      return
    }
    if (list.some(w => w.address === root.selected)) {
      root._remember()
      return
    }
    const next = L.heir(root._order, root.selected, list.map(w => w.address))
    root.selected = next !== "" ? next : list.length > 0 ? list[L.byPosition(list)[0]].address : ""
  }

  // action: open | close | toggle | select <left|right|up|down|next|prev|address> | commit |
  // workspace <ws> | move <ws> (the selected window) | close-window. <ws>: an id, name:<name>,
  // new, or next / prev along the strip. "" on success, else an error
  function command(action: string, arg: string): string {
    switch (action) {
    case "toggle": return root.command(root.open ? "close" : "open", "")
    case "open": {
      if (root.open) return ""
      AltTab.cancel()
      Windows.refresh()
      root._follow = true
      root._order = []
      root.open = true
      root._fix()
      console.info("overview: open, workspace " + Windows.currentTarget + ", " + root.windows.length + " windows, strip "
                   + root.strip.map(w => w.isNew ? "+" + w.label : w.label).join(" "))
      return ""
    }
    case "close":
      root.close()
      return ""
    }
    if (!root.open) return "the overview is not open"
    switch (action) {
    case "select": return root._select(arg)
    case "commit":
      if (root.selected === "") return "no window selected"
      return root.pick(root.selected)
    case "workspace": {
      const t = root._stripTarget(arg)
      if (t.error) return t.error
      console.info("overview: workspace " + t.target)
      return Windows.goTo(t.target)
    }
    case "move": {
      if (root.selected === "") return "no window selected"
      return root.moveWindow(root.selected, arg)
    }
    case "close-window":
      if (root.selected === "") return "no window selected"
      console.info("overview: close window " + root.selected)
      // the focus Hyprland gives next must not take the selection from the neighbour
      root._follow = false
      return Windows.close(root.selected)
    }
    return "unknown action '" + action + "' (open, close, toggle, select, commit, workspace, move or close-window)"
  }

  function close() {
    if (!root.open) return
    root.open = false
    console.info("overview: close")
  }

  function _select(arg) {
    if (["left", "right", "up", "down", "next", "prev"].indexOf(arg) !== -1) {
      const i = L.neighbour(root.layout.rects, root.index, arg)
      if (i < 0) return "no window"
      root._follow = false
      root.selected = root.windows[i].address
      return ""
    }
    if (!root.windows.some(w => w.address === arg)) return "no window " + arg + " here"
    root._follow = false
    root.selected = arg
    return ""
  }

  // next / prev: the strip's neighbour of the current workspace (the "new" one included)
  function _stripTarget(arg) {
    if (arg !== "next" && arg !== "prev") return { target: arg, error: "" }
    const at = root.strip.findIndex(w => w.current)
    const i = at + (arg === "next" ? 1 : -1)
    if (at < 0 || i < 0 || i >= root.strip.length) return { target: "", error: "no workspace there" }
    return { target: root.strip[i].isNew ? "new" : root.strip[i].target, error: "" }
  }

  // a window dragged onto the strip, or the selected one by keys: moved there, silently
  function moveWindow(address: string, workspace: string): string {
    const t = root._stripTarget(workspace)
    if (t.error) return t.error
    if (t.target === Windows.currentTarget) return "already on workspace " + t.target
    console.info("overview: move " + address + " to " + t.target)
    if (address === root.selected) root._follow = false
    return Windows.move(address, t.target)
  }

  // the window clicked in the view: close, then (once the layer is gone) focus or restore it
  function pick(address: string): string {
    root.close()
    return Windows.activateAfterLayer("nagi-overview", address)
  }

  function json(): string {
    return JSON.stringify({ open: root.open, workspace: Windows.currentTarget, selected: root.selected,
                            windows: root.items, strip: root.strip, area: root.area })
  }
}
