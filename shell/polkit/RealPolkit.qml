import QtQuick
import Quickshell.Services.Polkit

// This session's polkit agent (Quickshell.Services.Polkit), as the events js/auth.js
// takes. Creating it registers the agent: only Polkit.qml does, once the old agent is
// out of the way. Quickshell starts a new PAM session by itself after a refused answer.
// docs/agents/polkit.md.
Item {
  id: root

  signal event(var event)
  readonly property bool registered: agent.isRegistered
  property var flow: null
  // set while the identity changes: the session it cancels is not a refusal
  property bool _selecting: false

  function respond(answer) { if (root.flow) root.flow.submit(answer) }
  function cancel() { if (root.flow) root.flow.cancelAuthenticationRequest() }

  function select(index) {
    if (!root.flow) return
    root._selecting = true
    root.flow.selectedIdentity = root.flow.identities[index]
    root._selecting = false
    root.event({ type: "identity", selected: index })
    // a prompt that was up stays "required" through the switch: no signal for the new one
    _prompt()
  }

  function _prompt() {
    if (root.flow && root.flow.isResponseRequired)
      root.event({ type: "prompt", text: root.flow.inputPrompt, echo: root.flow.responseVisible })
  }

  function _note() {
    if (root.flow && root.flow.supplementaryMessage !== "")
      root.event({ type: "note", text: root.flow.supplementaryMessage, error: root.flow.supplementaryIsError })
  }

  function _attach() {
    const next = agent.flow
    if (next === root.flow) return
    root.flow = next
    if (!next) {
      root.event({ type: "closed" })
      return
    }
    const people = []
    let selected = 0
    for (let i = 0; i < next.identities.length; i++) {
      const who = next.identities[i]
      people.push({ label: who.displayName || who.string, group: who.isGroup })
      if (who === next.selectedIdentity) selected = i
    }
    root.event({ type: "request", message: next.message, actionId: next.actionId,
                 identities: people, selected: selected })
    _note()
    _prompt()
  }

  PolkitAgent {
    id: agent
    onFlowChanged: root._attach()
    onAuthenticationRequestStarted: root._attach()
  }

  Connections {
    target: root.flow

    function onIsResponseRequiredChanged() { root._prompt() }
    function onSupplementaryMessageChanged() { root._note() }
    function onSupplementaryIsErrorChanged() { root._note() }
    function onAuthenticationFailed() { if (!root._selecting) root.event({ type: "failure" }) }
    function onAuthenticationSucceeded() { root.event({ type: "done" }) }
    function onAuthenticationRequestCancelled() { root.event({ type: "cancelled" }) }
  }
}
