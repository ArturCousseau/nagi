import QtQuick
import qs
import "js/demo.js" as Demo

// The pretend polkit (js/demo.js): same interface as RealPolkit, one event every
// polkit.demoDelay ms. Nothing is asked of the system; no answer typed is logged or kept.
Item {
  id: root

  signal event(var event)
  property var _queue: []

  function start(scenario) {
    stop()
    _push(Demo.start(scenario))
    if (scenario === "cancel") giveUp.start()
  }

  function stop() {
    giveUp.stop()
    timer.stop()
    root._queue = []
  }

  function respond(answer) { _push(Demo.reply(answer)) }
  function cancel() { stop() }
  function select(index) { _push([{ type: "identity", selected: index }, Demo.PROMPT]) }

  function _push(events) {
    root._queue = root._queue.concat(events)
    timer.start()
  }

  Timer {
    id: timer
    interval: Theme.polkit.demoDelay
    repeat: true
    onTriggered: {
      const next = root._queue[0]
      root._queue = root._queue.slice(1)
      if (!root._queue.length) stop()
      if (next) {
        if (next.type === "done") giveUp.stop()
        root.event(next)
      }
    }
  }

  Timer {
    id: giveUp
    interval: Theme.polkit.demoCancel
    onTriggered: {
      root.stop()
      root.event({ type: "cancelled" })
    }
  }
}
