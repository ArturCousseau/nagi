pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// The thumbnails of a grid whose command has `thumbnails` (47b2): lib/thumbs.mjs makes the ones
// that are missing, in a process of its own at low priority, what is on screen first; each is
// shown as it comes. It goes on after the launcher closes and ends by itself a few seconds after
// the last one.
Singleton {
  id: root

  // picture → its thumbnail ("" none can be made)
  property var ready: ({})
  property var _target: null       // { store, size, folder } the process runs for
  property var _pictures: []       // what was asked and has no answer yet
  property var _first: []
  property var _come: ({})

  // the grid's pictures without a thumbnail, in their order
  function want(store, size, folder, pictures) {
    const target = JSON.stringify([store, size, folder])
    if (pictures.length === 0) return
    if (worker.running && target !== root._target) {
      // another grid: its own process
      root._target = target
      root._pictures = pictures
      worker.relaunch = true
      worker.running = false
      return
    }
    root._target = target
    root._pictures = pictures
    if (worker.running) root._say({ pictures: pictures })
    else {
      worker.command = ["nice", "-n", "10", Quickshell.shellDir + "/launcher/lib/thumbs.mjs", "serve", store, size.width + "x" + size.height, folder]
      worker.running = true
    }
  }

  // what is on screen now
  function first(pictures) {
    root._first = pictures
    if (worker.running && root._pictures.length > 0) root._say({ first: pictures })
  }

  function _say(o) {
    worker.write(JSON.stringify(o) + "\n")
  }

  Timer {
    id: flush
    interval: 30
    onTriggered: {
      root.ready = Object.assign({}, root.ready, root._come)
      root._pictures = root._pictures.filter(p => root._come[p] === undefined)
      root._come = ({})
    }
  }

  Process {
    id: worker
    property bool relaunch: false
    stdinEnabled: true
    onStarted: root._say({ pictures: root._pictures, first: root._first })
    stdout: SplitParser {
      onRead: line => {
        try {
          const a = JSON.parse(line)
          root._come[a.p] = a.t
        } catch (e) {
          return
        }
        if (!flush.running) flush.start()
      }
    }
    onExited: code => {
      if (code !== 0 && !relaunch) return console.warn("launcher: the thumbnails' process exited with " + code)
      // asked while it was ending, or for another grid
      if (!relaunch && root._pictures.length === 0) return
      relaunch = false
      const t = JSON.parse(root._target)
      const pictures = root._pictures
      Qt.callLater(() => root.want(t[0], t[1], t[2], pictures))
    }
  }
}
