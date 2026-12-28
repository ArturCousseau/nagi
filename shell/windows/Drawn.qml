import QtQuick

// When what a key asked for was on the screen, for alt-tab and the overview: asked() at the key,
// drawn(serial) from the view after a frame went out that had it (`serial` as the view read it
// when that frame was made). The times go to the log, one line per opening.
QtObject {
  id: root

  // the last change asked for; a frame made with it shows it
  property int serial: 0
  // the last change that was on a frame
  property int seen: 0
  property var _waiting: null
  property int openMs: -1
  property var steps: []

  function start() {
    root.openMs = -1
    root.steps = []
  }

  // what: "open" | "step"; at: when the key came (Date.now())
  function asked(what, at) {
    root.serial++
    root._waiting = { what: what, serial: root.serial, at: at }
  }

  function drawn(serial) {
    if (serial > root.seen) root.seen = serial
    const w = root._waiting
    if (!w || serial < w.serial) return
    root._waiting = null
    const ms = Date.now() - w.at
    if (w.what === "open") root.openMs = ms
    else root.steps = root.steps.concat([ms])
  }

  // ", drawn in 92 ms, 4 steps in 9–18 ms", or "" when nothing was
  function summary() {
    root._waiting = null
    const n = root.steps.length
    return (root.openMs >= 0 ? ", drawn in " + root.openMs + " ms" : "")
      + (n > 0 ? ", " + n + (n === 1 ? " step in " : " steps in ") + Math.min.apply(null, root.steps)
         + (n > 1 ? "–" + Math.max.apply(null, root.steps) : "") + " ms" : "")
  }
}
