import QtQuick
import qs
import "js/demo.js" as Demo

// The pretend greetd (js/demo.js): same interface as RealGreetd, one answer every
// greeter.demoDelay ms. A launch is only logged. No answer typed is logged or kept.
Item {
  id: root

  signal event(var event)
  property var _queue: []

  function send(request) {
    if (request.type === "cancel") {
      root._queue = []
      return
    }
    if (request.type === "launch")
      console.info("greeter demo: would launch " + JSON.stringify(request.command) + " with " + request.environment.join(" "))
    root._queue = root._queue.concat(Demo.reply(request))
    if (root._queue.length) timer.start()
  }

  Timer {
    id: timer
    interval: Theme.greeter.demoDelay
    repeat: true
    onTriggered: {
      const next = root._queue[0]
      root._queue = root._queue.slice(1)
      if (next) root.event(next)
      if (!root._queue.length) stop()
    }
  }
}
