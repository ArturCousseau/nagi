pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import qs
import "js/manifest.js" as Manifest
import "js/items.js" as Items
import "js/actions.js" as Actions
import "js/watch.js" as Watch

// The launcher's extensions (docs/agents/launcher-extensions.md): which there are (`nagi
// launcher ext list --json`, read at startup and when a folder of theirs changes: LauncherWatch),
// the shortcuts' key caps, the user's preferences (launcher.json) and the backends' runs. The launcher says what it
// wants ([{ key: "ext/cmd", query, filter, context }]); each run is its own process, starts
// the command's debounce after the last change and is cancelled when what is wanted
// changes. A run that fails, times out or answers anything but the contract gives that
// command an error (shown where its items would be) and one warning: the launcher and the
// other extensions go on.
// The last answer of each command's start (no search) is kept in memory (47b2) and shown at once
// the next time, while its backend runs again; what comes replaces it only if it is different.
// Never kept: an extension's with secrets. Nothing of it is written to a disk.
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"
  readonly property string runner: Quickshell.shellDir + "/../bin/nagi-launcher-run"

  property var list: []          // usable ones (manifest.js parse)
  property bool scanned: false
  property var caps: ({})        // "ext/cmd" → key caps of its shortcut
  // "ext/cmd" → the last finished run, what is on screen: { sig, query, filter, place, items, all
  // (what a local search looks in, [] the items), detail, total, watch, until, text (the answer
  // as it came), error, kind, stale (to be asked again), held (nothing of its `until` changed) }
  property var cache: ({})
  readonly property int askAgainMs: 120
  property var _kept: ({})       // "ext/cmd context" → such an entry, a command's start

  property var _wanted: []
  property string _signature: "[]"
  property var _runs: ({})       // "ext/cmd" → LauncherRun
  property var _timers: ({})
  property var _said: ({})

  function ext(id) {
    return root.list.find(e => e.id === id) || null
  }

  function ids() {
    return root.list.map(e => e.id)
  }

  // "ext/cmd" or "ext" → { ext, cmd } or null
  function find(key) {
    return Manifest.find(root.list, key)
  }

  function scan() {
    root._again(scanner)
    root._readCaps()
    userConfig.reload()
  }

  function _readCaps() {
    root._again(capsReader)
  }

  // one more run when it is done, if it is running (it may have read before the change)
  function _again(process) {
    process.again = process.running
    if (!process.running) process.running = true
  }

  Connections {
    target: LauncherWatch
    function onChanged(kind) {
      if (kind === "extensions") {
        root._kept = ({})        // a backend may have changed
        root.scan()
      } else if (kind === "again") root._again(scanner)
      else if (kind === "shortcuts") root._readCaps()
    }
    // not watching for a moment: nothing is known to hold
    function onRunningChanged() { if (!LauncherWatch.running) root._doubt() }
    function onEnded(path) {
      for (const e of Object.values(root._kept)) {
        if (!Watch.ends(e.until, path)) continue
        e.held = false
        e.stale = true
      }
      for (const w of root._wanted) {
        const c = root.cache[w.key]
        if (c && Watch.ends(c.until, path)) root.refresh(w.key)
      }
    }
  }

  function _doubt() {
    for (const e of Object.values(root._kept)) e.held = false
  }

  // Hyprland read its config again: a shortcut may be taken, or free
  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name === "configreloaded") rebind.restart()
    }
  }

  Timer {
    id: rebind
    interval: 400
    onTriggered: root._readCaps()
  }

  function _warnOnce(line, info) {
    if (root._said[line]) return
    root._said[line] = true
    if (info) console.info(line)
    else console.warn(line)
  }

  // ------------------------------------------------------------ preferences
  readonly property string configPath: Settings.configDir() + "/launcher.json"
  property var _user: ({})

  FileView {
    id: userConfig
    path: root.configPath
    blockLoading: true
    printErrors: false
    watchChanges: true
    onFileChanged: reload()
    onLoaded: {
      try {
        const v = JSON.parse(text())
        root._user = v !== null && typeof v === "object" ? v : {}
        root._doubt()   // the preferences are in it
      } catch (e) {
        console.warn("launcher: " + root.configPath + ": " + e.message)
        root._user = {}
      }
    }
    onLoadFailed: root._user = {}
  }

  function preferences(e) {
    const all = root._user.extensions
    const mine = all && typeof all === "object" && all[e.id] && typeof all[e.id] === "object" ? all[e.id].preferences : null
    return Manifest.preferences(e, mine)
  }

  // aliases (launcher.json): "ext/cmd" or a root item's key → alias
  readonly property var aliases: _user.aliases && typeof _user.aliases === "object" ? _user.aliases : ({})

  function alias(key) {
    return typeof root.aliases[key] === "string" ? root.aliases[key] : ""
  }

  // `nagi launcher …`, and any other `nagi …`, for the Configure page: done(code, stdout, stderr)
  function cli(args, done) {
    root.command(["launcher"].concat(args), done)
  }

  function command(args, done) {
    const p = cliRun.createObject(root, { command: [root.nagi].concat(args) })
    p.finished.connect((code, out, err) => {
      p.destroy()
      done(code, out, err)
    })
    p.running = true
  }

  function setPref(extId, id, value, done) {
    root.cli(["config", "pref", extId, id, JSON.stringify(value)], (code, out, err) => {
      if (code === 0) userConfig.reload()
      done(code === 0 ? "" : err.trim().replace(/^nagi: /, "") || "failed")
    })
  }

  function setAlias(key, alias, done) {
    root.cli(["config", "alias", key, alias === "" ? "none" : alias], (code, out, err) => {
      if (code === 0) userConfig.reload()
      done(code === 0 ? "" : err.trim().replace(/^nagi: /, "") || "failed")
    })
  }

  // done({ ok, combo, caps, reason }): the conflict check is the answer's
  function setHotkey(key, keys, done) {
    root.command(["keys", "set", key, keys === "" ? "none" : keys, "--json"], (code, out, err) => {
      let r = { ok: false, reason: err.trim().replace(/^nagi: /, "") || "failed", caps: [] }
      try {
        r = JSON.parse(out)
      } catch (e) {}
      if (r.ok) {
        root._readCaps()
      }
      done(r)
    })
  }

  Component {
    id: cliRun
    Process {
      id: p
      signal finished(int code, string out, string err)
      stdout: StdioCollector { id: o }
      stderr: StdioCollector { id: e }
      onExited: code => p.finished(code, o.text, e.text)
    }
  }

  // ------------------------------------------------------------ runs
  function _sig(w) {
    return w.context + "\n" + w.query + "\n" + (w.filter || "") + "\n" + (w.limit || 0) + "\n" + (w.place || "") + "\n" + (w.tile ? w.tile.width + "x" + w.tile.height : "")
  }

  // how many items each command is asked for: Manifest.LIMIT, then more as the list is
  // scrolled (more()); a new search or filter starts again at LIMIT
  property var _limits: ({})
  property var _rawWanted: []
  property var _dirty: ({})

  function _limitFor(r) {
    let l = root._limits[r.key]
    if (!l || l.query !== r.query || l.filter !== r.filter || l.place !== r.place) {
      l = { limit: Manifest.LIMIT, query: r.query, filter: r.filter, place: r.place }
      root._limits[r.key] = l
    }
    return l.limit
  }

  // the list reached its end and the last answer was a full page: ask for another
  function more(key) {
    const l = root._limits[key]
    const c = root.cache[key]
    if (!l || !c || c.items.length < l.limit || l.limit >= Manifest.MAX_LIMIT) return
    l.limit = Math.min(Manifest.MAX_LIMIT, l.limit + Manifest.LIMIT)
    root._signature = ""
    root.want(root._rawWanted)
  }

  // the folder a command shows changed: run it again at once (the old items stay until the
  // new ones come, so nothing flickers)
  function refresh(key) {
    if (!root._wanted.some(w => w.key === key)) return
    if (root._runs[key]) root._dirty[key] = true
    else root._start(key)
  }

  function want(raw) {
    root._rawWanted = raw
    const requests = raw.map(r => Object.assign({}, r, { limit: r.context === "command" ? root._limitFor(r) : r.limit || Manifest.LIMIT }))
    const signature = JSON.stringify(requests)
    if (signature === root._signature) return
    root._signature = signature
    root._wanted = requests
    for (const key of Object.keys(root._runs)) {
      const w = requests.find(r => r.key === key)
      if (!w || root._sig(w) !== root._runs[key].key) {
        root._runs[key].cancel()
        delete root._runs[key]
      }
    }
    for (const key of Object.keys(root._timers)) {
      if (!requests.some(r => r.key === key)) {
        root._timers[key].destroy()
        delete root._timers[key]
      }
    }
    for (const w of requests) {
      const found = root.find(w.key)
      if (!found || found.ext.builtin !== "") continue
      const kept = root._kept[root._start0(w)]
      let c = root.cache[w.key]
      if (kept && kept.sig === root._sig(w) && c !== kept) {
        root._show(w.key, kept)
        c = kept
      }
      if (c && c.sig === root._sig(w) && !c.stale) continue
      if (root._runs[w.key] && root._runs[w.key].key === root._sig(w)) continue
      // the first run of a command, or of a place in it, at once; later ones (typing) after its debounce
      // one that is shown from memory is asked again once it is on screen
      const wait = c && c.stale && c.sig === root._sig(w) ? root.askAgainMs : c && c.place === (w.place || "") ? found.cmd.debounceMs : 0
      if (!root._timers[w.key]) root._timers[w.key] = timer.createObject(root, { key: w.key })
      root._timers[w.key].interval = Math.max(1, wait)
      root._timers[w.key].restart()
    }
  }

  // the launcher opened or closed: only the commands' starts are kept, to be asked again (files
  // may have changed) unless they said until when they hold and that is being watched
  function reset() {
    root.want([])
    root.cache = ({})
    root._limits = ({})
    for (const e of Object.values(root._kept)) e.stale = !(e.held && LauncherWatch.covers(e.until))
  }

  // an extension's kept answers go (its data was deleted: `nagi clipboard wipe`); "" everyone's
  function forget(extId) {
    const kept = {}
    for (const k of Object.keys(root._kept)) if (extId !== "" && k.split("/")[0] !== extId) kept[k] = root._kept[k]
    root._kept = kept
  }

  // where a command's start is kept ("" it isn't one, or it is not to be kept)
  function _start0(w) {
    const found = root.find(w.key)
    if (!found || found.ext.hasSecrets || w.query !== "" || w.place || w.limit > Manifest.LIMIT) return ""
    const first = found.cmd.filters.length > 0 ? found.cmd.filters[0].id : ""
    return (w.filter || first) === first ? w.key + " " + w.context : ""
  }

  function _show(key, entry) {
    const next = Object.assign({}, root.cache)
    next[key] = entry
    root.cache = next
  }

  // ------------------------------------------------------------ watching a folder
  // an answer may say which folder it lists (`watch`): inotify tells when it changes, only
  // while that command is on screen (no polling)
  readonly property string watchPath: {
    for (const w of root._wanted) {
      const c = root.cache[w.key]
      if (w.context === "command" && c && c.watch !== "") return c.watch
    }
    return ""
  }

  // the command is read when it starts: a new folder stops it and starts another
  onWatchPathChanged: {
    watcher.running = false
    kick.restart()
  }

  Timer {
    id: kick
    interval: 150
    onTriggered: watcher.running = root.watchPath !== ""
  }

  Process {
    id: watcher
    command: ["setpriv", "--pdeathsig", "TERM", "inotifywait", "-m", "-q", "-e", "create,delete,moved_to,moved_from,close_write,move_self,delete_self",
              "--format", "%e", root.watchPath]
    stdout: SplitParser {
      onRead: data => {
        settle.restart()
        // the folder itself went away or gave its name to another: this watch is of the old one
        if (data.indexOf("_SELF") >= 0) {
          watcher.running = false
          kick.restart()
        }
      }
    }
  }

  Timer {
    id: settle
    interval: 250
    onTriggered: {
      for (const w of root._wanted) {
        const c = root.cache[w.key]
        if (c && c.watch !== "" && c.watch === root.watchPath) root.refresh(w.key)
      }
    }
  }

  function _start(key) {
    const w = root._wanted.find(r => r.key === key)
    const found = root.find(key)
    if (!w || !found || root._runs[key]) return
    const sig = root._sig(w)
    const req = Manifest.request(found.cmd, { context: w.context, query: w.query, filter: w.filter, place: w.place, tile: w.tile,
                                             limit: w.limit, preferences: root.preferences(found.ext) })
    const run = runner.createObject(root, { key: sig, command: Manifest.argv(found.ext, found.cmd, req, root.runner) })
    const since = Date.now()
    run.done.connect((code, out, err) => root._finished(found, w, sig, code, out, err, since))
    root._runs[key] = run
    run.running = true
  }

  function _finished(found, w, sig, code, out, err, since) {
    const key = found.cmd.key
    if (root._runs[key] && root._runs[key].key === sig) delete root._runs[key]
    const shown = root.cache[key]
    if (code === 0 && shown && shown.sig === sig && shown.error === "" && shown.text === out) {
      // the same as is on screen: nothing to draw
      shown.stale = false
      shown.held = root._holds(shown.until, since)
    } else root._answered(found, w, sig, code, out, err, since)
    if (root._dirty[key]) {
      delete root._dirty[key]
      root._start(key)
      return
    }
    // a new answer may have come while one was waiting: start the next if it changed
    const now = root._wanted.find(x => x.key === key)
    if (now && root._sig(now) !== sig && root._timers[key] && !root._timers[key].running) root._start(key)
  }

  // nothing the answer depends on changed since its run began, and a change will be seen
  function _holds(until, since) {
    return until.length > 0 && LauncherWatch.covers(until) && LauncherWatch.since < since && !(LauncherWatch.last[0] >= since && Watch.ends(until, LauncherWatch.last[1]))
  }

  function _answered(found, w, sig, code, out, err, since) {
    const key = found.cmd.key
    const r = Manifest.interpret(found.cmd, code, out, err, w.limit)
    const warn = m => root._warnOnce("launcher: extension " + found.ext.id + ": " + m)
    if (r.error) warn(found.cmd.id + ": " + r.error)
    const value = r.value || {}
    const items = list => Items.fromRaws(key, list, Actions.list, warn, found.cmd.tint).map(i => root.withKeys(found.cmd, i))
    const until = (Array.isArray(value.until) ? value.until : []).filter(p => typeof p === "string" && p.charAt(0) === "/")
    const entry = {
      sig: sig, query: w.query, filter: w.filter || "", place: w.place || "",
      items: r.error ? [] : items(value.items),
      all: r.error ? [] : items(value.all),
      detail: r.error ? null : Items.detail(value.detail),
      total: typeof value.total === "number" ? value.total : -1,
      watch: typeof value.watch === "string" && value.watch.charAt(0) === "/" ? value.watch : "",
      error: r.error || "", kind: r.kind || "",
      text: out, until: until, stale: false, held: root._holds(until, since)
    }
    const at = root._start0(w)
    if (at !== "") {
      if (entry.error === "") root._kept[at] = entry
      else delete root._kept[at]
      if (until.length > 0) LauncherWatch.add(until)
    }
    root._show(key, entry)
  }

  // the command's `actionKeys` over an item's actions
  function withKeys(cmd, item) {
    return Object.assign({}, item, { actions: Actions.withKeys(item.actions, cmd.actionKeys) })
  }

  // a backend action (or an action command): one run, its answer to `done(error, value)`
  function runAction(key, actionId, itemId, done) {
    const found = root.find(key)
    if (!found) return done("no command '" + key + "'", {})
    const req = Manifest.request(found.cmd, { context: "action", action: actionId, item: itemId,
                                             preferences: root.preferences(found.ext) })
    const run = runner.createObject(root, { key: "action", command: Manifest.argv(found.ext, found.cmd, req, root.runner) })
    run.done.connect((code, out, err) => {
      const r = Manifest.interpret(found.cmd, code, out, err)
      if (r.error) root._warnOnce("launcher: extension " + found.ext.id + ": " + actionId + ": " + r.error)
      done(r.error || "", r.value || {})
    })
    run.running = true
  }

  Component {
    id: timer
    Timer {
      property string key: ""
      onTriggered: root._start(key)
    }
  }

  Component {
    id: runner
    LauncherRun {}
  }

  // ------------------------------------------------------------ the list
  Process {
    id: scanner
    property bool again: false
    command: [root.nagi, "launcher", "ext", "list", "--json"]
    stdout: StdioCollector { id: found }
    stderr: StdioCollector { id: failed }
    onExited: code => {
      let entries = []
      try {
        if (code !== 0) throw new Error(failed.text.trim() || "exited with " + code)
        entries = JSON.parse(found.text)
      } catch (e) {
        console.warn("launcher: can't list the extensions: " + e.message)
      }
      const usable = []
      for (const entry of Array.isArray(entries) ? entries : []) {
        const p = Manifest.parse(entry)
        if (!p.ext) {
          root._warnOnce("launcher: extension " + entry.id + " not loaded: " + p.error, p.error.indexOf("requires ") === 0)
          continue
        }
        for (const w of p.warnings) root._warnOnce("launcher: extension " + entry.id + ": " + w)
        if (entry.overrides) root._warnOnce("launcher: extension " + entry.id + " (" + entry.source + ") overrides the " + entry.overrides + " one", true)
        usable.push(p.ext)
      }
      const sig = JSON.stringify(usable)
      if (sig !== JSON.stringify(root.list)) root.list = usable
      root.scanned = true
      if (again) Qt.callLater(() => root._again(scanner))
    }
  }

  Process {
    id: capsReader
    property bool again: false
    command: [root.nagi, "keys", "caps"]
    stdout: StdioCollector { id: capsOut }
    onExited: code => {
      if (again) Qt.callLater(() => root._again(capsReader))
      if (code !== 0) return
      try {
        const caps = JSON.parse(capsOut.text)
        if (JSON.stringify(caps) !== JSON.stringify(root.caps)) root.caps = caps
      } catch (e) {
        root.caps = ({})
      }
    }
  }

  Component.onCompleted: {
    scan()
    LauncherWatch.start()
  }
}
