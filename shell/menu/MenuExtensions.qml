pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "js/extension.js" as Extension
import "js/items.js" as Items
import "js/actions.js" as Actions

// The external extensions (docs/agents/menu.md): which there are (`nagi menu extension
// list`, read at startup and on every open) and their runs. The menu says what it wants
// ([{ id, query, context }]); a run starts motion.menuDebounce after the last change, one
// per extension, in its own process, and is cancelled when its query changes. A run that
// fails, times out or answers anything but the contract gives no items and one warning.
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  property var list: []          // usable ones (js/extension.js parse)
  property bool scanned: false
  // id → { key, query, items }: the last finished run
  property var cache: ({})

  property var _wanted: []
  property string _signature: "[]"
  property var _runs: ({})       // id → MenuExtensionRun
  property var _said: ({})

  function ext(id) {
    return root.list.find(e => e.id === id) || null
  }

  function ids() {
    return root.list.map(e => e.id)
  }

  function scan() {
    if (!scanner.running) scanner.running = true
  }

  function _key(w) {
    return w.context + "\n" + w.query
  }

  function want(requests) {
    const signature = JSON.stringify(requests)
    if (signature === root._signature) return
    root._signature = signature
    root._wanted = requests
    for (const id of Object.keys(root._runs)) {
      const w = requests.find(r => r.id === id)
      if (!w || root._key(w) !== root._runs[id].key) {
        root._runs[id].cancel()
        delete root._runs[id]
      }
    }
    if (requests.length > 0) debounce.restart()
    else debounce.stop()
  }

  // forget everything (the menu opened or closed: files may have changed)
  function reset() {
    root.want([])
    root.cache = ({})
  }

  function _start() {
    for (const w of root._wanted) {
      const e = root.ext(w.id)
      const key = root._key(w)
      if (!e || root._runs[w.id] || (root.cache[w.id] && root.cache[w.id].key === key)) continue
      const run = runner.createObject(root, { extId: w.id, key: key, command: Extension.command(e, w.query, w.context) })
      run.done.connect((code, out, err) => root._finished(e, w.query, key, code, out, err))
      root._runs[w.id] = run
      run.running = true
    }
  }

  function _finished(e, query, key, code, out, err) {
    delete root._runs[e.id]
    const r = Extension.interpret(e, code, out, err)
    const warn = m => console.warn("menu: extension " + e.id + ": " + m)
    if (r.error) warn(r.error)
    const next = Object.assign({}, root.cache)
    next[e.id] = { key: key, query: query, items: r.error ? [] : Items.fromRaws(e.id, r.items, Actions.list, warn) }
    root.cache = next
  }

  Timer {
    id: debounce
    interval: Theme.motion.menuDebounce
    onTriggered: root._start()
  }

  Component {
    id: runner
    MenuExtensionRun {}
  }

  Process {
    id: scanner
    command: [root.nagi, "menu", "extension", "list", "--json"]
    stdout: StdioCollector { id: found }
    stderr: StdioCollector { id: failed }
    onExited: code => {
      let entries = []
      try {
        if (code !== 0) throw new Error(failed.text.trim() || "exited with " + code)
        entries = JSON.parse(found.text)
      } catch (e) {
        console.warn("menu: can't list the extensions: " + e.message)
      }
      const usable = []
      for (const entry of Array.isArray(entries) ? entries : []) {
        const p = Extension.parse(entry)
        if (p.ext) {
          usable.push(p.ext)
          continue
        }
        const line = "menu: extension " + entry.id + " not loaded: " + p.error
        if (root._said[line]) continue
        root._said[line] = true
        if (p.error.indexOf("requires ") === 0) console.info(line)
        else console.warn(line)
      }
      if (JSON.stringify(usable) !== JSON.stringify(root.list)) root.list = usable
      root.scanned = true
    }
  }

  Component.onCompleted: scan()
}
