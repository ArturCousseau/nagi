pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Pam
import qs
import qs.services

// State of the lock screen (LockScreen draws it: a WlSessionLock surface per monitor, or
// the demo window). Never reads, logs or keeps a password: the field's text goes from the
// view to submit() and straight into the PAM conversation.
//   lock()            lock the session ("" or an error); `nagi system lock`
//   submit(password)  try it with PAM (an empty field is never sent)
//   setDemo(state)    empty|typing|verifying|wrong|caps|lockedout: the screen in a
//                     simulated state in a plain overlay window, no PAM, no session lock;
//                     "off" closes it. Refused while the session is really locked.
//
// PAM service: `nagi lock faillock --json` (.service): /etc/pam.d/nagi-lock when installed,
// else "login". The same call gives the faillock settings and the user's failed attempts,
// read again after every failure: "Wrong password. N attempts left." / "Too many attempts.
// Try again at HH:MM." A lockout releases the field when its time has passed (checked every
// lock.retryPoll ms).
//
// Restart while locked: ext-session-lock keeps the compositor locked when the shell dies.
// A marker in $XDG_RUNTIME_DIR/nagi (one per Hyprland instance) says the session was
// locked; a shell starting with it locks again at once (the compositor must allow it:
// misc.allow_session_lock_restore). Only unlock() clears it.
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"
  readonly property string user: Quickshell.env("USER") || Quickshell.env("LOGNAME") || ""
  readonly property string markerDir: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/nagi"
  readonly property string markerPath: markerDir + "/lock-"
    + (Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") || Quickshell.env("WAYLAND_DISPLAY") || "session")

  // the lock asked for; true from the start when the marker says the session was locked
  // (blocking read, so the WlSessionLock never starts unlocked after a restart)
  property bool locked: _markerLocked()
  // the compositor confirmed it: WlSessionLock.secure, read live through LockScreen
  property var secureProbe: null
  function isSecure() {
    return root.secureProbe ? root.secureProbe() === true : false
  }
  property string demo: ""

  // "idle" | "verifying" | "wrong" | "lockedout"
  property string phase: "idle"
  // the field on the focused surface has text (from the view; never the text itself)
  property bool typing: false
  // `nagi lock faillock --json`, null until read
  property var faillock: null
  // PAM service and directory. Nested only (NAGI_NESTED=1): NAGI_LOCK_PAM_DIR and
  // NAGI_LOCK_PAM_SERVICE point at a test service (`nagi-dev nested pam-test`), never the
  // real stack's files; bin/nagi reads the same two for the faillock settings.
  readonly property bool nested: Quickshell.env("NAGI_NESTED") === "1"
  readonly property string pamDir: nested && Quickshell.env("NAGI_LOCK_PAM_DIR") ? Quickshell.env("NAGI_LOCK_PAM_DIR") : "/etc/pam.d"
  readonly property string service: faillock && faillock.service ? faillock.service : "login"
  // epoch s when a lockout ends; 0 = unknown
  property real lockedUntil: 0

  // the field empties itself (after a submit, a failure, Esc)
  signal clearField()

  // ------------------------------------------------------------ what the view shows
  readonly property var demoPhases: ({ empty: "idle", typing: "idle", caps: "idle",
                                       verifying: "verifying", wrong: "wrong", lockedout: "lockedout" })
  readonly property string shownPhase: demo !== "" ? demoPhases[demo] : phase
  readonly property bool caps: demo === "caps" || (demo === "" && CapsLock.on)
  // dots a demo starts with (the canvas: 8 while typing, 4 with Caps Lock; verifying keeps 8)
  readonly property int demoDots: demo === "typing" || demo === "verifying" ? 8 : demo === "caps" ? 4 : 0

  readonly property string message: {
    const f = root.faillock
    if (root.shownPhase === "wrong") {
      // demo: one failure on the real settings
      const left = root.demo !== "" ? (f && f.deny > 0 ? f.deny - 1 : -1)
                                    : (f && f.attemptsLeft !== null && f.attemptsLeft !== undefined ? f.attemptsLeft : -1)
      if (left < 0) return "Wrong password."
      return "Wrong password. " + left + (left === 1 ? " attempt left." : " attempts left.")
    }
    if (root.shownPhase === "lockedout") {
      const until = root.demo !== "" ? (f && f.unlockTime > 0 ? Date.now() / 1000 + f.unlockTime : 0)
                                     : root.lockedUntil
      if (!(until > 0)) return "Too many attempts. Try again later."
      return "Too many attempts. Try again at " + new Date(until * 1000).toLocaleString(Qt.locale("en_US"), Settings.clock.timeFormat) + "."
    }
    return ""
  }

  // the LED is polled while the lock screen shows (the field warns about Caps Lock)
  Binding {
    target: CapsLock
    property: "lockWatch"
    value: root.locked || root.demo !== ""
  }

  // ------------------------------------------------------------ commands

  function lock() {
    if (root.demo !== "") root.setDemo("off")
    if (root.locked) return ""
    console.info("lock: locking (pam service " + root.service + ")")
    root.phase = "idle"
    root._setNotice("", false)
    root.clearField()
    root.locked = true
    root._writeMarker("locked")
    root.refreshFaillock()
    return ""
  }

  // "" on success, else an error
  function setDemo(state) {
    if (state === "off") {
      if (root.demo !== "") console.info("lock: demo off")
      root.demo = ""
      root.clearField()
      return ""
    }
    if (root.demoPhases[state] === undefined)
      return "unknown demo state '" + state + "' (empty, typing, verifying, wrong, caps, lockedout, off)"
    if (root.locked) return "the session is locked: no demo over a real lock"
    console.info("lock: demo " + state)
    root.clearField()
    root.demo = state
    root.refreshFaillock()
    return ""
  }

  // the password goes straight to PAM; empty, verifying or locked out: not sent
  function submit(password) {
    if (root.demo !== "") {
      console.info("lock: demo: Enter, nothing sent")
      return
    }
    if (!root.locked) return
    if (password === "") {
      console.info("lock: empty field, not sent")
      return
    }
    if (root.phase === "verifying" || root.phase === "lockedout") return
    root.phase = "verifying"
    root._setNotice("", false)
    root._answered = false
    root._conversing = true
    root._pending = password
    console.info("lock: verifying (pam service " + root.service + " in " + root.pamDir + ")")
    verifyTimer.restart()
    if (!pam.start()) root._cancel("pam: could not start the conversation", "Couldn't verify. Try again.")
  }

  function edited(hasText) {
    root.typing = hasText
    if (hasText && root.phase === "wrong") root.phase = "idle"
    if (hasText) root._setNotice("", false)
  }

  function refreshFaillock() {
    if (!faillockProc.running) faillockProc.running = true
  }

  function statusJson() {
    return JSON.stringify({
      locked: root.locked, secure: root.isSecure(), demo: root.demo,
      state: root.demo !== "" ? root.demo
             : root.phase === "idle" ? (root.typing ? "typing" : "empty") : root.phase,
      caps: root.caps, notice: root.notice, service: root.service, pamDir: root.pamDir,
      user: root.user, faillock: root.faillock
    })
  }

  // ------------------------------------------------------------ PAM

  // One conversation per submit. Quickshell emits responseRequiredChanged and then
  // pamMessage for the same message, and respond() doesn't clear responseRequired until the
  // next message: so only pamMessage is handled, once per message. (Answering on both was
  // the "stuck in verifying" bug: the second call took the same prompt for a second one and
  // aborted, and abort() emits neither completed nor error.)
  //   secret prompt (no echo), the first one  → the password
  //   any other prompt (visible, or a second secret one) → cancelled: the lock screen can't
  //                                           answer it; PAM's text goes on the line
  //   info / error                            → on the line under the field
  // Every message is logged (kind, text, responseRequired), and the result; never the
  // response. No result within lock.verifyTimeout ms → cancelled, "Couldn't verify. Try
  // again.", back to empty. abort() emits nothing, so every cancel resets the state itself.
  property var _pending: null
  property bool _answered: false
  // true from submit() to the first final event: Quickshell may send error() and then
  // completed(Error) for the same failure; only the first one counts
  property bool _conversing: false
  // PAM's info/error text (or a cancel's) for the line under the field; cleared by typing
  property string notice: ""
  property bool noticeIsError: false
  readonly property string shownNotice: demo !== "" ? "" : notice

  function _setNotice(text, isError) {
    root.notice = text
    root.noticeIsError = isError
  }

  function _onPamMessage() {
    const kind = !pam.responseRequired ? (pam.messageIsError ? "error" : "info")
               : pam.responseVisible ? "prompt-visible" : "prompt-secret"
    console.info("lock: pam: " + kind + " \"" + pam.message + "\" (responseRequired " + pam.responseRequired + ")")
    if (!pam.responseRequired) {
      if (pam.message !== "") {
        root._setNotice(pam.message, pam.messageIsError)
        if (/locked|too many/i.test(pam.message)) root._pamSaidLocked = true
      }
      return
    }
    if (kind === "prompt-secret" && !root._answered && root._pending !== null) {
      const p = root._pending
      root._pending = null
      root._answered = true
      pam.respond(p)
      return
    }
    root._cancel("pam asked for something the lock screen can't answer (" + kind + ")",
                 pam.message !== "" ? pam.message : "Couldn't verify. Try again.")
  }

  function _cancel(reason, text) {
    console.warn("lock: verification cancelled: " + reason)
    root._conversing = false
    root._pending = null
    verifyTimer.stop()
    if (pam.active) pam.abort()
    root.clearField()
    root.phase = "idle"
    root._setNotice(text, true)
  }

  Timer {
    id: verifyTimer
    interval: Math.max(1000, Theme.lock.verifyTimeout)
    onTriggered: root._cancel("no result from PAM after " + interval + " ms", "Couldn't verify. Try again.")
  }

  function _unlock() {
    console.info("lock: unlocked")
    root.phase = "idle"
    root.lockedUntil = 0
    root._setNotice("", false)
    root.clearField()
    root.locked = false
    root._writeMarker("unlocked")
  }

  // after a failure, the faillock tally decides: wrong password or locked out
  property bool _afterFailure: false
  property bool _pamSaidLocked: false

  function _failed() {
    root._afterFailure = true
    root.clearField()
    root.refreshFaillock()
  }

  function _decide() {
    const f = root.faillock
    root._afterFailure = false
    if ((f && f.locked) || root._pamSaidLocked) {
      root._lockout()
    } else {
      root.phase = "wrong"
      console.info("lock: wrong password" + (f && f.attemptsLeft !== null ? " (" + f.attemptsLeft + " attempts left)" : ""))
    }
    root._pamSaidLocked = false
  }

  function _lockout() {
    const f = root.faillock
    root.lockedUntil = f && f.lockedUntil > 0 ? f.lockedUntil : 0
    root.phase = "lockedout"
    console.info("lock: locked out" + (root.lockedUntil > 0 ? " until " + new Date(root.lockedUntil * 1000).toTimeString() : ""))
  }

  PamContext {
    id: pam
    config: root.service
    configDirectory: root.pamDir
    user: root.user

    onPamMessage: root._onPamMessage()
    onCompleted: result => {
      console.info("lock: pam: result " + PamResult.toString(result) + (root._conversing ? "" : " (already handled)"))
      if (!root._conversing) return
      root._conversing = false
      verifyTimer.stop()
      root._pending = null
      if (!root.locked) return
      if (result === PamResult.Success) {
        root._unlock()
      } else if (result === PamResult.Error) {
        // not a verdict on the password (a module failed): try again, no attempt shown
        root._cancel("pam result " + PamResult.toString(result), "Couldn't verify. Try again.")
      } else {
        if (result === PamResult.MaxTries) root._pamSaidLocked = true
        root._failed()
      }
    }
    onError: error => {
      console.info("lock: pam: error " + PamError.toString(error) + (root._conversing ? "" : " (already handled)"))
      if (root._conversing && root.locked) root._cancel("pam error " + PamError.toString(error), "Couldn't verify. Try again.")
    }
  }

  // ------------------------------------------------------------ faillock

  Process {
    id: faillockProc
    command: [root.nagi, "lock", "faillock", "--json"]
    stdout: StdioCollector {
      onStreamFinished: {
        try {
          root.faillock = JSON.parse(text)
        } catch (e) {
          console.warn("lock: can't read faillock state: " + e.message)
        }
        if (root._afterFailure) {
          root._decide()
        } else if (root.locked && root.faillock && root.faillock.locked && root.phase !== "verifying") {
          root._lockout()  // locked out already (sudo, a tty): say so before a try
        } else if (root.phase === "lockedout" && root.faillock && !root.faillock.locked) {
          console.info("lock: lockout over")
          root.phase = "idle"
          root.lockedUntil = 0
        }
      }
    }
    onExited: code => {
      if (code !== 0) console.warn("lock: nagi lock faillock exited " + code)
      if (code !== 0 && root._afterFailure) root._decide()
    }
  }

  // a lockout with a known end: re-read the tally once it has passed; unknown end: every
  // tick (a PAM "locked" message with an unreadable tally)
  Timer {
    running: root.phase === "lockedout"
    repeat: true
    interval: Math.max(250, Theme.lock.retryPoll)
    onTriggered: {
      if (root.lockedUntil <= 0 || Date.now() / 1000 >= root.lockedUntil) root.refreshFaillock()
    }
  }

  // ------------------------------------------------------------ marker

  function _markerLocked() {
    const t = (marker.text() || "").trim()
    if (t === "locked") console.info("lock: " + root.markerPath + " says the session was locked: locking again")
    return t === "locked"
  }

  function _writeMarker(state) {
    markerWrite.command = ["sh", "-c", "mkdir -p \"$1\" && printf '%s\\n' \"$2\" > \"$3\"",
                           "sh", root.markerDir, state, root.markerPath]
    markerWrite.running = true
  }

  FileView {
    id: marker
    path: root.markerPath
    blockLoading: true
    printErrors: false
  }

  Process {
    id: markerWrite
    onExited: code => { if (code !== 0) console.warn("lock: could not write " + root.markerPath) }
  }

  Component.onCompleted: {
    root.refreshFaillock()
  }
}
