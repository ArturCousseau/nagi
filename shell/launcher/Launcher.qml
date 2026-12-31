pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import qs
import qs.dialogs
import qs.lock
import qs.services
import "js/items.js" as Items
import "js/actions.js" as Actions
import "js/search.js" as Search
import "js/nav.js" as Nav
import "js/view.js" as View
import "js/configure.js" as Configure
import "js/favorites.js" as Favorites
import "js/place.js" as Place

// State of the launcher (`nagi launcher`); LauncherWindow draws it. Everything listed is an
// item with actions (js/items.js): the extensions' commands, the items of the commands that
// offer themselves to the root (Apps) and, inside a command, its backend's items. Where the
// launcher is lives in `nav` (js/nav.js). Running an action closes the launcher first (focus
// goes back to the window behind), except copy, push and command; its output goes to the
// shell log. Docs: docs/agents/launcher-extensions.md.
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  // ------------------------------------------------------------ Apps (builtin)
  // DesktopEntries scans the application folders in the background on first use
  // (read again by Quickshell when a file of theirs changes)
  readonly property var appEntries: Items.visibleApps(DesktopEntries.applications.values.map(d => ({
    id: d.id, name: d.name, genericName: d.genericName, keywords: Array.from(d.keywords || []),
    icon: d.icon, noDisplay: d.noDisplay, hidden: root.hiddenApps[d.id] === true,
    terminal: d.runInTerminal, startupClass: d.startupClass
  })))
  readonly property var appItems: appEntries.map(a => Items.fromApp(a, root.appPaths[a.id] || "", AppModes.actionFor(a), LauncherExtensions.caps["app/" + a.id] || []))

  // desktop id → its .desktop file; ids whose entry says Hidden (`nagi app index`)
  property var appPaths: ({})
  property var hiddenApps: ({})

  function _findPaths() {
    paths.again = paths.running
    if (!paths.running) paths.running = true
  }

  // each list is read when the shell starts and when its files change, not at every opening (47b2)
  Component.onCompleted: root._load()
  function _load() {
    root._findPaths()
    root._loadFavorites()
    root._loadRecents()
  }

  Connections {
    target: LauncherWatch
    function onChanged(kind) {
      if (kind === "apps" || kind === "again") root._findPaths()
      else if (kind === "favorites") root._loadFavorites()
      else if (kind === "recents") root._loadRecents()
    }
  }

  Process {
    id: paths
    property bool again: false
    command: [root.nagi, "app", "index"]
    stdout: StdioCollector { id: pathsOut }
    onExited: code => {
      if (again) Qt.callLater(root._findPaths)
      if (code !== 0) return
      try {
        const v = JSON.parse(pathsOut.text)
        const hidden = {}
        for (const id of v.hidden || []) hidden[id] = true
        if (!root._same(root.appPaths, v.paths || {})) root.appPaths = v.paths || {}
        if (!root._same(root.hiddenApps, hidden)) root.hiddenApps = hidden
      } catch (e) {
        console.warn("launcher: can't read the desktop file paths: " + e.message)
      }
    }
  }

  // a list that came the same is not set again: nothing is drawn for it
  function _same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b)
  }

  // ------------------------------------------------------------ state
  property bool open: false
  property var nav: Nav.start("")
  property bool focused: false
  property string notice: ""
  // an item is being dragged out: the window lets go of the keyboard and its focus grab
  property bool dragging: false
  // what the footer's "Undo" does while its notice shows: { key, id, item }
  property var undo: null
  // the Configure page (45b): recording a hotkey, editing a text or number row
  readonly property bool recording: KeyRecorder.owner === "launcher"
  property string editing: ""
  property string editText: ""
  property string hotkeyMessage: ""
  property bool hotkeyWarn: false

  readonly property var top: Nav.top(nav)
  readonly property int depth: Nav.depth(nav)
  readonly property string query: top.query
  readonly property bool searching: query.trim() !== ""
  readonly property var found: top.kind === "command" ? LauncherExtensions.find(top.key) : null
  readonly property var command: found ? found.cmd : null
  // the place inside the command that was entered (an item's `enter`): { id, title }, null its start
  readonly property var place: command && top.place ? top.place : null
  readonly property string mode: top.kind === "command" && command ? command.mode : "list"
  // a grid's cells (47b): the command's `columns` and `tileRatio`, else the theme's. The frame
  // of a tile's picture in real pixels (`tile` of the request) is what a thumbnail is made for
  readonly property int columns: Math.max(1, command && command.columns > 0 ? command.columns : Theme.launcher.gridColumns)
  readonly property int cellWidth: {
    const edge = Settings.surfaceBorders ? Math.max(1, Math.round(Theme.launcher.border * scale)) / scale : 0
    return Math.floor((Theme.launcher.width - 2 * edge - 2 * Theme.launcher.paddingX + Theme.launcher.gridGap) / columns)
  }
  readonly property int tileWidth: cellWidth - Theme.launcher.gridGap
  readonly property real tileHeight: command && command.tileRatio > 0 ? px(tileWidth / command.tileRatio) : px(Theme.launcher.gridTileHeight)
  // the scale of the monitor it opened on: what a picture is drawn at
  property real scale: 1
  // the lines inside the window and what they stand on: whole physical pixels (as Divider)
  function px(v) { return Math.round(v * scale) / scale }
  readonly property real line: _line(scale)
  function _line(s) { return Math.max(1, Math.floor(Theme.launcher.border * s + 0.001)) / s }
  readonly property var tilePixels: _pixels(scale)
  // of the sharpest monitor: what a thumbnail is made at, one size for all of them (47b2)
  readonly property var thumbPixels: _pixels(Hyprland.monitors.values.reduce((s, m) => Math.max(s, m.scale || 1), 1))
  function _pixels(s) {
    return { width: Math.round((tileWidth - 2 * _line(s)) * s),
             height: Math.round((tileHeight - 2 * _line(s)) * s) }
  }
  readonly property var filters: command ? command.filters : []
  readonly property string filter: top.filter || (filters.length > 0 ? filters[0].id : "")
  readonly property string filterTitle: {
    const f = filters.find(x => x.id === root.filter)
    return f ? f.title : ""
  }
  readonly property bool showDetail: command !== null && command.detail
  readonly property bool configuring: top.kind === "configure"
  readonly property var configFound: configuring ? LauncherExtensions.find(top.key) : null
  readonly property string placeholder: hotkeyTarget ? "Press the new hotkey for " + hotkeyTarget.title + "… (Esc cancels, Backspace removes)"
    : aliasTarget ? "Alias for " + aliasTarget.title + "… (empty removes it)"
    : configuring ? (editing !== "" ? "New value…" : "Search options…")
    : top.kind === "list" ? "Search " + top.list.title + "…"
    : place ? "Search in " + place.title + "…"
    : command ? command.placeholder : "Search apps and commands…"
  // the footer's left: where the launcher is
  readonly property string where: configuring ? (configFound ? configFound.cmd.name + ", Configure" : "Configure")
    : top.kind === "list" ? top.list.title
    : place ? command.name + ", " + place.title
    : command ? command.name + (command.subtitle !== command.name ? ", " + command.subtitle : "") : "Nagi"
  readonly property var whereIcon: top.kind === "command" && command ? Items.icon(command.icon, command.tint)
    : configFound ? Items.icon(configFound.cmd.icon, configFound.cmd.tint) : null

  // the root: every command, with its shortcut's caps
  readonly property var commandItems: {
    const out = []
    for (const e of LauncherExtensions.list)
      for (const c of e.commands) if (!c.hidden) out.push(Items.fromCommand(e, c, LauncherExtensions.caps[c.key] || []))
    return out
  }

  // the commands that offer their items to the root
  readonly property var rootCommands: {
    const out = []
    for (const e of LauncherExtensions.list)
      for (const c of e.commands) if (c.root) out.push({ ext: e, cmd: c })
    return out
  }

  function _itemsOf(f) {
    if (f.ext.builtin === "apps") return root.appItems
    const c = LauncherExtensions.cache[f.cmd.key]
    return c ? c.items : []
  }

  // local root items: searched here, from the command's whole list
  readonly property var rootItems: {
    let out = []
    for (const f of rootCommands) if (f.cmd.search === "local") out = out.concat(root._itemsOf(f))
    return out
  }

  // ------------------------------------------------------------ favorites (45d)
  // the keys of the root items the user starred, in their order (nagi launcher favorite,
  // <state>/launcher.json): at the top of the root while the search is empty
  property var favorites: []
  readonly property var favoriteItems: Favorites.present(favorites, commandItems.concat(rootItems))
  readonly property var favoriteKeys: favoriteItems.map(i => i.key)

  function _favoritesDone(code, out) {
    if (code !== 0) return
    try {
      const list = JSON.parse(out).favorites || []
      if (!root._same(list, root.favorites)) root.favorites = list
    } catch (e) {
      console.warn("launcher: can't read the favorites: " + e.message)
    }
  }

  function _loadFavorites() {
    LauncherExtensions.cli(["favorite", "list", "--json"], (code, out) => root._favoritesDone(code, out))
  }

  // op: add | remove | up | down
  function favoriteOp(op, key) {
    // Move skips the saved favorites the root doesn't show (an app that was uninstalled)
    const args = ["favorite", op, key, "--json"]
    if (op === "up" || op === "down") args.push("--visible", JSON.stringify(root.favoriteKeys))
    LauncherExtensions.cli(args, (code, out, err) => {
      if (code !== 0) {
        root._say(err.trim().replace(/^nagi: /, "") || "failed")
        return
      }
      root._favoritesDone(code, out)
      root._say(op === "add" ? "Added to Favorites" : op === "remove" ? "Removed from Favorites" : "Moved")
    })
  }

  // an item of the root (a command, or an item a command offers to the root: an app): the
  // ones that can be starred. Not a backend's answer (Math's result)
  function _favoritable(item) {
    if (!item || root.top.kind !== "root") return false
    if (item.kind === "command") return true
    return root.rootItems.some(i => i.key === item.key)
  }

  // ------------------------------------------------------------ recent and frecency (45f)
  // what was opened, the last first: [{ key, cmd, score, raw? }] (nagi launcher recent,
  // <state>/launcher-recent.json); `recent` in launcher.json: how many, what is left out
  property var recents: []
  property int recentCount: 5
  property var recentExclude: []

  readonly property var frecency: {
    const out = {}
    for (const e of recents) out[e.key] = e.score
    return out
  }

  // the Recent section: root items as they are now, a backend's items as they were kept
  readonly property var recentItems: {
    const live = {}
    for (const i of commandItems.concat(rootItems)) live[i.key] = i
    const out = []
    for (const e of recents) {
      if (out.length >= root.recentCount) break
      if (root.favoriteKeys.indexOf(e.key) >= 0) continue
      let item = live[e.key] || null
      const f = LauncherExtensions.find(e.cmd)
      if (!item && e.raw && f && f.cmd.recent && root.recentExclude.indexOf(e.cmd) < 0) {
        const made = Items.fromRaws(f.cmd.key, [e.raw], Actions.list, m => console.warn("launcher: recent: " + m), f.cmd.tint)
        if (made.length > 0) item = LauncherExtensions.withKeys(f.cmd, made[0])
      }
      if (item) out.push(item)
    }
    return out
  }
  readonly property var recentKeys: recentItems.map(i => i.key)

  function _recentsDone(code, out) {
    if (code !== 0) return
    try {
      const v = JSON.parse(out)
      root.recentCount = v.count
      if (!root._same(root.recentExclude, v.exclude || [])) root.recentExclude = v.exclude || []
      if (!root._same(root.recents, v.items || [])) root.recents = v.items || []
    } catch (e) {
      console.warn("launcher: can't read the recent items: " + e.message)
    }
  }

  property real _recentsAt: 0
  function _loadRecents() {
    root._recentsAt = Date.now()
    LauncherExtensions.cli(["recent", "list", "--json"], (code, out) => root._recentsDone(code, out))
  }

  // one open of an item. A command's `recent: false` keeps its items out (private content);
  // the command itself still counts, unless it is an action one
  function _record(item) {
    const cmd = root._commandOf(item)
    const f = cmd !== "" ? LauncherExtensions.find(cmd) : null
    if (!f || (!f.cmd.recent && (item.kind !== "command" || f.cmd.mode === "action"))) return
    const args = ["recent", "open", item.key, "--cmd", f.cmd.key]
    if (item.kind === "item" && item.raw) {
      const raw = Object.assign({}, item.raw)
      delete raw.detail
      delete raw.hero
      const text = JSON.stringify(raw)
      if (text.length > 16000) return
      args.push("--item", text)
    }
    LauncherExtensions.cli(args.concat(["--json"]), (code, out) => root._recentsDone(code, out))
  }

  function forget(key) {
    LauncherExtensions.cli(["recent", "remove", key, "--json"], (code, out) => {
      root._recentsDone(code, out)
      if (code === 0) root._say("Removed from Recent")
    })
  }

  // ------------------------------------------------------------ aliases (45f)
  // the root item whose alias the search field is editing ({ key, title }, null: none)
  property var aliasTarget: null

  // the name of what has an alias: a command's, an app's, else its key
  function _nameOf(key) {
    const f = LauncherExtensions.find(key)
    if (f && key.split("/").length === 2) return f.cmd.name
    const item = root.rootItems.find(i => i.key === key)
    return item ? item.title : key
  }

  // "" or why this alias can't be `key`'s
  function aliasProblem(key, text) {
    const other = Search.aliasTaken(LauncherExtensions.aliases, key, text)
    return other === "" ? "" : "'" + text.trim().toLowerCase() + "' is the alias of " + root._nameOf(other) + " already"
  }

  function editAlias(item) {
    root.aliasTarget = { key: Search.aliasKey(item), title: item.title }
    root.editText = LauncherExtensions.alias(root.aliasTarget.key)
    root.editing = "alias-item"
  }

  function commitAlias() {
    const target = root.aliasTarget
    const text = root.editText.trim().toLowerCase()
    const why = root.aliasProblem(target.key, text)
    if (why !== "") return root._say(why)
    root.stopConfigInput()
    LauncherExtensions.setAlias(target.key, text, err => root._say(err !== "" ? err : text === "" ? "Alias removed" : "Alias saved: " + text))
  }

  // ------------------------------------------------------------ an app's hotkey (56b)
  // the app whose key is being recorded ({ id: "app/<desktop id>", title }, null: none)
  property var hotkeyTarget: null
  onRecordingChanged: if (!recording && hotkeyTarget) root.stopConfigInput()

  // the search field says what it waits for, as while an alias is edited; the search stays
  function recordAppKey(item) {
    root.stopConfigInput()
    root.hotkeyTarget = { id: "app/" + item.id, title: item.title }
    root.editText = ""
    root.editing = "hotkey-item"
    KeyRecorder.start("launcher")
  }

  // a command's `confirm` asks first, also when opened by name or shortcut
  function _runCommand(f, why) {
    const ask = f.cmd.confirm ? Actions.confirmSpec({ id: "run", title: f.cmd.name, confirm: f.cmd.confirm }, f.cmd.name) : null
    if (!f.cmd.keepOpen) root.close(why)
    if (!ask) return root._runBackend(f.cmd.key, "run", "")
    Qt.callLater(() => {
      const refused = Dialogs.ask(ask, () => root._runBackend(f.cmd.key, "run", ""))
      if (refused !== "") console.warn("launcher: " + refused)
    })
  }

  // what the backends should be running now
  function _sync() {
    if (!root.open) return LauncherExtensions.want([])
    const q = root.query.trim()
    const wanted = []
    if (root.top.kind === "root") {
      for (const f of root.rootCommands) {
        if (f.ext.builtin !== "") continue
        if (f.cmd.search === "local") wanted.push({ key: f.cmd.key, query: "", filter: "", context: "root" })
        else if (q.length >= f.cmd.rootMinQuery)
          // with a rootLimit, more than it shows: the root orders them by frecency too
          wanted.push({ key: f.cmd.key, query: q, filter: "", context: "root", limit: f.cmd.rootLimit > 0 ? 50 : 0 })
      }
    } else if (root.top.kind === "command" && root.found && root.found.ext.builtin === "" && root.mode !== "action") {
      const backend = root.command.search === "backend"
      if (!backend || q.length >= root.command.minQuery)
        wanted.push({ key: root.command.key, query: backend ? q : "", filter: root.filter, context: "command",
                      place: root.place ? root.place.id : "", tile: root.mode === "grid" ? root.thumbPixels : null })
    }
    LauncherExtensions.want(wanted)
  }

  onThumbPixelsChanged: Qt.callLater(root._sync)
  onNavChanged: Qt.callLater(root._sync)
  onOpenChanged: {
    if (!root.open) KeyRecorder.stop("launcher")
    Qt.callLater(root._sync)
  }
  Connections {
    target: LauncherExtensions
    function onListChanged() { Qt.callLater(root._sync) }
  }

  // (another place's answer is not this one's)
  readonly property var cacheEntry: {
    const c = command ? LauncherExtensions.cache[command.key] || null : null
    return c && c.place === (place ? place.id : "") ? c : null
  }
  // the command's backend failed: its error is shown where the items would be
  readonly property string error: top.kind === "command" && cacheEntry ? cacheEntry.error : ""
  readonly property string errorKind: top.kind === "command" && cacheEntry ? cacheEntry.kind : ""
  readonly property var detailView: mode === "detail" && cacheEntry ? cacheEntry.detail : null

  // waiting for a backend: don't call the list empty yet
  readonly property bool pending: {
    if (!open || top.kind !== "command" || !found || found.ext.builtin !== "") return false
    const q = query.trim()
    if (command.search === "backend" && q.length < command.minQuery) return false
    const c = cacheEntry
    return !c || c.filter !== filter || (command.search === "backend" && c.query !== q)
  }

  // the Configure page: Hotkey, Alias, then the extension's own preferences
  readonly property var configRows: configFound
    ? Configure.rows(configFound.ext, configFound.cmd, LauncherExtensions.preferences(configFound.ext),
                     LauncherExtensions.alias(configFound.cmd.key), LauncherExtensions.caps[configFound.cmd.key] || [],
                     { recording: recording, message: hotkeyMessage, warn: hotkeyWarn }, query)
    : []
  readonly property var configItems: Configure.items(configRows)

  readonly property var rows: {
    if (!open) return []
    if (configuring) return []
    const aliases = LauncherExtensions.aliases
    if (top.kind === "list") return View.list(Search.filter(top.list.items, query, true))
    if (top.kind === "command") {
      if (!found || mode === "detail" || mode === "action") return []
      const all = found.ext.builtin === "apps" ? appItems : cacheEntry ? cacheEntry.items : []
      // a menu's whole tree, searched here
      if (searching && command.search === "local" && cacheEntry && cacheEntry.all.length > 0) return View.list(Search.deep(cacheEntry.all, query))
      return View.list(Search.filter(all, query, command.search === "local", aliases))
    }
    if (!searching) {
      // favorites and recent ones are not listed again below
      const above = root.favoriteKeys.concat(root.recentKeys)
      const plain = i => ({ item: i, ranges: [], subtitleRanges: [] })
      return View.root(false, [], [], Search.alphabetical(commandItems.filter(i => above.indexOf(i.key) < 0)),
                       Search.alphabetical(rootItems.filter(i => above.indexOf(i.key) < 0)),
                       root.favoriteItems.map(plain), root.recentItems.map(plain))
    }
    const extra = []
    for (const f of rootCommands) {
      if (f.cmd.search !== "backend") continue
      const c = LauncherExtensions.cache[f.cmd.key]
      if (c && c.query === query.trim() && c.items.length > 0)
        extra.push({ label: c.items[0].section || f.cmd.name, top: f.cmd.rootTop,
                     hits: Search.rankStable(c.items, query, aliases, root.frecency, f.cmd.rootLimit) })
    }
    return View.root(true, Search.rank(commandItems.concat(rootItems), query, aliases, root.frecency), extra, [], [], [])
  }
  readonly property var items: configuring ? configItems : View.items(rows)
  readonly property int selected: Math.max(0, Math.min(top.selected, items.length - 1))
  readonly property var current: !configuring && items.length > 0 ? items[selected].item : null
  readonly property var currentConfig: configuring && items.length > 0 ? items[selected] : null
  readonly property string primaryLabel: editing !== "" ? "Save" : configuring ? Configure.primary(currentConfig) : View.primaryLabel(current)
  // how many a grid's heading says there are (the backend's `total`, else what is loaded)
  readonly property int total: cacheEntry && cacheEntry.total >= 0 ? cacheEntry.total : items.length

  // the end of a long list: the backend is asked for more
  function more() {
    if (top.kind === "command" && command) LauncherExtensions.more(command.key)
  }
  onSelectedChanged: if (open && items.length > 0 && selected >= items.length - 12) more()

  // ------------------------------------------------------------ what is selected stays selected
  // a list that changed by itself (an answer that came later) keeps the item, not the place; the
  // first one stays the first (js/view.js follow)
  property var _chosen: ({ where: "", key: "" })

  function _where() {
    return JSON.stringify([depth, top.kind, top.key, place ? place.id : "", query, filter])
  }

  function _choose() {
    const i = items.length > 0 && !configuring ? items[Math.max(0, Math.min(top.selected, items.length - 1))] : null
    root._chosen = { where: root._where(), key: i ? i.item.key : "" }
  }

  // On the next turn, before a frame is drawn: `items` comes from `nav` (through `top`), and writing
  // `nav` while it is worked out is a binding loop
  onItemsChanged: {
    if (!open) return
    Qt.callLater(root._follow)
    Qt.callLater(root._wantPictures)
  }

  function _follow() {
    if (!open) return
    if (!configuring && _chosen.where === _where()) {
      const at = View.follow(items, _chosen.key, top.selected)
      if (at !== top.selected) root.nav = Nav.select(root.nav, at)
    }
    root._choose()
  }

  // ------------------------------------------------------------ a grid's pictures (47b2)
  function _wantPictures() {
    if (!open || !command || !command.thumbnails || !cacheEntry) return
    const missing = items.map(i => i.item).filter(i => i.image !== "" && i.thumb === "").map(i => i.image)
    LauncherThumbs.want(command.key.replace("/", "-"), thumbPixels, cacheEntry.watch, missing)
  }

  // the tiles on screen
  function seePictures(from, count) {
    if (command && command.thumbnails) LauncherThumbs.first(items.slice(from, from + count).map(i => i.item.image))
  }

  // ------------------------------------------------------------ how long it took
  // the last opening, ms since the shell was told: { window: on screen with the keyboard, content:
  // the first frame with what was asked for }, 0 not yet (`launcher status --json`, tests)
  property var timing: ({ window: 0, content: 0 })
  property real _toldAt: 0

  function frameShown() {
    if (!focused) return
    const now = Math.max(1, Date.now() - _toldAt)
    const there = !pending && (items.length > 0 || error !== "" || top.kind !== "root")
    if (timing.window === 0 || there) root.timing = { window: timing.window || now, content: there ? now : 0 }
  }

  signal reveal()

  // ------------------------------------------------------------ open, close
  // "" on success, else an error. key: "" (the root), "ext" or "ext/cmd"
  function openAt(key) {
    if (Lock.locked) return "the session is locked"
    if (Dialogs.action !== "") return "a dialog is open"
    if (key !== "" && !LauncherExtensions.find(key)) {
      LauncherExtensions.scan()  // one just made is there on the next try
      return "no launcher command '" + key + "'"
    }
    const f = key !== "" ? LauncherExtensions.find(key) : null
    if (f && f.cmd.mode === "action") {
      root._runCommand(f, "action command")
      return ""
    }
    Dialogs.closeMenu()
    root.closePanel()
    if (!root.open) {
      root._toldAt = Date.now()
      root.timing = { window: 0, content: 0 }
      const m = Hyprland.focusedMonitor
      root.scale = m && m.scale > 0 ? m.scale : 1
      root.notice = ""
      root.undo = null
      root.stopConfigInput()
      root.hotkeyMessage = ""
      root._pointer = null
      LauncherExtensions.reset()
      // nobody is watching the files: ask again, behind what is known
      if (!LauncherWatch.running) {
        LauncherExtensions.scan()
        root._load()
      } else if (root.recents.some(e => e.raw && e.raw.drag) && root._toldAt - root._recentsAt > 60000) {
        root._loadRecents()   // a file that was opened from here may be gone
      }
    }
    root.nav = Nav.start(f ? f.cmd.key : "")
    if (!root.open) console.info("launcher: open " + (f ? f.cmd.key : "root"))
    root.dragging = false
    root.open = true
    root.reveal()
    return ""
  }

  function close(why) {
    if (!root.open) return
    console.info("launcher: close (" + why + ")")
    root.closePanel()
    root.stopConfigInput()
    root.open = false
    root.focused = false
    root.dragging = false
    LauncherExtensions.reset()
  }

  // open: back to the root as it opens, nothing typed. Closed, it stays closed
  function home() {
    if (!root.open) return
    root.closePanel()
    root.stopConfigInput()
    root.hotkeyMessage = ""
    root.nav = Nav.start("")
    root.reveal()
  }

  function toggle(key) {
    if (!root.open) return root.openAt(key)
    // open on another command: go there instead of closing
    const f = key !== "" ? LauncherExtensions.find(key) : null
    if (f && !(root.top.kind === "command" && root.top.key === f.cmd.key)) return root.openAt(key)
    root.close("toggle")
    return ""
  }

  // `nagi launcher open|close|toggle [key]`
  function commandLine(action, key) {
    if (action === "open") return root.openAt(key)
    if (action === "toggle") return root.toggle(key)
    if (action === "close") {
      root.close("command")
      return ""
    }
    return "unknown action '" + action + "' (open, close, toggle)"
  }

  property var _pointer: null
  function pointerMoved(p) {
    const old = root._pointer
    root._pointer = p
    return old !== null && (Math.abs(old.x - p.x) >= 1 || Math.abs(old.y - p.y) >= 1)
  }

  // ------------------------------------------------------------ moving
  function type(text) {
    if (root.editing !== "") {
      root.editText = text
      // a repeated alias is said as it is typed (45f)
      const key = root.aliasTarget ? root.aliasTarget.key
        : root.currentConfig && root.currentConfig.kind === "alias" ? root.configFound.cmd.key : ""
      const why = key !== "" ? root.aliasProblem(key, text) : ""
      if (why !== "") root._say(why)
      else if (key !== "") root.notice = ""
      return
    }
    root.nav = Nav.setQuery(root.nav, text)
    root.reveal()
  }

  function move(delta) {
    root.nav = Nav.select(root.nav, Nav.step(root.selected, delta, root.items.length))
    root._choose()
    root.reveal()
  }

  // a grid: ← → one tile, ↑ ↓ a row
  function gridMove(delta) {
    root.nav = Nav.select(root.nav, Nav.gridStep(root.selected, delta, root.items.length))
    root._choose()
    root.reveal()
  }

  function select(index) {
    if (index < 0 || index >= root.items.length) return
    root.nav = Nav.select(root.nav, index)
    root._choose()
  }

  // the next filter (Tab), the one before (shift Tab)
  function cycleFilter(delta) {
    if (root.filters.length < 2) return
    const i = root.filters.findIndex(f => f.id === root.filter)
    root.nav = Nav.setFilter(root.nav, root.filters[Nav.step(Math.max(0, i), delta, root.filters.length)].id)
  }

  function openCommand(key) {
    const f = LauncherExtensions.find(key)
    if (!f) {
      console.warn("launcher: no command '" + key + "'")
      return
    }
    if (f.cmd.mode === "action") {
      // confirmed already, by the item that opens it
      if (!f.cmd.keepOpen) root.close("run " + f.cmd.key)
      root._runBackend(f.cmd.key, "run", "")
      return
    }
    root.nav = Nav.pushCommand(root.nav, f.cmd.key)
    root.reveal()
  }

  // Tab, or → at the end of the search, on an item with `enter`: its command, listing that
  // place. false: this item has none
  function enter() {
    const item = root.current
    const key = item && item.enter ? root._commandOf(item) : ""
    if (key === "" || root.editing !== "") return false
    root.closePanel()
    root.nav = Nav.pushPlace(root.nav, key, item.enter, item.title)
    root.reveal()
    return true
  }

  function enterList(title, raws) {
    const key = root.top.kind === "command" ? root.top.key : "list"
    const list = Items.fromRaws(key, raws, Actions.list, m => console.warn("launcher: " + title + ": " + m), root.command ? root.command.tint : "")
    root.nav = Nav.pushList(root.nav, title, list)
    root.reveal()
  }

  function back() {
    if (root.depth === 0) return
    root.stopConfigInput()
    root.closePanel()
    root.nav = Nav.back(root.nav)
    root.reveal()
  }

  function pressEscape() {
    if (root.recording) {
      KeyRecorder.stop("launcher")
      return
    }
    if (root.editing !== "") {
      root.cancelEdit()
      return
    }
    const r = Nav.escape(root.nav)
    if (r.close) {
      root.close("Esc")
      return
    }
    root.nav = r.state
    root.reveal()
  }

  function activate() {
    if (root.aliasTarget) return root.commitAlias()
    if (root.configuring) {
      if (root.editing !== "") root.commitEdit()
      else root.configActivate()
      return
    }
    root.act(0)
  }

  // ------------------------------------------------------------ Configure
  function openConfigure(key) {
    if (key === "" || !LauncherExtensions.find(key)) return
    root.stopConfigInput()
    root.nav = Nav.pushConfigure(root.nav, key)
    root.reveal()
  }

  function stopConfigInput() {
    KeyRecorder.stop("launcher")
    root.editing = ""
    root.editText = ""
    root.aliasTarget = null
    root.hotkeyTarget = null
  }

  function _prefSet(row, value) {
    LauncherExtensions.setPref(root.configFound.ext.id, row.pref, value, err => {
      if (err !== "") root._say(err)
    })
  }

  // a button row of the Configure page (Clipboard: Clear history): the backend's action, after
  // the dialog when the row asks for one
  function _configButton(row) {
    const key = root.configFound ? root.configFound.cmd.key : ""
    if (key === "") return
    const action = { id: row.action, title: row.title, type: "backend", key: "", confirm: row.confirm }
    const ask = Actions.confirmSpec(action, row.title)
    const go = () => {
      LauncherExtensions.forget(key.split("/")[0])
      root._runBackend(key, row.action, "")
    }
    if (!ask) {
      go()
      return
    }
    root.close("confirm " + row.action)
    Qt.callLater(() => {
      const refused = Dialogs.ask(ask, go)
      if (refused !== "") console.warn("launcher: " + refused)
    })
  }

  function configActivate() {
    const row = root.currentConfig
    if (!row) return
    if (row.kind === "hotkey") {
      root.hotkeyMessage = ""
      root.hotkeyWarn = false
      KeyRecorder.start("launcher")
    } else if (row.kind === "alias" || row.kind === "text" || row.kind === "number") {
      root.editText = row.value === undefined ? "" : String(row.value)
      root.editing = row.id
    } else if (row.kind === "button") {
      root._configButton(row)
    } else if (row.kind === "toggle") {
      root._prefSet(row, !row.value)
    } else if (row.kind === "select") {
      root._prefSet(row, Configure.nextOption(row.options, row.value, 1))
    }
  }

  // ← → on a select row
  function configStep(delta) {
    const row = root.currentConfig
    if (row && row.kind === "select") root._prefSet(row, Configure.nextOption(row.options, row.value, delta))
  }

  function commitEdit() {
    const row = root.currentConfig
    const text = root.editText.trim()
    if (row && row.kind === "alias") {
      const why = root.aliasProblem(root.configFound.cmd.key, text)
      if (why !== "") return root._say(why)
    }
    root.editing = ""
    root.editText = ""
    if (!row) return
    if (row.kind === "alias") {
      LauncherExtensions.setAlias(root.configFound.cmd.key, text, err => { if (err !== "") root._say(err) })
    } else if (row.kind === "number") {
      const n = Number(text)
      if (text === "" || !isFinite(n)) root._say("That is not a number")
      else root._prefSet(row, n)
    } else {
      root._prefSet(row, text)
    }
  }

  function cancelEdit() {
    root.editing = ""
    root.editText = ""
    root.aliasTarget = null
  }

  // a key while recording the hotkey (ctrl, alt, meta = super, shift, Qt's key code)
  function recordKey(ctrl, alt, meta, shift, code) {
    const r = KeyRecorder.read(ctrl, alt, meta, shift, code)
    if (r.wait) return
    const app = root.hotkeyTarget
    const key = app ? app.id : root.configFound ? root.configFound.cmd.key : ""
    if (r.error) {
      if (app) return root._refuse(r.error)
      root.hotkeyMessage = r.error
      root.hotkeyWarn = true
      return
    }
    KeyRecorder.stop("launcher")
    if (r.cancel) return
    LauncherExtensions.setHotkey(key, r.remove ? "" : r.combo, res => {
      if (app && !res.ok) return root._refuse(res.reason)
      if (app) return root._say(r.remove ? "Hotkey removed" : "Saved: " + res.caps.join(" + "))
      root.hotkeyMessage = !res.ok ? res.reason : r.remove ? "Hotkey removed" : "Saved: " + res.caps.join(" + ")
      root.hotkeyWarn = !res.ok
    })
  }

  // the command an item belongs to ("" none): "ext/cmd/id" → "ext/cmd"
  function _commandOf(item) {
    if (item.kind === "command") return item.id
    const parts = item.key.split("/")
    return parts.length >= 3 ? parts[0] + "/" + parts[1] : ""
  }

  function act(index) {
    const item = root.current
    if (item && index >= item.actions.length) {
      const b = root.builtins[index - item.actions.length]
      root.closePanel()
      if (!b) return
      if (b.id === "enter") root.enter()
      else if (b.id === "configure") root.openConfigure(root._commandOf(item))
      else if (b.id === "favorite-add") root.favoriteOp("add", item.key)
      else if (b.id === "favorite-remove") root.favoriteOp("remove", item.key)
      else if (b.id === "favorite-up") root.favoriteOp("up", item.key)
      else if (b.id === "favorite-down") root.favoriteOp("down", item.key)
      else if (b.id === "alias") root.editAlias(item)
      else if (b.id === "hotkey") root.recordAppKey(item)
      else if (b.id === "forget") root.forget(item.key)
      return
    }
    const action = item ? item.actions[index] : null
    if (!action) return
    root.closePanel()
    const ask = Actions.confirmSpec(action, item.title)
    if (!ask) {
      root._execute(item, action)
      return
    }
    root.close("confirm " + action.id)
    Qt.callLater(() => {
      const refused = Dialogs.ask(ask, () => {
        // it may delete what the command lists: not shown again from memory
        LauncherExtensions.forget(root._commandOf(item).split("/")[0])
        root._execute(item, action)
      })
      if (refused !== "") console.warn("launcher: " + refused)
    })
  }

  function _execute(item, action) {
    const p = Actions.plan(action, root.nagi)
    // ↵'s action is an open: it counts
    if (action.id === item.actions[0].id) root._record(item)
    if (p.type === "run") {
      root.close("run " + item.key)
      Qt.callLater(() => root._run(p.line, p.argv))
    } else if (p.type === "copy") {
      root._copy(p.text)
      root._say("Copied")
    } else if (p.type === "mode") {
      // stays open on the same item; said only once it is written
      AppModes.set(item.id, p.target, why => root._say(why !== "" ? why : p.notice))
    } else if (p.type === "push") {
      root.enterList(p.title, p.items)
    } else if (p.type === "command") {
      root.openCommand(p.command)
    } else {
      const key = root._commandOf(item)
      if (key === "") return console.warn("launcher: '" + item.key + "' belongs to no command")
      root._runBackend(key, p.id, item.kind === "command" ? "" : item.id)
    }
  }

  // a backend action: it says what happened ({ notice, close }); the launcher closes unless
  // it answers close: false, or its command has keepOpen: then it goes back to the root at once
  function _runBackend(key, actionId, itemId) {
    console.info("launcher: action " + key + " " + actionId + (itemId ? " " + itemId : ""))
    const f = LauncherExtensions.find(key)
    const keep = f !== null && f !== undefined && f.cmd.keepOpen
    if (keep) root.home()
    LauncherExtensions.runAction(key, actionId, itemId, (error, value) => {
      if (error !== "") {
        if (root.open) root._say(error)
        return
      }
      if (typeof value.notice === "string" && value.notice !== "") {
        const u = value.undo
        const offer = root.open && value.close === false && u && typeof u.id === "string" && u.id !== ""
        if (offer) root.undo = { key: key, id: u.id, item: typeof u.item === "string" ? u.item : "" }
        if (root.open && value.close === false) root._say(value.notice, offer ? Theme.motion.launcherUndo : 0)
        else console.info("launcher: " + value.notice)
      }
      // closed before its list came again
      if (!root.open && value.close === false) LauncherExtensions.forget(key.split("/")[0])
      if (value.close !== false && !keep) root.close("action done")
      // what it did (a file to the trash) may change the root's lists
      else if (root.open) {
        LauncherExtensions.refresh(key)
        root._loadRecents()
      }
    })
    // an action that keeps the launcher open says so; others close at once
  }

  function _say(text, hold) {
    if (!root.open) return
    root.notice = text
    if (!hold) root.undo = null
    noticeTimer.interval = hold || Theme.motion.launcherCopied
    noticeTimer.restart()
  }

  // why a key was refused: long enough to be read
  function _refuse(text) {
    root.undo = null
    root._say(text, Theme.motion.launcherUndo)
  }

  // the footer's "Undo" (ctrl Z, or a click on the notice): the backend puts it back
  function undoLast() {
    const u = root.undo
    if (!u) return
    root.undo = null
    LauncherExtensions.runAction(u.key, u.id, u.item, (error, value) => {
      root._say(error !== "" ? error : typeof value.notice === "string" && value.notice !== "" ? value.notice : "Done")
      LauncherExtensions.refresh(u.key)
      root._loadRecents()
    })
  }

  Timer {
    id: noticeTimer
    interval: Theme.motion.launcherCopied
    onTriggered: {
      root.notice = ""
      root.undo = null
    }
  }

  Component {
    id: runner
    LauncherProcess {}
  }

  function _run(line, argv) {
    console.info("launcher: run " + line)
    runner.createObject(root, { line: line, command: argv }).running = true
  }

  function _copy(text) {
    Quickshell.execDetached(["wl-copy", "--", text])
    console.info("launcher: copied " + text.length + " characters")
  }

  // ------------------------------------------------------------ moving the window (47b)
  // SUPER + left button over it, as a window: Hyprland's bind (default/hypr/bindings.lua) says
  // where the pointer is. Monitor name → { x, y } on it, until the shell restarts; none: centred
  property var positions: ({})
  // the window there is: { monitor, x, y (as it shows), width, height, search (its height), screen }
  property var geometry: null
  property var _held: null
  property var _press: null

  function _place(at) {
    const next = Object.assign({}, root.positions)
    next[root.geometry.monitor] = at
    root.positions = next
  }

  // out of the centre of the monitor it is on now
  readonly property bool moved: geometry !== null && Place.moved(positions[geometry.monitor], geometry.centre)

  // back to the centre there; closed (`nagi launcher reset-position`): on the focused monitor
  function resetPosition() {
    const m = Hyprland.focusedMonitor
    const name = root.geometry ? root.geometry.monitor : m ? m.name : ""
    root._held = null
    if (root.positions[name] === undefined) return
    const next = Object.assign({}, root.positions)
    delete next[name]
    root.positions = next
    console.info("launcher: back to the centre of " + name)
  }

  function _pointerEvent(e) {
    const g = root.geometry
    if (!root.open || !g || e.what === "end") {
      if (root._held) console.info("launcher: moved to " + JSON.stringify(root.positions[g ? g.monitor : ""] || "the centre"))
      root._held = null
      return
    }
    if (e.what === "start") {
      const now = { x: e.x, y: e.y, time: Date.now() }
      const twice = Place.isDouble(root._press, now, Qt.styleHints.mouseDoubleClickInterval)
      root._press = twice ? null : now
      // twice on the search bar: back to the centre
      if (twice && e.y - g.screen.y - g.y < g.search) {
        root.resetPosition()
        return
      }
      root._held = Place.grab({ x: e.x - g.screen.x, y: e.y - g.screen.y }, g)
    } else if (root._held) {
      root._place(Place.follow(root._held, { x: e.x - g.screen.x, y: e.y - g.screen.y }, g, g.screen))
    }
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name !== "custom") return
      const e = Place.parse(event.data)
      if (e) return root._pointerEvent(e)
      // the launcher's keys (default/hypr/bindings.lua, 47b2): no process in between
      const k = Place.key(event.data)
      const refused = k ? root.commandLine(k.action, k.key) : ""
      if (refused !== "") console.warn("launcher: " + refused)
    }
  }

  // ------------------------------------------------------------ dragging out
  function dragStarted(item) {
    console.info("launcher: drag " + item.key + " (" + item.drag.kind + ")")
    root.closePanel()
    // it starts over the launcher; its DropArea says when it leaves and comes back
    root.dragInside = true
    root.dragging = true
  }

  // the drag is over the launcher's own window (its DropArea says so)
  property bool dragInside: false

  // let go: over another window, the launcher has done its part and closes (Qt reports the
  // drop action unreliably here, so where it ended decides); back over itself, it stays
  function dragFinished(item, dropAction) {
    const outside = !root.dragInside
    console.info("launcher: drag " + item.key + (outside ? " ended outside" : " came back"))
    root.dragging = false
    root.dragInside = false
    if (outside) root.close("dragged out")
  }

  // ------------------------------------------------------------ action panel (ctrl K)
  property bool panelOpen: false
  property string panelQuery: ""
  property int panelSelected: 0
  // the launcher's own actions (the panel's last section, and their shortcuts without it):
  // Favorites and Alias on the root's commands and items, Configure… on anything of a command,
  // Remove from Recent on what is kept. Move Up / Down while the favorites are shown in order
  readonly property var builtins: {
    const out = []
    if (!current || editing !== "") return out
    const add = (id, title, key, icon) => out.push({ id: id, title: title, key: key, icon: icon })
    if (current.enter) add("enter", "Go Inside", "tab", "arrow-right")
    const rootItem = current.kind !== "item" && (current.kind === "command" || root.rootItems.some(i => i.key === current.key))
    if (root.top.kind === "root" && root._favoritable(current)) {
      const at = root.favoriteKeys.indexOf(current.key)
      if (at < 0) add("favorite-add", "Add to Favorites", "ctrl shift f", "star")
      else {
        add("favorite-remove", "Remove from Favorites", "ctrl shift f", "star")
        if (!searching && at > 0) add("favorite-up", "Move Up", "", "chevron-down")
        if (!searching && at < root.favoriteKeys.length - 1) add("favorite-down", "Move Down", "", "chevron-down")
      }
    }
    if (rootItem) add("alias", LauncherExtensions.alias(Search.aliasKey(current)) === "" ? "Set Alias…" : "Change Alias…", "ctrl shift a", "tag")
    if (current.kind === "app") add("hotkey", (LauncherExtensions.caps["app/" + current.id] || []).length === 0 ? "Set Hotkey…" : "Change Hotkey…", "ctrl shift h", "keyboard")
    if (root._commandOf(current) !== "") add("configure", "Configure…", "ctrl shift o", "gear")
    if (root.frecency[current.key] !== undefined) add("forget", "Remove from Recent", "ctrl shift x", "history")
    return View.withoutTaken(out, current.actions)
  }
  readonly property var panelActions: panelOpen ? View.panel(current, panelQuery, builtins) : []

  // the index `act` takes for this key: the item's actions, then the launcher's (-1: none)
  function shortcutIndex(ctrl, shift, alt, letter) {
    if (!root.current) return -1
    return Actions.find(root.current.actions.concat(root.builtins), ctrl, shift, alt, letter)
  }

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

  // `nagi launcher status --json` (tests)
  function statusJson() {
    return JSON.stringify({
      open: root.open,
      timing: root.timing,
      focused: root.focused,
      dragging: root.dragging,
      position: root.geometry ? { x: root.geometry.x, y: root.geometry.y, moved: root.moved, monitor: root.geometry.monitor } : null,
      level: root.top.kind === "root" ? null : root.top.key,
      kind: root.top.kind,
      mode: root.mode,
      depth: root.depth,
      query: root.query,
      filter: root.filter,
      place: root.place ? root.place.id : "",
      selected: root.current ? root.current.key : null,
      items: root.configuring ? [] : root.items.map(i => i.item.key),
      titles: root.configuring ? [] : root.items.map(i => i.item.title),
      sections: root.rows.filter(r => r.type === "section").map(r => r.label),
      actions: root.current ? root.current.actions.map(a => a.id) : [],
      drag: root.current && root.current.drag ? root.current.drag.kind : null,
      pending: root.pending,
      error: root.error,
      errorKind: root.errorKind,
      detail: root.detailView !== null,
      notice: root.notice,
      undo: root.undo ? root.undo.id : null,
      total: root.total,
      configure: root.configuring ? { rows: root.configItems.map(r => r.id), titles: root.configItems.map(r => r.title),
        values: root.configItems.map(r => String(r.value)), keys: root.configItems.map(r => r.keys),
        description: root.configItems.map(r => r.description), recording: root.recording, editing: root.editing } : null,
      panel: root.panelOpen ? root.panelActions.map(a => a.id) : null,
      extensions: LauncherExtensions.ids(),
      caps: LauncherExtensions.caps,
      thumbnails: Object.values(LauncherThumbs.ready).filter(t => t !== "").length,
      apps: root.appItems.length,
      favorites: root.favoriteKeys,
      recent: root.recentKeys,
      aliasEditing: root.aliasTarget ? root.aliasTarget.key : null
    })
  }
}
