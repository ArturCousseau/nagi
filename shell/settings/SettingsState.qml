pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.dialogs
import "js/nav.js" as Nav
import "js/pages.js" as Pages
import "../js/command.js" as Command

// The settings window's state (docs/agents/settings.md, "The window"). SettingsWindow draws
// it. Everything goes through `bin/nagi`: the pages come from `nagi settings pages --json`,
// a page's values from `nagi settings values <page>`, a change is `nagi settings set`, a
// reset `nagi settings reset <page>` (after the Nagi dialog). Nothing here writes a file.
//   command(action, page)  `nagi settings open [page]` / `close`: "" or a warning
//   go(id)                 show a page (a sub-page shows its path and a way back)
//   back()                 a sub-page → its parent
//   set(row, text)         write a value (shown at once; a refusal puts it back)
//   activate(row)          a link or a button (a button with `confirm` asks first)
// The user's config files are watched while the window is open: a change made elsewhere
// (`nagi dock …`, an editor) reloads the page.
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"
  readonly property string configDir: Settings.configDir()

  // the page's column and, for a grid or a table, its wider box ({ x, width } in the page; PageView
  // says how wide the page is): every view takes its place from here
  property real pageWidth: 0
  readonly property var column: root._box(Theme.settings.columnMax)
  readonly property var wide: root._box(Math.max(Theme.settings.columnMax, Theme.settings.wideMax))
  function _box(max) {
    return Nav.columnBox(root.pageWidth, Theme.settings.width - Theme.settings.sidebarWidth, Theme.settings.columnWidth, max, Theme.settings.contentPaddingX)
  }

  property bool open: false
  property var pages: []
  property string page: ""              // the page shown
  property var values: ({})             // row id → { value } | { value: null } | { error }
  property bool valuesLoaded: false
  property var errors: ({})             // row id → why the last change was refused
  property string search: ""            // the sidebar's search field
  property string flashRow: ""          // a row reached from search, highlighted a moment
  property int picked: 0                // the highlighted search result (↑↓ in the field)
  property string hint: ""              // the `nagi` line of the hovered / focused row
  property int raiseCount: 0            // bumped when `open` finds the window already open
  property int changes: 0               // bumped when a watched file changes (BarView)
  property string _wanted: ""           // a page asked for before the pages were loaded

  readonly property bool busy: runProc.running || root._queue.length > 0   // a `nagi` command running or waiting
  readonly property var current: Nav.byId(root.pages, root.page)
  readonly property var path: Nav.pathOf(root.pages, root.page)
  readonly property string section: Nav.rootOf(root.pages, root.page)
  readonly property var topLevel: Nav.topLevel(root.pages)
  readonly property var groups: Nav.sidebar(root.pages, Pages.GROUPS)
  readonly property var results: Nav.search(root.pages, root.search, 50, Pages.GROUPS)

  // who is logged in and on which machine, read each time the window opens. Tests:
  // NAGI_TEST_USER / NAGI_TEST_HOST (nested only), so that no shot has the real ones
  readonly property bool _nested: Quickshell.env("NAGI_NESTED") === "1"
  readonly property string user: (root._nested && Quickshell.env("NAGI_TEST_USER")) || Quickshell.env("USER") || Quickshell.env("LOGNAME") || ""
  property string host: ""
  // the window's size at opening, in the focused monitor's free area
  property size windowSize: Qt.size(Theme.settings.width, Theme.settings.height)

  Component.onCompleted: root.loadPages()

  Process {
    id: hostProc
    command: ["uname", "-n"]
    stdout: StdioCollector { id: hostOut }
    onExited: root.host = (root._nested && Quickshell.env("NAGI_TEST_HOST")) || hostOut.text.trim()
  }

  // measures, then shows the window
  Process {
    id: roomProc
    command: ["hyprctl", "-j", "monitors"]
    stdout: StdioCollector { id: roomOut }
    onExited: {
      let list = []
      try { list = JSON.parse(roomOut.text) } catch (e) {}
      const free = Nav.freeArea(list.find(m => m.focused), Theme.size.bar)
      root.windowSize = Qt.size(Nav.fitSide(Theme.settings.width, free.width, Theme.settings.screenMargin),
                                Nav.fitSide(Theme.settings.height, free.height, Theme.settings.screenMargin))
      if (root._opening) root.open = true
      root._opening = false
    }
  }
  property bool _opening: false

  // ------------------------------------------------------------ commands

  function command(action, id) {
    if (action === "close") {
      root._opening = false
      root.open = false
      return ""
    }
    if (action !== "open") return "unknown action '" + action + "' (open, close)"
    let warning = ""
    if (id !== "" && !Nav.byId(root.pages, id)) id = Pages.resolveId(id)   // an old id
    if (id !== "") {
      if (root.pages.length === 0) root._wanted = id
      else if (Nav.byId(root.pages, id)) root.go(id)
      else warning = "no page '" + id + "'"
    }
    if (root.page === "" && root.pages.length > 0) root.go(root.topLevel[0].id)
    if (root.open) root.raiseCount++
    else {
      root._opening = true
      hostProc.running = true
      roomProc.running = true
    }
    root.loadPages()
    console.info("settings: open " + (root.page || id || "(loading)") + (warning ? " (" + warning + ")" : ""))
    return warning
  }

  function json() {
    return JSON.stringify({
      open: root.open,
      page: root.page,
      path: root.path.map(p => p.title),
      search: root.search,
      values: root.values,
      errors: root.errors
    })
  }

  function go(id) {
    if (!Nav.byId(root.pages, id)) id = Pages.resolveId(id)
    if (!Nav.byId(root.pages, id)) return
    root.search = ""
    if (id === root.page) return
    root.page = id
    root.values = ({})
    root.valuesLoaded = false
    root.errors = ({})
    root.hint = ""
    root.loadValues()
  }

  function back() {
    const c = root.current
    if (c && c.parent) root.go(c.parent)
  }

  // a search result: its page, and the row flashes
  function reach(result) {
    root.go(result.page)
    root.search = ""
    root.flashRow = result.row || ""
  }

  function rowName(row) {
    return Nav.rowName(root.current, row)
  }

  function valueOf(row) {
    const v = root.values[row.id]
    return v && v.value !== undefined ? v.value : null
  }

  function set(row, text) {
    const page = root.page
    const old = root.valueOf(row)
    if (String(old) === String(text)) return
    const v = Object.assign({}, root.values)
    // the entry's other fields (a select's options) stay: the control isn't rebuilt
    v[row.id] = Object.assign({}, v[row.id] || {}, { value: String(text) })
    root.values = v
    const e = Object.assign({}, root.errors)
    delete e[row.id]
    root.errors = e
    // a read already under way saw the old value: its result is dropped
    if (valuesProc.running) valuesProc.stale = true
    root.hint = Nav.rowCommand(root.current, Nav.withOptions(row, root.values[row.id]), text)
    root.run(["settings", "set", root.rowName(row), String(text)], (code, out) => {
      if (code !== 0 && root.page === page) {
        const e2 = Object.assign({}, root.errors)
        e2[row.id] = out.replace(/^nagi: (settings: )?/, "").replace(new RegExp("^" + root.rowName(row) + ": "), "")
        root.errors = e2
        console.info("settings: refused: " + out)
      }
      root.loadValues()
    })
  }

  // `text`: what is written in the row's box (`prompt`), its command's {value}
  function activate(row, text) {
    if (row.type === "link" && row.page) {
      root.go(row.page)
      return
    }
    const words = Command.split(row.command || "")
    if (!words || words[0] !== "nagi") return
    const args = words.slice(1).map(w => w === "{value}" ? String(text || "") : w)
    const go = () => {
      root._setError(row, "")
      // one that ends the shell (`detached`) is not its child to wait for
      if (row.detached) Quickshell.execDetached([root.nagi].concat(args))
      else root.run(args, (code, out) => {
        if (code !== 0) root._setError(row, out.replace(/^nagi: /, ""))
        root.loadValues()
      })
    }
    if (row.type === "button" && row.confirm) {
      const err = Dialogs.ask({ title: row.confirm.title, button: row.confirm.button, detail: row.confirm.detail || "",
                                destructive: row.confirm.destructive }, go)
      if (err) console.warn("settings: " + err)
    } else go()
  }

  function _setError(row, why) {
    if (why === "" && root.errors[row.id] === undefined) return
    const e = Object.assign({}, root.errors)
    if (why === "") delete e[row.id]
    else e[row.id] = why
    root.errors = e
  }

  // a search result that isn't shown now (`when`): the row that would show it
  onFlashRowChanged: root._land()
  onValuesLoadedChanged: root._land()
  function _land() {
    if (root.flashRow !== "" && root.valuesLoaded && root.current) root.flashRow = Nav.landing(root.current, root.flashRow, root.values)
  }

  // a page with something to reset: a key, or a command row with a default
  function canReset(page) {
    if (!page) return false
    return Pages.rowsOf(page).some(r => Pages.VALUE_TYPES.indexOf(r.type) >= 0 && (r.key || r.default !== undefined))
  }

  function askReset() {
    const page = root.current
    if (!root.canReset(page)) return
    const err = Dialogs.ask({
      title: "Reset " + page.title + " to its defaults?",
      button: "Reset",
      detail: "Every setting on this page goes back to its default."
    }, () => root.run(["settings", "reset", page.id], () => root.loadValues()))
    if (err) console.warn("settings: " + err)
  }

  // ------------------------------------------------------------ processes

  // `nagi <args>`, one at a time, in order; then(code, output)
  property var _queue: []

  function run(args, then) {
    root._queue = root._queue.concat([{ args: args, then: then || null }])
    if (!runProc.running) root._next()
  }

  function _next() {
    if (root._queue.length === 0) return
    runProc.command = [root.nagi].concat(root._queue[0].args)
    runProc.running = true
  }

  Process {
    id: runProc
    stdout: StdioCollector { id: runOut }
    stderr: StdioCollector { id: runErr }
    onExited: code => {
      const job = root._queue[0]
      root._queue = root._queue.slice(1)
      const out = (code === 0 ? runOut.text : runErr.text || runOut.text).trim()
      console.info("settings: nagi " + job.args.join(" ") + " → " + code + (out ? " (" + out.split("\n")[0] + ")" : ""))
      if (job.then) job.then(code, out)
      root._next()
    }
  }

  function loadPages() {
    if (pagesProc.running) {
      root._pagesAgain = true
      return
    }
    pagesProc.running = true
  }
  property bool _pagesAgain: false
  property string _pagesText: ""

  Process {
    id: pagesProc
    command: [root.nagi, "settings", "pages", "--json"]
    stdout: StdioCollector { id: pagesOut }
    stderr: StdioCollector { id: pagesErr }
    onExited: code => {
      if (pagesErr.text.trim() !== "") console.warn(pagesErr.text.trim().split("\n").join(" / "))
      let list = null
      try { list = JSON.parse(pagesOut.text) } catch (e) {}
      if (code === 0 && Array.isArray(list)) {
        // the same pages: nothing is rebuilt
        if (pagesOut.text !== root._pagesText) root.pages = list
        root._pagesText = pagesOut.text
        const wanted = root._wanted
        root._wanted = ""
        if (wanted && Nav.byId(list, wanted)) root.go(wanted)
        else if (wanted) console.warn("settings: no page '" + wanted + "'")
        if (!Nav.byId(list, root.page) && list.length > 0) {
          root.page = ""
          root.go(Nav.topLevel(list)[0].id)
        } else root.loadValues()
      } else console.warn("settings: `nagi settings pages` failed (" + code + ")")
      if (root._pagesAgain) {
        root._pagesAgain = false
        pagesProc.running = true
      }
    }
  }

  function loadValues() {
    if (root.page === "" || !root.open) return
    if (valuesProc.running) {
      root._valuesAgain = true
      return
    }
    valuesProc.forPage = root.page
    valuesProc.stale = false
    valuesProc.command = [root.nagi, "settings", "values", root.page]
    valuesProc.running = true
  }
  property bool _valuesAgain: false

  Process {
    id: valuesProc
    property string forPage: ""
    property bool stale: false     // a change was made while it ran
    stdout: StdioCollector { id: valuesOut }
    stderr: StdioCollector { id: valuesErr }
    onExited: code => {
      let v = null
      try { v = JSON.parse(valuesOut.text) } catch (e) {}
      if (valuesProc.stale) root._valuesAgain = true
      else if (code === 0 && v && valuesProc.forPage === root.page) {
        root.values = v
        root.valuesLoaded = true
      } else if (code !== 0) {
        root.valuesLoaded = true
        console.warn("settings: values of " + valuesProc.forPage + ": " + valuesErr.text.trim())
      }
      if (root._valuesAgain || valuesProc.forPage !== root.page) {
        root._valuesAgain = false
        root.loadValues()
      }
    }
  }

  // a page with `refresh` (seconds): its values read again that often while it is shown
  // (the window open); a change being written waits for its own reload
  Timer {
    interval: root.current && root.current.refresh ? root.current.refresh * 1000 : 1000
    running: root.open && !!root.current && !!root.current.refresh && root.valuesLoaded
    repeat: true
    onTriggered: if (!runProc.running && root._queue.length === 0) root.loadValues()
  }

  onOpenChanged: {
    if (root.open) root.loadValues()
    else {
      root.search = ""
      root.hint = ""
    }
  }

  // ------------------------------------------------------------ watching the files

  Timer {
    id: debounce
    interval: 150
    onTriggered: {
      for (const f of [settingsFile, dockFile, hyprFile, barFile, themeFile, keysFile, launcherFile]) f.reload()
      root.changes++
      root.loadValues()
    }
  }

  Timer {
    id: pagesDebounce
    interval: 150
    onTriggered: root.loadPages()
  }

  component Watched: FileView {
    watchChanges: root.open
    printErrors: false
    onFileChanged: debounce.restart()
  }

  Watched { id: settingsFile; path: root.configDir + "/settings.json" }
  Watched { id: dockFile; path: root.configDir + "/dock.json" }
  Watched { id: hyprFile; path: root.configDir + "/hypr.json" }
  Watched { id: barFile; path: root.configDir + "/bar.json" }
  Watched { id: themeFile; path: root.configDir + "/theme.json" }
  Watched { id: keysFile; path: root.configDir + "/keys.json" }
  Watched { id: launcherFile; path: root.configDir + "/launcher.json" }
  // a file that doesn't exist yet: its folder shows it appear
  Watched { path: root.configDir }
  FileView {
    path: root.configDir + "/settings-pages"
    watchChanges: root.open
    printErrors: false
    onFileChanged: pagesDebounce.restart()
  }
}
