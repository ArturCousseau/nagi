pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import Quickshell.Wayland
import Quickshell.Services.UPower
import qs
import qs.lock
import qs.services

// Idle stages and the lock before sleep.
//
// Stages, each with its own time since the last activity (ext-idle-notify through
// IdleMonitor, one per stage; Wayland idle inhibitors are respected: a fullscreen video,
// an app that asks): dim → lock → screen off → suspend.
//   dim        the shell's own black layer over every monitor (idle/Dim.qml); the real
//              backlight is never touched. Any activity takes it away.
//   lock       Lock.lock(). Activity after it doesn't unlock (only the password does).
//   screenOff  the compositor's DPMS off (hl.dsp.dpms); activity turns the screens back on,
//              still locked.
//   suspend    `nagi system suspend` (nested: only logged).
// A session locked by hand keeps the later stages (the screen still goes off on time).
// Times: settings.json idle.ac / idle.battery { dim, lock, screenOff, suspend }, seconds,
// 0 = off; the set follows UPower's onBattery, live. A new time starts counting when it
// changes (the compositor's timer is made again), and a stage reached under the old one
// is left (dim goes, the screen comes back on; a lock stays).
//
// Lock before sleep, and logind's Lock signal: bin/nagi-logind, a child process (it holds
// a delay sleep inhibitor and watches login1). "sleep" → lock → when the compositor
// confirms it, "locked" → it lets the sleep go on. "lock" (`loginctl lock-session`) →
// lock; "unlock" is only logged.
//
// `nagi idle status` (statusJson), `nagi idle inhibit` (setManual: stay awake, kept
// across shell restarts until the session ends),
// `nagi idle simulate ac|battery|off` (tests: pretend the power source; bin/nagi allows
// it only nested).
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"
  readonly property string nagiLogind: Quickshell.shellDir + "/../bin/nagi-logind"

  // ------------------------------------------------------------ power source and times

  // "" | "ac" | "battery": a pretend power source (tests)
  property string simulated: ""
  readonly property bool onBattery: simulated !== "" ? simulated === "battery" : UPower.onBattery
  readonly property string source: onBattery ? "battery" : "ac"

  readonly property var stageNames: ["dim", "lock", "screenOff", "suspend"]

  // seconds for this stage on this power source; not a number ≥ 0: a warning, the default
  function _time(stage) {
    const set = Settings.get("idle", root.source)
    const v = set !== null && typeof set === "object" ? set[stage] : undefined
    if (typeof v === "number" && isFinite(v) && v >= 0) return v
    const d = Settings.defaultValues.idle ? Settings.defaultValues.idle[root.source] : undefined
    const dv = d && typeof d[stage] === "number" && d[stage] >= 0 ? d[stage] : 0
    if (v !== undefined) console.warn("idle: settings.json idle." + root.source + "." + stage + " is not a number ≥ 0 (" + JSON.stringify(v) + "), using " + dv)
    return dv
  }

  readonly property var times: {
    const t = {}
    for (const s of root.stageNames) t[s] = root._time(s)
    return t
  }
  // logged when they change (the binding re-runs on every settings reload)
  property string _timesLogged: ""
  onTimesChanged: {
    const text = root.source + (root.simulated !== "" ? ", simulated" : "") + "): " + root._timesText()
    if (text !== root._timesLogged && root._timesLogged !== "") console.info("idle: times (" + text)
    root._timesLogged = text
  }
  function _timesText() {
    return root.stageNames.map(s => s + " " + (root.times[s] > 0 ? root.times[s] + " s" : "off")).join(", ")
  }

  // ------------------------------------------------------------ stay awake (manual)

  // "on" / "off" in $XDG_RUNTIME_DIR/nagi, one file per Hyprland instance (as the lock's marker): read
  // when the shell starts and written on every change, so it survives a restart or a crash
  // of the shell, and the next login (another instance) starts without it. Never in the home folder.
  // NAGI_IDLE_INHIBIT_FILE: another file (nagi-dev, for the nested session).
  readonly property string manualDir: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/nagi"
  readonly property string manualPath: Quickshell.env("NAGI_IDLE_INHIBIT_FILE")
    || (Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") ? manualDir + "/awake-" + Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") : "")

  // (a blocking read: no stage starts counting before it is known)
  property bool manual: _manualKept()
  function _manualKept() {
    const on = root.manualPath !== "" && (manualFile.text() || "").trim() === "on"
    if (on) console.info("idle: stay awake on (" + root.manualPath + ")")
    return on
  }

  function setManual(on) {
    if (root.manual === on) return
    root.manual = on
    root._keepManual()
    console.info("idle: stay awake " + (on ? "on (nagi idle inhibit): no stage runs" : "off"))
  }

  // the last change is the one written: `on` and `off` right after each other too
  function _keepManual() {
    if (root.manualPath === "" || manualWrite.running) return
    manualWrite.state = root.manual ? "on" : "off"
    manualWrite.command = ["sh", "-c", "mkdir -p \"$(dirname \"$1\")\" && printf '%s\\n' \"$2\" > \"$1\"",
                           "sh", root.manualPath, manualWrite.state]
    manualWrite.running = true
  }

  FileView {
    id: manualFile
    path: root.manualPath
    blockLoading: true
    printErrors: false
  }

  Process {
    id: manualWrite
    property string state: ""
    onExited: code => {
      if (code !== 0) console.warn("idle: could not write " + root.manualPath)
      else if (state !== (root.manual ? "on" : "off")) root._keepManual()
    }
  }

  // ------------------------------------------------------------ a screen recording

  // while one runs no stage does (52b): nobody touches the keyboard in a demo. Only read from
  // services/Recording, which checks that the recorder lives: nothing is kept, so it ends with the
  // recording however that ends, and a new shell finds it again. "Stay awake" (manual) is apart
  readonly property bool recording: Recording.active
  onRecordingChanged: console.info("idle: " + (recording ? "recording: no stage runs" : "recording over: the stages count again"))

  // ------------------------------------------------------------ activity

  // input idle for 1 s, inhibitors ignored: the "idle for" count (idleSince) and, with the
  // probe below, whether a Wayland inhibitor holds the stages back
  property real idleSince: 0   // epoch ms of the last activity while idle; 0 = active
  IdleMonitor {
    id: activity
    timeout: 1
    respectInhibitors: false
    onIsIdleChanged: {
      root.idleSince = isIdle ? Date.now() - 1000 : 0
      root._screensOn()
      root._updateWaylandInhibited()
    }
  }
  IdleMonitor {
    id: probe
    timeout: 1
    respectInhibitors: true
    onIsIdleChanged: root._updateWaylandInhibited()
  }
  // set by handlers, not a binding: during a live reload the old generation's monitors
  // still change while its context is invalid, and a typed binding re-run there gives
  // undefined ("Unable to assign [undefined] to bool"); a handler there doesn't run
  property bool waylandInhibited: false
  function _updateWaylandInhibited() {
    root.waylandInhibited = activity.isIdle && !probe.isIdle
  }

  function idleSeconds() {
    return root.idleSince > 0 ? Math.floor((Date.now() - root.idleSince) / 1000) : 0
  }

  // ------------------------------------------------------------ stages

  // A new timeout alone leaves isIdle as it was (Quickshell 0.3.2 makes the compositor's
  // notification again but keeps isIdle true, and the new one never says "resumed"; report
  // 14): so a change switches the monitor off for a moment, which clears it.
  component Stage: IdleMonitor {
    id: stage
    required property string name
    readonly property real seconds: root.times[name] || 0
    property bool _restarting: false
    enabled: !root.manual && !root.recording && seconds > 0 && !_restarting
    timeout: Math.max(1, seconds)
    respectInhibitors: true
    onIsIdleChanged: root._stage(name, isIdle)
    onSecondsChanged: {
      stage._restarting = true
      Qt.callLater(() => stage._restarting = false)
    }
  }

  Stage { id: dimStage; name: "dim" }
  Stage { id: lockStage; name: "lock" }
  Stage { id: offStage; name: "screenOff" }
  Stage { id: suspendStage; name: "suspend" }

  readonly property var _stages: ({ dim: dimStage, lock: lockStage, screenOff: offStage, suspend: suspendStage })

  readonly property bool dimmed: dimStage.isIdle
  property bool screenOff: false

  // the stage reached last: the one with the longest time among those idle now
  readonly property string stage: {
    let best = "active", t = -1
    for (const s of root.stageNames) {
      const m = root._stages[s]
      if (m.isIdle && m.seconds > t) { best = s; t = m.seconds }
    }
    return best
  }

  function _stage(name, idle) {
    const tag = "idle: " + name + " " + (idle ? "on" : "off")
    if (name === "dim") {
      console.info(tag + (idle ? " (" + root.idleSeconds() + " s idle, " + root.source + ")" : ""))
    } else if (name === "lock") {
      if (!idle) return
      console.info(tag + (Lock.locked ? ": already locked" : ": locking") + " (" + root.idleSeconds() + " s idle)")
      const err = Lock.lock()
      if (err !== "") console.warn("idle: lock: " + err)
    } else if (name === "screenOff") {
      if (idle) {
        console.info(tag + ": screens off (" + root.idleSeconds() + " s idle)")
        root._dpms("off")
        root.screenOff = true
      } else {
        root._screensOn()
      }
    } else if (name === "suspend") {
      if (!idle) return
      console.info(tag + ": nagi system suspend (" + root.idleSeconds() + " s idle)")
      if (!suspendProc.running) suspendProc.running = true
    }
  }

  // The screens come back with the person (`activity`), or when no stage counts any more. The
  // stage's own end isn't enough: Hyprland starts every notification that obeys inhibitors
  // again when the focus changes, and locking changes it, so a lock in the same second as the
  // screens going off turned them on
  function _screensOn() {
    if (!root.screenOff || offStage.isIdle) return
    if (activity.isIdle && !root.manual && !root.recording) return
    console.info("idle: screenOff off: screens on")
    root.screenOff = false
    root._dpms("on")
  }

  // a shell that came back while the screens were off finds them so: it is the one that turns
  // them on again
  Process {
    running: Startup.again
    command: ["hyprctl", "monitors", "-j"]
    stdout: StdioCollector {
      onStreamFinished: {
        let off = false
        try { off = JSON.parse(text).some(m => m.dpmsStatus === false) } catch (e) { return }
        if (!off) return
        console.info("idle: the screens were off already")
        root.screenOff = true
      }
    }
  }

  function _dpms(action) {
    Hyprland.dispatch('hl.dsp.dpms({ action = "' + action + '" })')
  }

  Process {
    id: suspendProc
    command: [root.nagi, "system", "suspend"]
    stdout: SplitParser { onRead: line => console.info("idle: suspend: " + line) }
    stderr: SplitParser { onRead: line => console.warn("idle: suspend: " + line) }
    onExited: code => { if (code !== 0) console.warn("idle: nagi system suspend exited " + code) }
  }

  // ------------------------------------------------------------ logind (nagi-logind)

  property bool logindReady: false
  property bool inhibitor: false
  property string session: ""
  property bool _sleeping: false

  Process {
    id: logind
    running: true
    command: [root.nagiLogind]
    stdinEnabled: true
    stdout: SplitParser { onRead: line => root._onLogind(line) }
    stderr: SplitParser { onRead: line => console.warn("idle: logind: " + line) }
    onExited: code => {
      root.logindReady = false
      root.inhibitor = false
      console.warn("idle: nagi-logind exited " + code + "; again in 5 s")
      logindRestart.restart()
    }
  }

  Timer {
    id: logindRestart
    interval: 5000
    onTriggered: if (!logind.running) logind.running = true
  }

  function _onLogind(line) {
    const words = line.split(" ")
    switch (words[0]) {
    case "ready":
      root.session = words[1] === "-" ? "" : words[1]
      root.logindReady = true
      console.info("idle: logind: watching sleep and " + (root.session || "no session") + " (max delay " + words[2] + " ms)")
      return
    case "inhibitor":
      root.inhibitor = words[1] === "on"
      console.info("idle: logind: sleep inhibitor " + words.slice(1).join(" "))
      return
    case "sleep":
      console.info("idle: logind: going to sleep: locking first")
      root._sleeping = true
      if (Lock.lock() !== "") console.warn("idle: logind: could not lock before sleep")
      root._checkSecure()
      return
    case "released":
      root._sleeping = false
      secureWait.stop()
      console.info("idle: logind: sleep let go after " + words[1] + " ms (" + words[2] + ")")
      return
    case "resume":
      root._sleeping = false
      secureWait.stop()
      console.info("idle: logind: resumed")
      if (ThemeAuto.on) ThemeAuto.check()
      return
    case "lock":
      console.info("idle: logind: Lock signal: locking")
      if (Lock.lock() !== "") console.warn("idle: logind: could not lock")
      return
    case "unlock":
      console.info("idle: logind: Unlock signal ignored (only the password unlocks)")
      return
    case "error":
      console.warn("idle: logind: " + words.slice(1).join(" "))
      return
    }
    console.warn("idle: logind: unknown line: " + line)
  }

  // the lock is confirmed (WlSessionLock.secure): let the sleep go on. Polled while
  // waiting (secure is read live, Lock.isSecure()); nagi-logind's own deadline is the
  // fallback
  function _checkSecure() {
    if (!root._sleeping) return
    if (Lock.isSecure()) {
      root._sleeping = false
      secureWait.stop()
      console.info("idle: logind: lock confirmed: sleep can go on")
      logind.write("locked\n")
    } else {
      secureWait.start()
    }
  }

  Timer {
    id: secureWait
    interval: 10
    repeat: true
    onTriggered: root._checkSecure()
  }

  // ------------------------------------------------------------ commands

  // "" | "on" | "off" | "toggle" → "on"/"off", or "error: …"
  function inhibitCommand(arg) {
    const a = arg.trim().toLowerCase()
    if (a === "on" || a === "off") root.setManual(a === "on")
    else if (a === "toggle") root.setManual(!root.manual)
    else if (a !== "") return "error: usage: nagi idle inhibit [on|off|toggle]"
    return root.manual ? "on" : "off"
  }

  // ac | battery | off → "" or an error
  function simulate(arg) {
    const a = arg.trim().toLowerCase()
    if (a !== "ac" && a !== "battery" && a !== "off") return "usage: nagi idle simulate ac|battery|off"
    root.simulated = a === "off" ? "" : a
    console.info("idle: power source " + (a === "off" ? "from UPower again (" + root.source + ")" : "simulated: " + a))
    return ""
  }

  function statusJson() {
    const stages = {}
    for (const s of root.stageNames) stages[s] = { seconds: root.times[s], idle: root._stages[s].isIdle }
    const by = []
    if (root.manual) by.push("manual")
    if (root.recording) by.push("recording")
    if (root.waylandInhibited) by.push("wayland")
    return JSON.stringify({
      source: root.source, upowerOnBattery: UPower.onBattery, simulated: root.simulated,
      times: root.times, stages: stages, stage: root.stage,
      idleSeconds: root.idleSeconds(),
      inhibited: by.length > 0, inhibitedBy: by, manual: root.manual,
      dimmed: root.dimmed, screenOff: root.screenOff,
      logind: { running: logind.running, ready: root.logindReady,
                inhibitor: root.inhibitor, session: root.session },
      lock: { locked: Lock.locked, secure: Lock.isSecure() }
    })
  }

  Component.onCompleted: {
    root._updateWaylandInhibited()
    console.info("idle: on (" + root.source + "): " + root._timesText())
  }
}
