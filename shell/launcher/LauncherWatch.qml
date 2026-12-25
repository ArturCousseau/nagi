pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "js/watch.js" as Watch

// The files the launcher's lists come from (47b2): one `inotifywait` for as long as the shell
// runs, on the folders `nagi launcher folders` names (the extensions', the applications', the
// launcher's own state and config, the `until` of the answers it keeps). A change is told by kind,
// a moment after the last one; so opening the launcher starts nothing to find out what is new.
// Without inotifywait `running` stays false and the launcher asks again at each opening.
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  // the folders are being watched
  property bool running: false
  property var until: []           // paths, all the kept answers' together
  property var folders: ({})
  property var _covered: []        // the `until` the running watch was started with
  property var _changed: ({})
  property real since: 0           // when the running watch began (ms)
  property var last: [0, ""]       // the last change inside an `until`: [when, path]

  signal changed(string kind)      // js/watch.js kinds, or "again": a moment was not watched
  signal ended(string path)        // a path inside some answer's `until`, at once

  function start() {
    lister.again = lister.running
    if (!lister.running) lister.running = true
  }

  function add(paths) {
    const more = paths.filter(p => root.until.indexOf(p) < 0)
    if (more.length === 0) return
    root.until = root.until.concat(more)
    root.start()
  }

  function covers(paths) {
    return root.running && paths.every(p => root._covered.indexOf(p) >= 0)
  }

  function _event(path) {
    if (Watch.ends(root.until, path)) {
      root.last = [Date.now(), path]
      root.ended(path)
    }
    for (const k of Watch.kinds(path, root.folders)) root._changed[k] = true
    settle.restart()
  }

  Timer {
    id: settle
    interval: 250
    onTriggered: {
      const kinds = Object.keys(root._changed)
      root._changed = ({})
      for (const k of kinds) root.changed(k)
      // a folder may have come or gone
      if (kinds.indexOf("extensions") >= 0 || kinds.indexOf("apps") >= 0) root.start()
    }
  }

  Process {
    id: lister
    property bool again: false
    property var asked: []
    command: [root.nagi, "launcher", "folders"].concat(root.until)
    onStarted: asked = root.until
    stdout: StdioCollector { id: listed }
    onExited: code => {
      if (lister.again) {
        lister.again = false
        Qt.callLater(() => lister.running = true)
        return
      }
      let v = null
      try {
        if (code === 0) v = JSON.parse(listed.text)
      } catch (e) {}
      if (!v || !Array.isArray(v.watch)) {
        console.warn("launcher: can't list the folders to watch")
        return
      }
      const same = JSON.stringify(v.watch) === JSON.stringify(root.folders.watch)
      root.folders = v
      if (same && watcher.running) {
        root._covered = lister.asked
        return
      }
      watcher.next = lister.asked
      root.running = false
      watcher.relaunch = watcher.running   // onExited starts it on the new folders
      watcher.running = !watcher.running
    }
  }

  Process {
    id: watcher
    property var next: []
    property bool again: false     // it ran before: something may have changed in between
    property bool relaunch: false
    // it goes with the shell, however that ends
    command: ["setpriv", "--pdeathsig", "TERM", "inotifywait", "-m", "-e", "create,delete,moved_to,moved_from,close_write,attrib", "--format", "%w%f"]
      .concat(root.folders.watch || [])
    stdout: SplitParser {
      onRead: path => root._event(path.length > 1 && path.charAt(path.length - 1) === "/" ? path.slice(0, -1) : path)
    }
    stderr: SplitParser {
      onRead: line => {
        if (line.indexOf("Watches established") < 0) return
        root._covered = watcher.next
        root.since = Date.now()
        root.running = true
        if (watcher.again) {
          root.changed("again")
        }
        watcher.again = true
      }
    }
    onExited: {
      root.running = false
      if (relaunch) Qt.callLater(() => watcher.running = true)
      relaunch = false
    }
  }
}
