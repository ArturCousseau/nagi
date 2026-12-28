pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import qs
import qs.services
import "js/arrange.js" as L
import "js/switcher.js" as K

// The overview's state (`nagi overview …`; the view is shell/overview/OverviewWindow): open
// or not, the workspace strip, the workspace it shows (`target`: the current one, or the one
// SUPER + Tab stepped to) with its windows where they are on their monitor (js/arrange.js, from
// Arrangement; the ones that can't be seen there in a row of their own), and the selected
// window. The selection follows the focused window until a key or command moves it (and again
// after a workspace switch). Moving a window is Windows.move (silent), switching workspace
// Windows.goTo: the overview stays open. Log lines start with "overview:".
// The keys (default/hypr/switcher.lua) come as events on Hyprland's socket, in the order they
// were made. next / prev opens it, and once open steps to the next workspace, without Hyprland
// going there; `release` (the modifier let go) after a step closes and goes there. The keys that
// select, swap and resize end that: then letting go leaves it open. Repeats: as in AltTab.
Singleton {
  id: root

  property bool open: false
  readonly property var strip: Windows.strip
  // the workspace stepped to; "" = the current one
  property string stepped: ""
  readonly property string target: root.stepped !== "" ? root.stepped : Windows.currentTarget
  // letting the modifier go commits the step
  property bool _goes: false

  readonly property var windows: Windows.onWorkspace(root.target)
  // the windows' addresses; replaced only when they change
  property var items: []

  // ------------------------------------------------------------ where they are

  // the monitor of the workspace shown, logical: { x, y, width, height, name }
  readonly property var monitor: {
    const entry = root.strip.find(e => e.target === root.target)
    const name = entry ? entry.monitor : ""
    return Arrangement.monitor(name || (Hyprland.focusedMonitor ? Hyprland.focusedMonitor.name : ""))
  }
  // Hyprland's report; until it comes, what Quickshell knows
  readonly property var rows: {
    const out = {}
    for (const w of root.windows) {
      const t = Arrangement.rows[w.address] ? null : Windows.toplevel(w.address)
      const r = Arrangement.rows[w.address] || (t ? L.fromIpc(w.address, t.ipc, t.monitor) : null)
      if (r) out[w.address] = root.preview && root.preview.address === w.address ? Object.assign({}, r, root.preview.rect) : r
    }
    return out
  }
  // a floating window while it is dragged: { address, rect }, drawn there; Hyprland hears of it at the end
  property var preview: null
  readonly property var plan: L.arrange(root.windows, root.rows, root.monitor)
  readonly property var edges: L.edges(root.plan.shown)

  // the windows' area in the view (logical px of its screen): set by the view
  property var area: ({ x: 0, y: 0, width: 0, height: 0 })
  readonly property real _asideRoom: root.plan.aside.length > 0 ? Theme.overview.asideHeight + Theme.overview.asideLabel + Theme.overview.asideGap : 0
  readonly property var stage: L.stage({ width: root.area.width, height: root.area.height - root._asideRoom }, root.monitor)
  // address → { x, y, width, height (in the area), z, floating, aside ("" or why) }
  readonly property var placed: {
    const out = {}
    if (!root.monitor || root.stage.k <= 0) return out
    root.plan.shown.forEach((r, i) => {
      out[r.address] = Object.assign(L.toStage(r, root.stage, root.monitor), { z: i, floating: r.floating, aside: "" })
    })
    const cells = L.asideRects(root.plan.aside.length, root.area.width, root.area.height - Theme.overview.asideHeight - Theme.overview.asideLabel,
                               { width: Theme.overview.asideWidth, height: Theme.overview.asideHeight, gap: Theme.overview.asideSpacing })
    root.plan.aside.forEach((a, i) => { out[a.address] = Object.assign(cells[i], { z: 0, floating: false, aside: a.why }) })
    return out
  }

  // ------------------------------------------------------------ the selection

  property string selected: ""
  property bool _follow: true
  // the addresses in reading order, as last seen with the selected window among them
  property var _order: []

  onWindowsChanged: {
    const next = root.windows.map(w => w.address)
    // the ones that stay keep their place, so their cells and pictures stay
    const kept = root.items.filter(a => next.indexOf(a) !== -1)
    const all = kept.concat(next.filter(a => kept.indexOf(a) === -1))
    if (all.join(" ") !== root.items.join(" ")) root.items = all
    root._fix()
  }
  onPlacedChanged: root._remember()
  onSelectedChanged: root._remember()

  Connections {
    target: Windows
    enabled: root.open
    function onActiveAddressChanged() { root._fix() }
    function onCurrentTargetChanged() {
      if (Arrangement.settling()) elsewhere.restart()
      else root._switched()
    }
  }

  // Hyprland is on another workspace: that one is shown
  property string _home: ""
  function _switched() {
    if (!root.open || Windows.currentTarget === root._home) return
    root._home = Windows.currentTarget
    root._goes = false
    root._step = null
    root._show("")
  }
  Timer {
    id: elsewhere
    interval: 200
    onTriggered: root._switched()
  }

  // show a workspace ("" the current one) without going there
  function _show(target) {
    root._follow = true
    root._order = []
    root.preview = null
    root.stepped = target === Windows.currentTarget ? "" : target
    root._fix()
  }

  function _rects() {
    return root.items.map(a => root.placed[a] || null)
  }

  // kept as it was while the selected window is missing: _fix needs where it stood
  function _remember() {
    if (!root.open || !root.windows.some(w => w.address === root.selected)) return
    root._order = L.sequence(root._rects()).map(i => root.items[i])
  }

  // keep the selection on a window of the list: the focused one while following (on a workspace
  // that isn't the current one, its last focused); when the selected one left, its neighbour
  // (L.heir); else the last focused
  function _fix() {
    if (!root.open) return
    const list = root.windows
    const active = Windows.activeAddress
    if (root._follow && list.some(w => w.address === active)) {
      root.selected = active
      return
    }
    if (list.some(w => w.address === root.selected)) return
    const next = L.heir(root._order, root.selected, list.map(w => w.address))
    const seen = list.find(w => !w.minimized) || list[0]
    root.selected = next !== "" ? next : seen ? seen.address : ""
  }

  // ------------------------------------------------------------ the keys

  // the repeat not drawn yet: { serial, from, goes }, or null
  property var _step: null
  readonly property Drawn timing: Drawn {}

  // from the view: a frame made at `serial` went out
  function drawn(serial) {
    root.timing.drawn(serial)
    if (root._step && serial >= root._step.serial) root._step = null
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name !== "custom") return
      const e = K.parse(event.data)
      if (!e || e.view !== "overview") return
      const refused = root._key(e.action, e.arg)
      if (refused !== "") root._say(refused)
    }
  }

  function _key(action, arg) {
    switch (action) {
    case "repeat": {
      if (!root.open || root._step || root.timing.seen < root.timing.serial) return ""
      const step = { from: root.stepped, goes: root._goes }
      if (root._advance(arg === "prev")) root._step = Object.assign(step, { serial: root.timing.serial })
      return ""
    }
    case "up":
      root._takeBack()
      return ""
    case "release":
      root._takeBack()
      return root.command("release", "")
    }
    return root.command(action, arg)
  }

  function _takeBack() {
    const s = root._step
    if (!s) return
    root._step = null
    root._show(s.from)
    root._goes = s.goes
  }

  // the view saw the modifier go up: as AltTab.altUp
  function modifierUp() {
    if (root.open && root._goes) letGo.restart()
  }
  Timer {
    id: letGo
    interval: Theme.motion.layerCloseWait
    onTriggered: root._key("release", "")
  }

  // the next workspace of the strip, shown at once; false when there is no other
  function _advance(back) {
    const next = K.advance(root.strip, root.target, back)
    if (next === "" || next === root.target) return false
    root.timing.asked("step", Date.now())
    root._show(next)
    root._goes = true
    console.info("overview: show workspace " + next)
    return true
  }

  // ------------------------------------------------------------ what was refused

  // why the last thing asked wasn't done, at the foot for a while
  property string notice: ""
  function _say(why) {
    root.notice = why
    console.info("overview: " + why)
    noticeOff.restart()
  }
  Timer {
    id: noticeOff
    interval: Theme.motion.overviewNotice
    onTriggered: root.notice = ""
  }
  Connections {
    target: Arrangement
    function onRefused(why) { root._say(why) }
  }

  // ------------------------------------------------------------ commands

  // "" on success, else an error (docs/agents/windows.md). <ws>: an id, name:<name>,
  // new, or next / prev along the strip
  function command(action: string, arg: string): string {
    switch (action) {
    case "toggle": return root.command(root.open ? "close" : "open", "")
    case "open": return root.open ? "" : root._open()
    case "next":
    case "prev":
      if (!root.open) return root._open()
      root._advance(action === "prev")
      return ""
    case "release": {
      letGo.stop()
      if (!root.open || !root._goes) return ""
      const to = root.stepped
      root.close()
      return to === "" ? "" : Windows.goToAfterLayer("nagi-overview", to)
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
      root._goes = false
      if (t.target === Windows.currentTarget) {
        root._show("")
        return ""
      }
      return Windows.goTo(t.target)
    }
    case "move": {
      if (root.selected === "") return "no window selected"
      return root.moveWindow(root.selected, arg)
    }
    case "swap":
    case "resize":
    case "edge":
    case "place":
      root._goes = false
      return root._change(action, arg)
    case "close-window":
      if (root.selected === "") return "no window selected"
      console.info("overview: close window " + root.selected)
      // the focus Hyprland gives next must not take the selection from the neighbour
      root._follow = false
      return Windows.close(root.selected)
    }
    return "unknown action '" + action + "' (open, close, toggle, next, prev, release, select, commit, workspace, move, swap, resize, edge, place or close-window)"
  }

  function _open() {
    AltTab.cancel()
    root.timing.start()
    root.timing.asked("open", Date.now())
    root._step = null
    root._goes = false
    root.notice = ""
    root.preview = null
    root.stepped = ""
    root._home = Windows.currentTarget
    root._follow = true
    root._order = []
    root.items = root.windows.map(w => w.address)
    root.open = true
    Arrangement.active = true
    Windows.refresh()
    root._fix()
    console.info("overview: open, workspace " + Windows.currentTarget + ", " + root.windows.length + " windows, strip "
                 + root.strip.map(w => w.isNew ? "+" + w.label : w.label).join(" "))
    return ""
  }

  function close() {
    if (!root.open) return
    root.open = false
    root._goes = false
    root._step = null
    root.preview = null
    letGo.stop()
    Arrangement.active = false
    // the sizes Quickshell has are from before the swaps and resizes
    Windows.refresh()
    console.info("overview: close" + root.timing.summary())
  }

  function _select(arg) {
    root._goes = false
    if (["left", "right", "up", "down", "next", "prev"].indexOf(arg) !== -1) {
      const i = L.neighbour(root._rects(), root.items.indexOf(root.selected), arg)
      if (i < 0) return "no window"
      root._follow = false
      root.selected = root.items[i]
      return ""
    }
    if (root.items.indexOf(arg) === -1) return "no window " + arg + " here"
    root._follow = false
    root.selected = arg
    return ""
  }

  // next / prev: the strip's neighbour of the workspace shown (the "new" one included)
  function _stripTarget(arg) {
    if (arg !== "next" && arg !== "prev") return { target: arg, error: "" }
    const at = root.strip.findIndex(w => w.target === root.target)
    const i = at + (arg === "next" ? 1 : -1)
    if (at < 0 || i < 0 || i >= root.strip.length) return { target: "", error: "no workspace there" }
    return { target: root.strip[i].isNew ? "new" : root.strip[i].target, error: "" }
  }

  // a window dragged onto the strip, or the selected one by keys: moved there, silently
  function moveWindow(address: string, workspace: string): string {
    const t = root._stripTarget(workspace)
    if (t.error) return t.error
    if (t.target === root.target) return "already on workspace " + t.target
    console.info("overview: move " + address + " to " + t.target)
    root._goes = false
    if (address === root.selected) root._follow = false
    return Windows.move(address, t.target)
  }

  // the window clicked in the view: close, then (once the layer is gone) focus or restore it
  function pick(address: string): string {
    root.close()
    return Windows.activateAfterLayer("nagi-overview", address)
  }

  // ------------------------------------------------------------ swap, resize, place

  function _shown(address) {
    return root.plan.shown.find(r => r.address === address) || null
  }

  // the selected window: swap <direction|address> | resize <dx> <dy> (or narrower…) |
  // edge <side> <px> (right and down count up) | place <x> <y> [<width> <height>] (floating, on
  // its monitor)
  function _change(action, arg) {
    if (root.selected === "") return "no window selected"
    const r = root._shown(root.selected)
    const why = L.fixed(r)
    if (why) return why
    switch (action) {
    case "swap": {
      const beside = ["left", "right", "up", "down"].indexOf(arg) !== -1
      if (beside && r.floating) return "a floating window doesn't swap"
      const o = beside ? L.beside(root.plan.shown, r, arg) : root._shown(arg)
      if (!o) return beside ? "no window on that side" : "no window " + arg + " in the arrangement"
      return root.swap(r.address, o.address)
    }
    case "resize": {
      const d = L.resizeBy(arg)
      if (!d) return "resize takes narrower, wider, shorter, taller or <dx> <dy>"
      root._follow = false
      if (r.floating) return root.place(r.address, L.grown(r, d.dx, d.dy, root.monitor))
      Arrangement.run(L.resizeLua(r.address, d.dx, d.dy), "")
      return ""
    }
    case "edge": {
      const p = String(arg).trim().split(/\s+/)
      const px = Number(p[1])
      if (["left", "right", "top", "bottom"].indexOf(p[0]) === -1 || p.length !== 2 || !isFinite(px)) return "edge takes left, right, top or bottom, and px"
      const across = p[0] === "left" || p[0] === "right"
      if (r.floating) return root.place(r.address, L.pulled(r, p[0], across ? px : 0, across ? 0 : px, root.monitor))
      const e = L.edgeOf(root.edges, r.address, p[0])
      if (!e) return "no window on that side"
      root._follow = false
      root.moveEdge(e, e.at + px)
      return ""
    }
    case "place": {
      const n = String(arg).trim().split(/\s+/).map(Number)
      if ((n.length !== 2 && n.length !== 4) || n.some(v => !isFinite(v))) return "place takes <x> <y> [<width> <height>]"
      if (!r.floating) return "only a floating window can be placed"
      const m = root.monitor
      const size = n.length === 4 ? { width: Math.max(L.MIN, Math.min(m.width, n[2])), height: Math.max(L.MIN, Math.min(m.height, n[3])) } : { width: r.width, height: r.height }
      return root.place(r.address, L.moved(Object.assign({ x: m.x + n[0], y: m.y + n[1] }, size), 0, 0, m))
    }
    }
    return ""
  }

  function swap(a: string, b: string): string {
    const why = L.swapProblem(root._shown(a), root._shown(b))
    if (why) return why
    console.info("overview: swap " + a + " and " + b)
    root._goes = false
    root._follow = false
    root.selected = a
    Arrangement.run(L.swapLua(a, b), "")
    return ""
  }

  // an edge between tiled windows to `at` (monitor coordinates), as far as they let it
  function moveEdge(edge: var, at: real): void {
    Arrangement.run(L.edgeLua(edge, L.clampEdge(edge, root.plan.shown, at)), edge.id)
  }

  function place(address: string, rect: var): string {
    root._goes = false
    root._follow = false
    // drawn there until the report says so
    root.preview = null
    const rows = Object.assign({}, Arrangement.rows)
    if (rows[address]) {
      rows[address] = Object.assign({}, rows[address], rect)
      Arrangement.rows = rows
    }
    Arrangement.run(L.placeLua(address, rect), "")
    return ""
  }

  function json(): string {
    return JSON.stringify({ open: root.open, workspace: root.target, current: Windows.currentTarget, goes: root._goes, selected: root.selected,
                            windows: root.items, aside: root.plan.aside, notice: root.notice, strip: root.strip, area: root.area,
                            stage: root.stage, placed: root.placed })
  }
}
