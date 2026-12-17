pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.dialogs
import qs.lock
import "js/tree.js" as Tree
import "js/search.js" as Search
import "js/view.js" as View
import "js/nav.js" as Nav
import "js/command.js" as Command
import "js/items.js" as Items
import "js/actions.js" as Actions
import "js/extension.js" as Extension

// State of the Nagi menu (`nagi menu`); MenuWindow draws it. Everything listed is an item
// with actions (js/items.js), from the tree and the apps (MenuConfig, DesktopEntries) or
// from the extensions (MenuExtensions); where the menu is lives in `nav` (js/nav.js), the
// rows come from js/view.js and js/search.js. Running an action closes the menu first
// (focus goes back to the window behind), except copy, push and favorite; its output goes
// to the shell log.
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  // ------------------------------------------------------------ tree
  // DesktopEntries scans the application folders on first use, in the background: touched
  // here so the apps are there when the menu opens
  readonly property var apps: DesktopEntries.applications.values
    .filter(d => !d.noDisplay)
    .map(d => ({ id: d.id, name: d.name, genericName: d.genericName,
                 keywords: Array.from(d.keywords || []), icon: d.icon }))

  property var _warned: ({})
  function _warnOnce(m) {
    if (root._warned[m]) return
    root._warned[m] = true
    console.warn("menu: " + m)
  }

  readonly property var tree: Tree.build(MenuConfig.items, apps, root._warnOnce, MenuExtensions.ids())

  onTreeChanged: {
    if (open) nav = Nav.prune(nav, id => Tree.node(root.tree.byId, id) !== null)
    Qt.callLater(root._sync)
  }

  // desktop id → its .desktop file (`nagi app paths`), for "Copy Desktop File Path"
  property var appPaths: ({})
  onAppsChanged: Qt.callLater(root._findPaths)

  function _findPaths() {
    if (!paths.running) paths.running = true
  }

  Process {
    id: paths
    command: [root.nagi, "app", "paths", "--json"]
    stdout: StdioCollector { id: pathsOut }
    onExited: code => {
      if (code !== 0) return
      try {
        root.appPaths = JSON.parse(pathsOut.text)
      } catch (e) {
        console.warn("menu: can't read the desktop file paths: " + e.message)
      }
    }
  }

  // ------------------------------------------------------------ state
  property bool open: false
  property var nav: Nav.start([])
  // the window says whether its search field has the keyboard (nagi menu status)
  property bool focused: false
  // a word in the action bar for a moment ("Copied")
  property string notice: ""

  readonly property var top: Nav.top(nav)
  readonly property string levelId: top.id
  readonly property var pushed: top.list || null    // a pushed list: { title, items }
  readonly property var level: Tree.node(tree.byId, levelId) || tree.root
  // the extension whose level this is ("": none)
  readonly property string levelSource: !pushed && level.source && level.source !== "apps" ? level.source : ""
  readonly property int depth: Nav.depth(nav)
  readonly property string query: top.query
  readonly property string levelTitle: pushed ? pushed.title : level.label
  readonly property var pathLabels: nav.stack.slice(1).map(l => l.list ? l.list.title
    : (Tree.node(root.tree.byId, l.id) || { label: l.id }).label)
  readonly property bool searching: query.trim() !== ""

  // the extensions in the tree whose own sections the root's search shows
  function _rootExtensions() {
    const out = []
    for (const id in root.tree.byId) {
      const n = root.tree.byId[id]
      const e = n.source ? MenuExtensions.ext(n.source) : null
      if (e && Extension.inRoot(e, root.query)) out.push(e)
    }
    return out
  }

  // what the extensions should be running now
  function _sync() {
    if (!root.open || root.pushed) return MenuExtensions.want([])
    const q = root.query.trim()
    if (root.levelSource !== "") return MenuExtensions.want([{ id: root.levelSource, query: q, context: "list" }])
    if (root.levelId !== "" || q === "") return MenuExtensions.want([])
    MenuExtensions.want(root._rootExtensions().map(e => ({ id: e.id, query: q, context: "root" })))
  }

  onNavChanged: Qt.callLater(root._sync)
  onOpenChanged: Qt.callLater(root._sync)

  // an extension's items for the current search; while a new run is on its way, the last
  // answer's items that still match (never ones that don't)
  function _extensionEntries(id) {
    const c = MenuExtensions.cache[id]
    if (!c) return []
    return Search.entries(c.items, root.query, c.query !== root.query.trim())
  }

  // waiting for an extension: don't call the list empty yet
  readonly property bool pending: {
    if (!open) return false
    const q = query.trim()
    const waiting = id => !MenuExtensions.cache[id] || MenuExtensions.cache[id].query !== q
    if (levelSource !== "") return waiting(levelSource)
    return levelId === "" && !pushed && searching && _rootExtensions().some(e => waiting(e.id))
  }

  function _item(node) {
    return Items.fromNode(node, {
      isFavorite: id => MenuFavorites.has(id),
      appPath: id => root.appPaths[id] || "",
      argv: line => Command.resolve(line, "nagi", Quickshell.env("HOME")).argv || []
    })
  }

  readonly property var rows: {
    if (!open) return []
    if (pushed) return View.listed(Search.entries(pushed.items, query, true))
    if (levelSource !== "") return View.listed(_extensionEntries(levelSource))
    if (!searching) {
      MenuFavorites.list  // the favorite actions' titles follow it
      return View.browse(tree.byId, levelId, MenuFavorites.list, root._item)
    }
    const sections = levelId !== "" ? []
      : _rootExtensions().map(e => ({ label: e.title, entries: root._extensionEntries(e.id) }))
    MenuFavorites.list
    return View.results(Search.search(tree.byId, levelId, query), sections, root._item)
  }
  readonly property var items: View.items(rows)
  readonly property int selected: Math.max(0, Math.min(top.selected, items.length - 1))
  readonly property var current: items.length > 0 ? items[selected].item : null
  readonly property string primaryLabel: View.primaryLabel(current)

  // the list should scroll to the selection (keyboard moves; not the mouse's hover)
  signal reveal()

  // ------------------------------------------------------------ open, close
  // "" on success, else an error
  function openAt(path) {
    if (Lock.locked) return "the session is locked"
    if (Dialogs.action !== "") return "a dialog is open"
    const id = Tree.resolve(root.tree.byId, path)
    if (id === null) {
      MenuExtensions.scan()  // one just made is there on the next try
      return "no menu '" + path + "'"
    }
    Dialogs.closeMenu()  // the power menu
    root.closePanel()
    if (!root.open) {
      root._pointer = null
      root.notice = ""
      MenuExtensions.reset()
      MenuExtensions.scan()
      root._findPaths()
    }
    root.nav = Nav.start(Tree.chain(root.tree.byId, id))
    if (!root.open) console.info("menu: open " + (id || "root"))
    root.open = true
    root.reveal()
    return ""
  }

  function close(why) {
    if (!root.open) return
    console.info("menu: close (" + why + ")")
    root.closePanel()
    root.open = false
    root.focused = false
    MenuExtensions.reset()
  }

  function toggle(path) {
    if (!root.open) return root.openAt(path)
    root.close("toggle")
    return ""
  }

  // `nagi menu open|close|toggle [path]`
  function command(action, path) {
    if (action === "open") return root.openAt(path)
    if (action === "toggle") return root.toggle(path)
    if (action === "close") {
      root.close("command")
      return ""
    }
    return "unknown action '" + action + "' (open, close, toggle)"
  }

  // Qt sends a hover to whatever appears under a resting pointer (a menu opening there, a
  // new list): only a pointer that really moved in the window may take the selection
  property var _pointer: null
  function pointerMoved(p) {
    const old = root._pointer
    root._pointer = p
    return old !== null && (Math.abs(old.x - p.x) >= 1 || Math.abs(old.y - p.y) >= 1)
  }

  // ------------------------------------------------------------ moving
  function type(text) {
    root.nav = Nav.setQuery(root.nav, text)
    root.reveal()
  }

  function move(delta) {
    root.nav = Nav.select(root.nav, Nav.step(root.selected, delta, root.items.length))
    root.reveal()
  }

  function select(index) {
    if (index >= 0 && index < root.items.length) root.nav = Nav.select(root.nav, index)
  }

  function enter(id) {
    root.nav = Nav.push(root.nav, id)
    root.reveal()
  }

  // a push action's own list
  function enterList(title, raws) {
    const list = Items.fromRaws("push", raws, Actions.list, m => console.warn("menu: " + title + ": " + m))
    root.nav = Nav.push(root.nav, "list:" + root.depth, { title: title, items: list })
    root.reveal()
  }

  function back() {
    if (root.depth === 0) return
    root.nav = Nav.back(root.nav)
    root.reveal()
  }

  function pressEscape() {
    const r = Nav.escape(root.nav)
    if (r.close) {
      root.close("Esc")
      return
    }
    root.nav = r.state
    root.reveal()
  }

  // ↵ / a click on the selected item: its first action
  function activate() {
    root.act(0)
  }

  // the selected item's n-th action (asking first when it wants to)
  function act(index) {
    const item = root.current
    const action = item ? item.actions[index] : null
    if (!action) return
    root.closePanel()
    const ask = Actions.confirmSpec(action, item.title)
    if (!ask) {
      root._execute(item.id, action)
      return
    }
    root.close("confirm " + action.id)
    Qt.callLater(() => {
      const refused = Dialogs.ask(ask, () => root._execute(item.id, action))
      if (refused !== "") console.warn("menu: " + refused)
    })
  }

  function _execute(itemId, action) {
    const p = Actions.plan(action, root.nagi)
    if (p.type === "run") {
      root.close("run " + itemId)
      // after the window has gone
      Qt.callLater(() => root._run(p.line, p.argv))
    } else if (p.type === "copy") {
      root._copy(p.text)
      if (root.open) {
        root.notice = "Copied"
        noticeTimer.restart()
      }
    } else if (p.type === "push") {
      if (p.level === undefined) root.enterList(p.title, p.items)
      else if (Tree.node(root.tree.byId, p.level)) root.enter(p.level)
      else console.warn("menu: no level '" + p.level + "'")
    } else {
      root.favorite(MenuFavorites.has(itemId) ? "remove" : "add", itemId)
    }
  }

  Timer {
    id: noticeTimer
    interval: Theme.motion.menuCopied
    onTriggered: root.notice = ""
  }

  Component {
    id: runner
    MenuProcess {}
  }

  function _run(line, argv) {
    console.info("menu: run " + line)
    runner.createObject(root, { line: line, command: argv }).running = true
  }

  function _copy(text) {
    Quickshell.execDetached(["wl-copy", "--", text])
    console.info("menu: copy " + text)
  }

  // ------------------------------------------------------------ favorites, clipboard
  // "" on success, else an error. op: "add" | "remove"
  function favorite(op, id) {
    if (op !== "add" && op !== "remove") return "usage: nagi menu favorite add|remove <id>"
    // removing what left the tree is fine
    if (op === "add" && (id === "" || !Tree.node(root.tree.byId, id))) return "no menu item '" + id + "'"
    const keep = root.open && root.items.length > 0 ? root.items[root.selected] : null
    const old = root.selected
    if (!MenuFavorites.apply(op, id)) return ""
    if (keep) {
      root.nav = Nav.select(root.nav, View.keepSelection(root.items, keep.item.id, keep.group, old))
      root.reveal()
    }
    return ""
  }

  // `nagi menu copy <id>`: that item's first copy action. "" on success, else an error
  function copy(id) {
    const node = id === "" ? null : Tree.node(root.tree.byId, id)
    if (!node) return "no menu item '" + id + "'"
    const a = root._item(node).actions.find(x => x.type === "copy")
    if (!a) return "'" + id + "' has nothing to copy"
    root._copy(a.text)
    return ""
  }

  // ------------------------------------------------------------ action panel (ctrl K)
  property bool panelOpen: false
  property string panelQuery: ""
  property int panelSelected: 0
  readonly property var panelActions: panelOpen ? View.panel(current, panelQuery) : []

  function openPanel() {
    if (!root.current) return
    root.panelQuery = ""
    root.panelSelected = 0
    root.panelOpen = true
  }

  function closePanel() {
    root.panelOpen = false
    root.panelQuery = ""
    root.panelSelected = 0
  }

  function togglePanel() {
    if (root.panelOpen) root.closePanel()
    else root.openPanel()
  }

  function panelType(text) {
    if (text === root.panelQuery) return
    root.panelQuery = text
    root.panelSelected = 0
  }

  function panelMove(delta) {
    root.panelSelected = Nav.step(root.panelSelected, delta, root.panelActions.length)
  }

  // ------------------------------------------------------------ others
  Connections {
    target: Dialogs
    function onActionChanged() { if (Dialogs.action !== "") root.close("a dialog") }
    function onMenuOpenChanged() { if (Dialogs.menuOpen) root.close("power menu") }
  }

  Connections {
    target: Lock
    function onLockedChanged() { if (Lock.locked) root.close("lock") }
  }

  // `nagi menu status`
  function statusJson() {
    return JSON.stringify({
      open: root.open,
      focused: root.focused,
      level: root.levelId,
      path: root.pathLabels,
      query: root.query,
      selected: root.current ? root.current.id : null,
      items: root.items.map(i => i.item.id),
      sections: root.rows.filter(r => r.type === "section").map(r => r.label),
      actions: root.current ? root.current.actions.map(a => a.id) : [],
      notice: root.notice,
      extensions: MenuExtensions.ids(),
      panel: root.panelOpen ? root.panelActions.map(a => a.id) : null,
      panelSelected: root.panelOpen && root.panelActions[root.panelSelected] ? root.panelActions[root.panelSelected].id : null,
      favorites: MenuFavorites.list,
      apps: root.apps.length
    })
  }
}
