import QtQuick
import Quickshell.Services.Greetd
import qs

// greetd, through Quickshell.Services.Greetd, as the events js/auth.js takes.
//
// Quickshell 0.3.2 doesn't pair greetd's replies with requests: the "success" answering a
// cancel_session would pass for the new session's if one were opened at once (also after
// a failed password, where Quickshell cancels by itself, after the signal). So a new
// session waits greeter.settle ms after either, and what arrives meanwhile is dropped
// (docs/agents/greeter.md).
Item {
  id: root

  signal event(var event)
  property string _next: ""   // the user whose session waits for the settle

  function send(request) {
    if (!Greetd.available) {
      if (request.type !== "cancel") root.event({ type: "error", launching: true, message: "greetd is not available" })
      return
    }
    if (request.type === "create") {
      if (settle.running) root._next = request.user
      else Greetd.createSession(request.user)
    } else if (request.type === "cancel") {
      root._next = ""
      settle.restart()
      Greetd.cancelSession()
    } else if (request.type === "respond") {
      Greetd.respond(request.text)
    } else if (request.type === "launch") {
      Greetd.launch(request.command, request.environment, true)
    }
  }

  Timer {
    id: settle
    interval: Theme.greeter.settle
    onTriggered: {
      if (!root._next) return
      const user = root._next
      root._next = ""
      Greetd.createSession(user)
    }
  }

  Connections {
    target: Greetd

    function onAuthMessage(message, error, responseRequired, echoResponse) {
      if (!settle.running) root.event({ type: "message", text: message, error: error, required: responseRequired, echo: echoResponse })
    }
    function onAuthFailure(message) {
      if (settle.running) return
      settle.restart()  // before the event: its retry must wait
      root.event({ type: "failure", message: message })
    }
    function onReadyToLaunch() {
      if (!settle.running) root.event({ type: "ready" })
    }
    function onError(error) {
      if (!settle.running) root.event({ type: "error", launching: Greetd.state === GreetdState.Launching, message: error })
    }
  }
}
