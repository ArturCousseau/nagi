pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import qs
import qs.services
import "../services/js/capture.js" as C

// The selection layer's state (`nagi capture ui`; the view is CaptureWindow, one per
// monitor). Rectangles are global logical px. The screen stays live under it, unless it is
// frozen (settings.json capture.freeze, F in the layer): `nagi capture _freeze` takes a frame
// of every monitor before the layer maps, the layer shows them still, and the capture is cut
// out of them (`--frozen`). Not when recording or with a delay (live by nature).
// Confirming starts `nagi capture|record …` at once, turns the layer invisible and closes it when
// that was drawn (so a host that fades layers fades nothing).
// The command takes the image as soon as the layer is gone, before anything else (52b): what is
// captured is the screen of this moment, whatever the user does next. NAGI_DRY_RUN=1: only logs "would run: …".
// The mode bar's choices and the last region are remembered in $NAGI_STATE_DIR (default
// ${XDG_STATE_HOME:-~/.local/state}/nagi) capture.json: the region opens selected again
// (Enter repeats it) only when it lies on the focused monitor, where the bar is: one on
// another monitor would be captured without being looked at (38a).
// Countdown: `nagi capture|record --delay` asks for it (startCountdown) while it sleeps;
// CaptureCountdown shows 3, 2, 1 over the dock. Esc there, a click on it or `nagi capture
// cancel` sends TERM to that `nagi` process, which then takes nothing.
// Log lines start with "capture:".
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"
  readonly property string stateDir: {
    const own = Quickshell.env("NAGI_STATE_DIR")
    if (own) return own
    const xdg = Quickshell.env("XDG_STATE_HOME")
    return (xdg ? xdg : Quickshell.env("HOME") + "/.local/state") + "/nagi"
  }

  property bool open: false
  // confirmed: nothing is drawn any more, the layer is about to close
  property bool committing: false
  property string mode: "region"
  property bool record: false
  property bool audio: false
  property bool mic: false
  readonly property bool micAvailable: Audio.sources.length > 0
  // the camera in the video, for this recording only (the setting is the starting value)
  property bool camera: false
  property int delay: 0
  property var extra: []
  // freeze asked for (the setting, --freeze, F), and the frames taken for it: nagi capture
  // _freeze's { dir, at, frames, monitors, clients }
  property bool freeze: false
  property var frozen: null
  // the frames are being taken: the layer isn't up yet
  readonly property bool freezing: freezer.running
  // the still frames are what is shown and cut
  readonly property bool still: root.frozen !== null && C.freezes(root)

  // region mode's selection (null: none yet)
  property var region: null
  // window mode: the windows on screen, topmost first, and the highlighted one's address
  property var windows: []
  property string hovered: ""
  // screen mode: the highlighted monitor
  property string output: ""
  // the monitor the bar is on: the focused one when the layer opened
  property string home: ""
  // 43a, for the capture log: "<monitor>:<workspace>@HH:MM:SS.mmm" when the layer opened
  property string opened: ""

  readonly property var bounds: C.boundsOf(Quickshell.screens.map(s => ({ x: s.x, y: s.y, w: s.width, h: s.height })))
  readonly property var hoveredWindow: root.windows.find(w => w.address === root.hovered) || null
  // what is highlighted now, as a rectangle (null: nothing)
  readonly property var target: {
    if (root.mode === "region") return root.region
    if (root.mode === "window") return root.hoveredWindow
    const s = Quickshell.screens.find(x => x.name === root.output)
    return s ? { x: s.x, y: s.y, w: s.width, h: s.height } : null
  }

  property var _argv: []

  // request: `nagi capture ui`'s arguments as C.parseUi gives them, as JSON
  function command(request) {
    let req
    try { req = JSON.parse(request) } catch (e) { return "bad request: " + e.message }
    if (root.committing) return "a capture is being taken"
    if (root.freezing) return ""
    const c = C.uiChoices(C.parsePrefs(file.text()), req, Settings.captureFreeze, Settings.captureCamera)
    root.mode = c.mode
    root.record = c.record
    root.audio = c.audio
    root.mic = c.mic
    root.camera = c.camera
    root.delay = c.delay
    root.extra = c.extra
    root.freeze = c.freeze
    if (!root.open) {
      const m = Hyprland.focusedMonitor
      root.home = m ? m.name : Quickshell.screens.length ? Quickshell.screens[0].name : ""
      root.output = root.home
      const ws = m && m.activeWorkspace ? m.activeWorkspace.id : "?"
      root.opened = m ? C.formatOpened(root.home, ws, Qt.formatDateTime(new Date(), "HH:mm:ss.zzz")) : ""
      const screen = Quickshell.screens.find(s => s.name === root.home)
      const last = C.parsePrefs(file.text()).region
      root.region = screen ? C.rememberedRegion(last, { x: screen.x, y: screen.y, w: screen.width, h: screen.height }) : null
      if (last && !root.region) console.info("capture: remembered region not restored: not on " + root.home)
      root.windows = []
      root.hovered = ""
      root._drop()
      root._show()
    } else root._refresh()
    console.info("capture: open " + root.mode + (root.record ? " record" : "") + " on " + root.home
                 + (root.opened ? " (" + root.opened + ")" : "") + (C.freezes(root) ? " frozen" : " live"))
    return ""
  }

  // maps the layer, after taking the frames when it is to be frozen
  function _show() {
    if (C.freezes(root) && !root.frozen) {
      root.open = false
      freezer.running = true
      return
    }
    root.open = true
    root._readWindows()
  }

  // a choice that changes whether it is frozen, while open: frames not taken yet are taken
  // now (the layer leaves the screen for it); those taken are kept for the way back
  function _refresh() {
    if (!root.open) return
    if (C.freezes(root) && !root.frozen) root._show()
    else root._readWindows()
  }

  function _readWindows() {
    if (root.still) root._windows(root.frozen.clients, root.frozen.monitors)
    else clients.running = true
  }

  function _windows(list, monitors) {
    root.windows = C.windowsOnScreen(list, monitors)
    // until the pointer says otherwise: the most recently focused one
    if (!root.hoveredWindow) {
      const last = list.slice().sort((a, b) => a.focusHistoryID - b.focusHistoryID)
        .find(c => root.windows.some(w => w.address === c.address))
      root.hovered = last ? last.address : ""
    }
  }

  // frames nobody will cut any more
  function _drop() {
    if (!root.frozen) return
    Quickshell.execDetached(["rm", "-rf", "--", root.frozen.dir])
    root.frozen = null
  }

  function cancel() {
    if (!root.open || root.committing) return
    root.open = false
    root._drop()
    console.info("capture: cancelled")
  }

  // the choices the user changes in the bar (or by key) are remembered
  function setMode(m) { root.mode = m; root._save({ mode: m }) }
  // F: for this selection only; the default is Settings > Capture
  function toggleFreeze() {
    if (root.record || root.delay > 0 || root.committing) return
    root.freeze = !root.freeze
    if (!root.freeze) root._drop()
    console.info("capture: freeze " + (root.freeze ? "on" : "off"))
    root._refresh()
  }
  function cycleMode() { root.setMode(C.nextMode(root.mode)) }
  function setRecord(r) { root.record = r; root._save({ record: r }); root._refresh() }
  function toggleAudio() { if (root.record) { root.audio = !root.audio; root._save({ audio: root.audio }) } }
  // M: the microphone, beside or without the system's sound; remembered as audio is
  function toggleMic() { if (root.record && root.micAvailable) { root.mic = !root.mic; root._save({ mic: root.mic }) } }
  // B: this recording only, not remembered
  function toggleCamera() { if (root.record && !root.committing) root.camera = !root.camera }
  function cycleDelay() {
    root.delay = C.nextDelay(root.delay)
    root._save({ delay: C.UI_DELAYS.indexOf(root.delay) >= 0 ? root.delay : 0 })
    root._refresh()
  }

  function nudge(dx, dy, resize) {
    if (root.mode === "region" && root.region) root.region = C.nudgeRect(root.region, dx, dy, resize, root.bounds)
  }

  function confirm() {
    if (!root.open || root.committing) return
    const t = root.target
    let chosen = null
    if (t && root.mode === "region") chosen = { geometry: C.formatGeometry(t) }
    else if (t && root.mode === "window") chosen = { address: t.address, geometry: t.geometry }
    else if (t) chosen = { output: root.output }
    const argv = C.uiArgv({ mode: root.mode, record: root.record, audio: root.audio, mic: root.mic && root.micAvailable, camera: root.camera, delay: root.delay, extra: root.extra,
                           freeze: root.freeze, frozen: root.still ? root.frozen.dir : "", opened: root.opened, confirmed: root._confirmedAt(t) }, chosen)
    if (!argv) return
    const change = { mode: root.mode, record: root.record }
    if (root.mode === "region") change.region = t
    root._hidden = []
    root.committing = true
    hide.start()
    root._run(argv)
    root._save(change)
  }

  // "<monitor>:<workspace>@<epoch ms>": now, on the monitor the target is on
  function _confirmedAt(t) {
    if (!t) return ""
    const x = t.x + t.w / 2, y = t.y + t.h / 2
    const s = Quickshell.screens.find(s => x >= s.x && x < s.x + s.width && y >= s.y && y < s.y + s.height)
    const m = s ? Hyprland.monitorFor(s) : Hyprland.focusedMonitor
    return m && m.activeWorkspace ? C.formatOpened(m.name, m.activeWorkspace.id, String(Date.now())) : ""
  }

  function _run(argv) {
    root._argv = argv
    const line = "nagi " + argv.join(" ")
    if (Quickshell.env("NAGI_DRY_RUN") === "1") {
      console.info("capture: would run: " + line)
      return
    }
    Quickshell.execDetached([root.nagi].concat(argv))
    console.info("capture: confirmed, run: " + line)
  }

  // a monitor's layer window drew its invisible frame (CaptureWindow); closed when all have
  property var _hidden: []
  function hidden(monitor) {
    if (!root.committing) return
    root._hidden = root._hidden.concat([monitor])
    if (Quickshell.screens.every(s => root._hidden.indexOf(s.name) >= 0)) hide.finish()
  }

  // ------------------------------------------------------------ countdown

  // seconds left on screen (0: none), and whose: "capture" | "record"
  property int countdown: 0
  property string countdownKind: "capture"
  // the last moments: drawn invisible, so a fading host fades nothing into the shot
  readonly property bool countdownFading: countdown > 0 && _countdownLeft * 1000 <= Theme.motion.captureHide
  property real _countdownLeft: 0
  property real _countdownEnd: 0
  property int _countdownPid: 0

  // `nagi … --delay`: seconds, the waiting `nagi` process, capture|record. "" or an error
  function startCountdown(seconds, pid, kind) {
    const s = Number(seconds), p = parseInt(pid, 10)
    if (!(s > 0) || s > 3600) return "bad seconds '" + seconds + "'"
    if (!(p > 1)) return "bad pid '" + pid + "'"
    root._countdownPid = p
    root.countdownKind = kind === "record" ? "record" : "capture"
    root._countdownEnd = Date.now() + s * 1000
    root._countdownLeft = s
    root.countdown = Math.ceil(s)
    tick.restart()
    console.info("capture: countdown " + s + " s (" + root.countdownKind + ", pid " + p + ")")
    return ""
  }

  // Esc, a click on the countdown, `nagi capture cancel`: what it did, for the CLI
  function cancelCountdown() {
    if (root.countdown <= 0) return "nothing to cancel"
    tick.stop()
    root.countdown = 0
    const pid = root._countdownPid
    root._countdownPid = 0
    Quickshell.execDetached(["kill", "-TERM", String(pid)])
    console.info("capture: countdown cancelled (pid " + pid + ")")
    return root.countdownKind + " cancelled"
  }

  Timer {
    id: tick
    interval: 50
    repeat: true
    onTriggered: {
      root._countdownLeft = Math.max(0, (root._countdownEnd - Date.now()) / 1000)
      // the last step ends with the countdown, not up to 50 ms after it: the shot waits for this
      interval = Math.max(1, Math.min(50, Math.ceil(root._countdownLeft * 1000)))
      if (root._countdownLeft > 0) {
        root.countdown = Math.ceil(root._countdownLeft)
        return
      }
      stop()
      root.countdown = 0
      root._countdownPid = 0
    }
  }

  function _save(change) {
    const p = Object.assign(C.parsePrefs(file.text()), change)
    file.setText(JSON.stringify(p) + "\n")
  }

  Timer {
    id: hide
    // only if a window never says it drew (hidden): before that the border would be in the picture
    interval: Theme.motion.captureHide * 4
    onTriggered: finish()
    function finish() {
      stop()
      root.open = false
      root.committing = false
      // handed to the command, which removes them; else (record, delay) gone now
      if (root._argv.indexOf("--frozen") >= 0 && Quickshell.env("NAGI_DRY_RUN") !== "1") root.frozen = null
      else root._drop()
    }
  }

  // ------------------------------------------------------------ frozen frames

  Process {
    id: freezer
    command: [root.nagi, "capture", "_freeze"]
    stdout: StdioCollector { id: freezerOut }
    stderr: StdioCollector { id: freezerErr }
    onExited: code => {
      let v = null
      try { v = JSON.parse(freezerOut.text) } catch (e) {}
      if (code === 0 && v && v.dir) {
        root.frozen = v
        console.info("capture: frozen " + v.frames.length + " monitors at " + v.at)
      } else {
        console.warn("capture: could not freeze the screen, it stays live (" + (freezerErr.text.trim() || code) + ")")
        root.freeze = false
      }
      root.open = true
      root._readWindows()
    }
  }

  // ------------------------------------------------------------ the screen moving

  // a workspace (or the special one) sliding in: `nagi capture` waits until it is over
  // before it shoots or freezes. When that is, and when it began (epoch ms), go to a file of this Hyprland
  readonly property string settleDir: Quickshell.env("XDG_RUNTIME_DIR") + "/nagi"

  Process {
    command: ["mkdir", "-p", "-m", "700", root.settleDir]
    running: true
  }

  FileView {
    id: settleFile
    path: root.settleDir + "/settle-" + (Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") || "none")
    preload: false
    printErrors: false
    onSaveFailed: error => console.warn("capture: could not write " + path + " (" + FileViewError.toString(error) + ")")
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      const n = event.name
      if (n === "workspace" || n === "activespecial") settleFile.setText(Math.ceil(Date.now() + Theme.motion.captureSettle) + " " + Date.now() + "\n")
      // a live layer's windows follow the screen
      if (root.open && !root.still && !root.committing
          && (n === "workspace" || n === "activespecial" || n === "openwindow" || n === "closewindow" || n === "movewindow"))
        reread.restart()
    }
  }

  Timer {
    id: reread
    interval: Theme.motion.captureSettle
    onTriggered: if (root.open && !root.still) clients.running = true
  }

  // the windows on screen, read when the layer opens
  Process {
    id: clients
    command: ["sh", "-c", "printf '[%s,%s]' \"$(hyprctl -j clients)\" \"$(hyprctl -j monitors)\""]
    stdout: StdioCollector {
      onStreamFinished: {
        let v
        try { v = JSON.parse(text) } catch (e) { console.warn("capture: can't read the windows: " + e.message); return }
        if (!root.still) root._windows(v[0], v[1])
      }
    }
  }

  Process {
    id: mkdir
    command: ["mkdir", "-p", root.stateDir]
    running: true
  }

  FileView {
    id: file
    path: root.stateDir + "/capture.json"
    blockLoading: true
    blockWrites: true
    atomicWrites: true
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onSaveFailed: error => console.warn("capture: could not write " + path + " (" + FileViewError.toString(error) + ")")
  }
}
