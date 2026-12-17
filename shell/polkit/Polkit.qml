pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import qs
import "js/auth.js" as Auth
import "js/demo.js" as Demo

// Nagi's polkit agent: the state of the request on screen (PolkitWindow draws it), the
// backend (RealPolkit, or DemoPolkit) and the hand-over with the old agent.
//   demo(scenario)   `nagi polkit demo`: the pretend flow, never while a real one is open
//   statusJson()     `nagi polkit status`: no answer, ever
// The real agent only when `nagi polkit takeover` says yes (this shell is nagi-shell.service
// and the unit starts hyprpolkitagent again when it stops); never nested (the logind
// session is the real one), never with NAGI_POLKIT_DEMO=1. It doesn't register: the old
// agent goes back (`nagi polkit release`). docs/agents/polkit.md.
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"
  readonly property bool demoOnly: Quickshell.env("NAGI_POLKIT_DEMO") === "1" || Quickshell.env("NAGI_NESTED") === "1"

  property var state: Auth.initial()
  property bool demoActive: false
  property string demoScenario: ""
  // `nagi polkit demo caps`: Caps Lock shown as on (a test can't light the LEDs)
  readonly property bool demoCaps: demoActive && demoScenario === "caps"
  // fallback (the old agent has the session) | taking | nagi
  property string agent: "fallback"
  // the cursor's screen, "" until known: the window waits for it
  property string screenName: ""
  property int _tries: 0

  readonly property var backend: demoActive ? demoBackend : realLoader.item
  readonly property bool canSubmit: Auth.canSubmit(state)

  signal clearField()

  function dismiss() { _apply({ type: "dismiss" }) }
  function choose(index) { _apply({ type: "choose", index: index }) }
  function toggleDetails() { _apply({ type: "details" }) }

  // the answer goes to the backend and nowhere else
  function submit(answer) {
    _apply({ type: "submit", empty: answer.length === 0 }, answer)
  }

  function _apply(event, answer) {
    const before = root.state
    const r = Auth.reduce(before, event)
    const backend = root.backend
    root.state = r.state
    if (!before.open && r.state.open || event.type === "request") _findScreen()
    if (before.open !== r.state.open || before.phase !== r.state.phase)
      console.info("polkit: " + (r.state.open ? r.state.phase + (event.type === "request" ? " " + r.state.actionId : "")
                                              : "closed (" + event.type + ")") + (root.demoActive ? " [demo]" : ""))
    for (const effect of r.effects) {
      if (effect.type === "clear") root.clearField()
      else if (!backend) continue
      else if (effect.type === "respond") backend.respond(answer)
      else if (effect.type === "abort") backend.cancel()
      else if (effect.type === "select") backend.select(effect.index)
    }
    // root.state, not r.state: cancelling one request can bring the next one at once
    if (!root.state.open) {
      root.screenName = ""
      root.demoActive = false
    }
  }

  function demo(scenario) {
    const s = scenario || "one"
    if (Demo.SCENARIOS.indexOf(s) < 0) return "error: usage: nagi polkit demo [" + Demo.SCENARIOS.join("|") + "]"
    if (root.state.open && !root.demoActive) return "error: a real request is open"
    if (root.state.open) root.dismiss()
    root.demoActive = true
    root.demoScenario = s
    demoBackend.start(s)
    return ""
  }

  function statusJson() {
    const s = root.state
    return JSON.stringify({
      agent: root.agent, registered: !!(realLoader.item && realLoader.item.registered),
      demo: root.demoActive, open: s.open, phase: s.open ? s.phase : "", screen: root.screenName,
      actionId: s.actionId, identities: s.identities.length, selected: s.selected,
      details: s.details, error: s.error, note: s.note
    })
  }

  // ------------------------------------------------------------ where
  function _focused() {
    const m = Hyprland.focusedMonitor
    return m ? m.name : (Quickshell.screens[0] ? Quickshell.screens[0].name : "")
  }

  function _findScreen() {
    root.screenName = ""
    cursor.running = false
    cursor.running = true
    cursorWait.restart()
  }

  function _place(name) {
    if (!root.state.open || root.screenName !== "") return
    cursorWait.stop()
    root.screenName = name || root._focused()
  }

  Process {
    id: cursor
    command: ["hyprctl", "cursorpos"]
    stdout: StdioCollector {
      onStreamFinished: root._place(Auth.screenAt(Quickshell.screens, this.text))
    }
  }

  Timer {
    id: cursorWait
    interval: Theme.polkit.cursorWait
    onTriggered: root._place("")
  }

  // ------------------------------------------------------------ backends
  DemoPolkit {
    id: demoBackend
    onEvent: event => { if (root.demoActive) root._apply(event) }
  }

  Loader {
    id: realLoader
    active: false
    source: "RealPolkit.qml"
    onStatusChanged: if (status === Loader.Error) root._release("RealPolkit.qml didn't load")
  }

  Connections {
    target: realLoader.item
    function onEvent(event) {
      // a real request takes the window from the demo; a demo never touches a real one
      if (root.demoActive) {
        if (event.type !== "request") return
        demoBackend.stop()
        root.demoActive = false
      }
      root._apply(event)
    }
  }

  // ------------------------------------------------------------ the hand-over
  Component.onCompleted: {
    if (root.demoOnly) console.info("polkit: no agent here (nested or demo): `nagi polkit demo`")
    else _take()
  }

  function _take() {
    root.agent = "taking"
    takeover.running = true
  }

  function _release(why) {
    console.warn("polkit: " + why + ": the session goes back to hyprpolkitagent")
    registerWait.stop()
    realLoader.active = false
    root.agent = "fallback"
    release.running = true
  }

  Process {
    id: takeover
    command: [root.nagi, "polkit", "takeover"]
    stdout: StdioCollector { id: takeOut }
    stderr: StdioCollector { id: takeErr }
    onExited: code => {
      const said = (takeOut.text + takeErr.text).trim()
      if (said !== "") console.info("polkit: " + said.split("\n").join(" / "))
      if (code === 0) {
        realLoader.active = true
        registerWait.restart()
      } else if (code === 3) {
        root.agent = "fallback"  // not this shell's to take: nothing was stopped
      } else {
        root._release("the takeover failed (" + code + ")")
      }
    }
  }

  // Quickshell registers once and never retries, and gives no error signal. A destroy
  // while it is still registering isn't safe: only after this long
  Timer {
    id: registerWait
    interval: Theme.polkit.registerWait
    onTriggered: {
      if (realLoader.item && realLoader.item.registered) {
        root.agent = "nagi"  // a reload takes a registered agent over: no signal then
        return
      }
      if (root._tries++ < 1) {
        console.warn("polkit: not registered, once more")
        realLoader.active = false
        root._take()
      } else {
        root._release("the agent didn't register")
      }
    }
  }

  Connections {
    target: realLoader.item
    function onRegisteredChanged() {
      if (!realLoader.item.registered) return
      root.agent = "nagi"
      console.info("polkit: Nagi's agent has the session")
    }
  }

  Process {
    id: release
    command: [root.nagi, "polkit", "release"]
    stderr: StdioCollector { id: releaseErr }
    onExited: code => { if (code !== 0) console.warn("polkit: release failed: " + releaseErr.text.trim()) }
  }
}
