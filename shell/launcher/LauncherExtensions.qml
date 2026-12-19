pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "js/manifest.js" as Manifest
import "js/items.js" as Items
import "js/actions.js" as Actions

// The launcher's extensions (docs/agents/launcher-extensions.md): which there are (`nagi
// launcher ext list --json`, read at startup and on every open), the shortcuts' key caps,
// the user's preferences (launcher.json) and the backends' runs. The launcher says what it
// wants ([{ key: "ext/cmd", query, filter, context }]); each run is its own process, starts
// the command's debounce after the last change and is cancelled when what is wanted
// changes. A run that fails, times out or answers anything but the contract gives that
// command an error (shown where its items would be) and one warning: the launcher and the
// other extensions go on.
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"
  readonly property string runner: Quickshell.shellDir + "/../bin/nagi-launcher-run"

  property var list: []          // usable ones (manifest.js parse)
  property bool scanned: false
  property var caps: ({})        // "ext/cmd" → key caps of its shortcut
  // "ext/cmd" → { sig, query, filter, items, value, error, kind }: the last finished run
  property var cache: ({})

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
    if (!scanner.running) scanner.running = true
    if (!capsReader.running) capsReader.running = true
    userConfig.reload()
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
    onLoaded: {
      try {
        const v = JSON.parse(text())
        root._user = v !== null && typeof v === "object" ? v : {}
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

  // ------------------------------------------------------------ runs
  function _sig(w) {
    return w.context + "\n" + w.query + "\n" + (w.filter || "")
  }

  function want(requests) {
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
      const c = root.cache[w.key]
      if (c && c.sig === root._sig(w)) continue
      if (root._runs[w.key] && root._runs[w.key].key === root._sig(w)) continue
      // the first run of a command at once; later ones (typing) after its debounce
      const wait = c ? found.cmd.debounceMs : 0
      if (!root._timers[w.key]) root._timers[w.key] = timer.createObject(root, { key: w.key })
      root._timers[w.key].interval = Math.max(1, wait)
      root._timers[w.key].restart()
    }
  }

  // forget everything (the launcher opened or closed: files may have changed)
  function reset() {
    root.want([])
    root.cache = ({})
  }

  function _start(key) {
    const w = root._wanted.find(r => r.key === key)
    const found = root.find(key)
    if (!w || !found || root._runs[key]) return
    const sig = root._sig(w)
    const req = Manifest.request(found.cmd, { context: w.context, query: w.query, filter: w.filter,
                                             preferences: root.preferences(found.ext) })
    const run = runner.createObject(root, { key: sig, command: Manifest.argv(found.ext, found.cmd, req, root.runner) })
    run.done.connect((code, out, err) => root._finished(found, w, sig, code, out, err))
    root._runs[key] = run
    run.running = true
  }

  function _finished(found, w, sig, code, out, err) {
    const key = found.cmd.key
    if (root._runs[key] && root._runs[key].key === sig) delete root._runs[key]
    const r = Manifest.interpret(found.cmd, code, out, err)
    const warn = m => root._warnOnce("launcher: extension " + found.ext.id + ": " + m)
    if (r.error) warn(found.cmd.id + ": " + r.error)
    const value = r.value || {}
    const next = Object.assign({}, root.cache)
    next[key] = {
      sig: sig, query: w.query, filter: w.filter || "",
      items: r.error ? [] : Items.fromRaws(key, value.items, Actions.list, warn),
      detail: r.error ? null : Items.detail(value.detail),
      error: r.error || "", kind: r.kind || ""
    }
    root.cache = next
    // a new answer may have come while one was waiting: start the next if it changed
    const now = root._wanted.find(x => x.key === key)
    if (now && root._sig(now) !== sig && root._timers[key] && !root._timers[key].running) root._start(key)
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
    }
  }

  Process {
    id: capsReader
    command: [root.nagi, "launcher", "caps"]
    stdout: StdioCollector { id: capsOut }
    onExited: code => {
      if (code !== 0) return
      try {
        root.caps = JSON.parse(capsOut.text)
      } catch (e) {
        root.caps = ({})
      }
    }
  }

  Component.onCompleted: scan()
}
