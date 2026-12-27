pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.components
import "js/auth.js" as Auth
import "js/data.js" as Data
import "../js/clock.js" as Clock
import "../js/monitors.js" as Monitors

// The greeter's state: who, which session, and the conversation (js/auth.js) with a
// backend: RealGreetd, or DemoGreetd with NAGI_GREETER_DEMO=1. A backend has
// send(request) and the signal event(event). docs/agents/greeter.md.
Singleton {
  id: root

  readonly property bool demo: Quickshell.env("NAGI_GREETER_DEMO") === "1"
  // demo only: one ordinary window (greeter.qml, GreeterDemoWindow)
  readonly property bool windowed: demo && Quickshell.env("NAGI_GREETER_WINDOWED") === "1"

  // the files read; NAGI_GREETER_* replaces them only in the demo
  function _path(name, real, pretend) {
    return root.demo ? Quickshell.env(name) || pretend : real
  }
  readonly property string _demoFiles: Quickshell.shellDir + "/../default/greeter/demo/"
  readonly property string passwdPath: _path("NAGI_GREETER_PASSWD", "/etc/passwd", _demoFiles + "passwd")
  readonly property string shellsPath: _path("NAGI_GREETER_SHELLS", "/etc/shells", _demoFiles + "shells")
  readonly property string sessionsDir: _path("NAGI_GREETER_SESSIONS", "/usr/share/wayland-sessions", "/usr/share/wayland-sessions")
  readonly property string statePath: _path("NAGI_GREETER_STATE", "/var/lib/nagi-greeter/state.json",
    Quickshell.env("XDG_RUNTIME_DIR") + "/nagi-greeter-demo/state.json")

  property var users: []
  property var sessions: []
  property int userIndex: 0
  property int sessionIndex: 0
  readonly property var user: users[userIndex] || null
  readonly property var session: sessions[sessionIndex] || null

  property var auth: Auth.initial()
  readonly property string phase: auth.phase
  // the conversation in the log: states and names, never an answer
  onPhaseChanged: console.info("greeter: " + phase + " (" + auth.user + ")")
  onSessionChanged: if (session) console.info("greeter: session " + session.id)

  // an answer can be typed
  readonly property bool editable: auth.prompt && (phase === "askingPassword" || phase === "failed")
  // NAGI_GREETER_CAPS=1: the demo's Caps Lock without the key
  readonly property bool caps: Data.capsOn(demo, Quickshell.env("NAGI_GREETER_CAPS"), leds.on)
  readonly property string layout: keyboard.code

  // "" | "reboot" | "poweroff": waiting for the confirmation
  property string confirm: ""
  // the demo: what a power button says instead of acting ("" most of the time)
  property string demoNotice: ""
  // signed in: the form fades out (greeter.successFade), then the session is launched
  property bool leaving: false
  // the demo's stand-in for the session starting
  property string launched: ""
  // where the form goes (js/data.js formScreens, task 41b): `forms`, the screens with it,
  // `screenName`, the one among them with the keyboard. Read at start, then every
  // greeter.screensPoll and when the screens change (the lid, a monitor plugged in or out);
  // screenPicked: once read (a name can be empty: offscreen, greeter_check)
  property var forms: []
  // the dots of the field with the keyboard, for the forms without it (a count, never the text)
  property int typedDots: 0
  property string screenName: ""
  property bool screenPicked: false
  // the demo's lid: a file saying "open" or "closed" (NAGI_GREETER_LID)
  readonly property string lidFile: demo ? Quickshell.env("NAGI_GREETER_LID") || "" : ""
  // the demo's built-in panel: a port that counts as one (NAGI_GREETER_INTERNAL, e.g. WAYLAND-1)
  readonly property var builtIn: demo && Quickshell.env("NAGI_GREETER_INTERNAL") ? [Quickshell.env("NAGI_GREETER_INTERNAL")] : []
  // the main display (task 41b): the user's choice, which install/greeter.sh copies to
  // display.json beside the shell ({ "primary": "desc:<make model serial>" | port | "" });
  // primaryName: its screen now ("" none, or not on)
  readonly property string displayPath: _path("NAGI_GREETER_DISPLAY", Quickshell.shellDir + "/../display.json", "")
  property string primary: ""
  property string primaryName: ""

  FileView {
    path: root.displayPath
    blockLoading: true
    printErrors: false
    onLoaded: {
      let p = ""
      try { p = String(JSON.parse(text()).primary || "") } catch (e) {}
      root.primary = p
    }
  }

  // the clock's format: the user's choice (settings.json clock.format), which install/greeter.sh
  // copies to appearance.json, with the theme; none, or "auto": the system's locale
  readonly property string clockChoice: {
    try { return String(JSON.parse(appearanceFile.text()).clock.format || "") } catch (e) { return "" }
  }
  readonly property string timeFormat: Clock.timeFormat(Clock.hour12(clockChoice,
    Clock.localeName(Quickshell.env("LC_TIME"), Quickshell.env("LANG"))))

  FileView {
    id: appearanceFile
    path: root._path("NAGI_GREETER_APPEARANCE", Quickshell.shellDir + "/../appearance.json", "")
    blockLoading: true
    printErrors: false
  }

  function _place(text) {
    const probe = Data.parseProbe(text)
    const main = Monitors.primaryOf(probe.monitors, root.primary)
    root.primaryName = main ? main.name : ""
    const screens = Quickshell.screens.map(s => ({ name: s.name, x: s.x, y: s.y, width: s.width, height: s.height }))
    const p = Data.formScreens(screens, probe.cursor, probe.lid, root.primaryName, root.builtIn)
    const changed = p.forms.join(" ") !== root.forms.join(" ") || p.key !== root.screenName
    root.forms = p.forms
    root.screenName = p.key
    if (changed || !root.screenPicked)
      console.info("greeter: form on " + p.forms.join(", ") + (p.forms.length > 1 ? " (keyboard on " + p.key + ")" : "")
                   + (probe.lid ? ", lid " + probe.lid : ""))
    root.screenPicked = true
  }

  function probeScreens() {
    if (!probe.running) probe.running = true
  }

  property var _memory: Data.parseMemory("")

  // the field empties itself: another user, an answer sent
  signal clearField()

  function selectUser(index) {
    if (!users.length || phase === "success") return
    root.userIndex = (index + users.length) % users.length
    root.sessionIndex = Data.pick(sessions, "id", Data.sessionWishes(_memory, user.login))
    root.clearField()
    _apply({ type: "select", user: user.login })
  }

  function selectSession(index) {
    if (!sessions.length || phase === "success") return
    root.sessionIndex = (index + sessions.length) % sessions.length
  }

  // the answer goes to the backend and nowhere else
  function submit(text) { _apply({ type: "submit", text: text }) }
  function edited() { _apply({ type: "edited" }) }
  function cancel() { _apply({ type: "cancel" }) }

  function startOver() {
    if (!root.demo) return
    root.launched = ""
    root.leaving = false
    root.auth = Auth.initial()
    root.selectUser(userIndex)
  }

  // action: "suspend" at once; "reboot" and "poweroff" ask first
  function power(action) {
    if (action !== "suspend" && root.confirm !== action) {
      root.confirm = action
      return
    }
    root.confirm = ""
    if (root.demo) {
      console.info("greeter demo: " + action + " disabled")
      root.demoNotice = "Disabled in demo"
      notice.restart()
      return
    }
    console.info("greeter: nagi system " + action)
    powerRun.command = [Quickshell.shellDir + "/../bin/nagi", "system", action]
    powerRun.running = true
  }

  // windowed, the layer window isn't used: compile it anyway, so greeter_check sees a
  // broken one. Without a compositor its only error is that PanelWindow has no backend.
  function _compileLayer() {
    const c = Qt.createComponent(Quickshell.shellDir + "/greeter/GreeterWindow.qml", Component.PreferSynchronous)
    const errors = c.status === Component.Error
      ? c.errorString().split("\n").filter(l => l.trim() !== "" && !l.includes("No PanelWindow backend loaded")) : []
    if (errors.length) console.error("greeter: GreeterWindow doesn't compile: " + errors.join(" / "))
    else console.info("greeter: GreeterWindow compiles")
  }

  function _apply(event) {
    const r = Auth.reduce(root.auth, event)
    root.auth = r.state
    for (const effect of r.effects) _run(effect)
  }

  function _run(effect) {
    if (effect.type === "create") {
      backend.item.send({ type: "create", user: root.auth.user })
    } else if (effect.type === "respond") {
      root.clearField()
      backend.item.send({ type: "respond", user: root.auth.user, text: effect.text })
    } else if (effect.type === "cancel") {
      backend.item.send({ type: "cancel" })
    } else if (effect.type === "launch") {
      if (!root.session) {
        _apply({ type: "error", launching: true, message: "No session to start" })
        return
      }
      root._memory = Data.remember(_memory, root.auth.user, root.session.id)
      state.setText(JSON.stringify(root._memory) + "\n")
      root.leaving = true
      launch.start()
    }
  }

  // the first user and session, once users and sessions are both read
  property bool _sessionsRead: false
  function _begin() {
    if (!_sessionsRead || !backend.item) return
    if (!users.length) {
      console.warn("greeter: no user in " + passwdPath)
      return
    }
    selectUser(Data.pick(users, "login", [_memory.user]))
  }

  // THE DEMO'S WAY OUT
  // ─────────────────
  // It covers the whole session with only nagitest to get past (40a2: there was no way
  // out but the power button). Esc leaves (GreeterView), and so does greeter.demoTimeout
  // without a key or the pointer: touch() on the pointer moving (GreeterWindow), the
  // focus moving or the text changing (GreeterView, GreeterField), any change below.
  function touch() { if (root.demo) idle.restart() }
  function leaveDemo(why) {
    if (!root.demo) return
    console.info("greeter demo: leaving (" + why + ")")
    Qt.quit()
  }
  onAuthChanged: touch()
  onUserIndexChanged: touch()
  onSessionIndexChanged: touch()
  onConfirmChanged: touch()
  onLaunchedChanged: touch()

  Timer {
    id: idle
    running: root.demo
    interval: Theme.greeter.demoTimeout
    onTriggered: root.leaveDemo("no input for " + Math.round(interval / 1000) + " s")
  }

  Timer {
    id: notice
    interval: Theme.greeter.demoNotice
    onTriggered: root.demoNotice = ""
  }

  Component.onCompleted: {
    console.info("greeter: " + (demo ? "demo" : "greetd"))
    console.info("greeter: theme " + Theme.name)
    console.info("greeter: clock " + new Date(2026, 0, 5, 16, 45).toLocaleString(Qt.locale("en_US"), timeFormat))
    // NAGI_GREETER_CONFIRM=reboot|poweroff, demo only: the confirmation open at start
    // (greeter_check, install/greeter-files.sh: the whole screen must load)
    const ask = Quickshell.env("NAGI_GREETER_CONFIRM")
    if (demo && (ask === "reboot" || ask === "poweroff")) root.confirm = ask
    if (windowed) _compileLayer()
    root._memory = Data.parseMemory(state.text())
    root.users = Data.users(passwd.text(), shells.text())
    list.running = true
  }

  FileView { id: passwd; path: root.passwdPath; blockLoading: true }
  FileView { id: shells; path: root.shellsPath; blockLoading: true }

  FileView {
    id: state
    path: root.statePath
    blockLoading: true
    blockWrites: true   // written before the greeter quits on launch
    printErrors: false  // none yet on the first login
    onSaveFailed: error => console.warn("greeter: can't write " + path + ": " + FileViewError.toString(error))
  }

  Process {
    id: list
    command: [Quickshell.shellDir + "/greeter/sessions.sh", root.sessionsDir]
    stdout: StdioCollector {
      onStreamFinished: {
        root.sessions = Data.sessions(text)
        if (!root.sessions.length) console.warn("greeter: no session in " + root.sessionsDir)
        root._sessionsRead = true
        root._begin()
      }
    }
  }

  Process {
    id: powerRun
    // never run by the demo (power() stops first); if it were: `nagi system` only says
    // what it skipped
    environment: root.demo ? ({ NAGI_NESTED: "1" }) : ({})
    stdout: SplitParser { onRead: line => console.info(line) }
    stderr: SplitParser { onRead: line => console.warn(line) }
  }

  Loader {
    id: backend
    source: root.demo ? "DemoGreetd.qml" : "RealGreetd.qml"
    onLoaded: root._begin()
  }

  Connections {
    target: backend.item
    function onEvent(event) {
      if (event.type === "launched") {
        root.launched = root.session.name
        root.leaving = false
      }
      else root._apply(event)
    }
  }

  // after the fade: greetd wants the greeter gone as soon as it is asked to launch
  Timer {
    id: launch
    interval: Theme.motion.enabled ? Theme.greeter.successFade : 0
    onTriggered: backend.item.send({ type: "launch",
      command: Data.launchCommand(Quickshell.shellDir + "/../bin/nagi-session", root.session),
      environment: Data.sessionEnv(root.session) })
  }

  Process {
    id: probe
    running: true
    command: ["sh", Quickshell.shellDir + "/greeter/screens.sh", root.lidFile]
    stdout: StdioCollector { onStreamFinished: root._place(text) }
  }

  Timer {
    running: true
    repeat: true
    interval: Theme.greeter.screensPoll
    onTriggered: root.probeScreens()
  }

  Connections {
    target: Quickshell
    function onScreensChanged() { root.probeScreens() }
  }

  // no answer yet (no Hyprland): the first screen
  Timer {
    running: !root.screenPicked
    interval: Theme.greeter.cursorWait
    onTriggered: if (!root.screenPicked) root._place("")
  }

  CapsLeds { id: leds; active: true }
  KeyboardLayout { id: keyboard }
}
