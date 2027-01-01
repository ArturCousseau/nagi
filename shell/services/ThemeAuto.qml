pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.capture

// Light and dark by the clock (63a; settings.json appearance.auto, `nagi theme auto`). This only
// knows when to ask: `nagi theme auto check` decides, switches the theme as `nagi theme set` does and
// says when the next time is. Asked when that time comes, when the setting changes, after a
// suspend (idle/Idle.qml), and when the clock goes back or the time zone changes. Once a minute, on the minute, two
// numbers are compared: nothing is read or run. Off: no clock at all.
// A capture being selected, its countdown or a recording: asked once it is over.
// (A time that went by with no shell: `nagi shell run`, before the first picture.)
// Log lines start with "theme: auto:".
Singleton {
  id: root

  readonly property var _auto: Settings.get("appearance", "auto") || ({})
  readonly property bool on: _auto.on === true
  readonly property string _times: on ? _auto.light + " " + _auto.dark : ""
  on_TimesChanged: root.check()

  // not while something on the screen is being taken
  readonly property bool held: Capture.open || Capture.countdown > 0 || Recording.state !== null

  property real next: 0        // epoch ms; 0: not known yet
  property real _seen: 0       // the clock at the last look
  property bool _wanted: false // asked for while it couldn't be
  property string _said: ""    // the last error, said once

  // tests in the nested session: a file with the epoch seconds to take for now
  readonly property string _fake: Quickshell.env("NAGI_NESTED") === "1" ? Quickshell.env("NAGI_THEME_CLOCK") || "" : ""
  function _now() {
    return (root._fake !== "" ? Number(fakeClock.text()) * 1000 : 0) || Date.now()
  }

  function check() {
    if (proc.running || root.held || !Startup.settled) {
      root._wanted = true
      return
    }
    root._wanted = false
    proc.running = true
  }

  function _look() {
    const now = root._now()
    const back = now < root._seen - 2000
    root._seen = now
    if (!root.on) return
    if (root._wanted || back || now >= root.next) root.check()
    else if (root.next - now < 61000) {
      soon.interval = root.next - now + 20
      soon.restart()
    }
  }

  // the minute may be said some ms before it starts: the last stretch is waited for
  Timer {
    id: soon
    onTriggered: root._look()
  }

  // a shot or a recording may still be reading the screen right after
  onHeldChanged: if (!held) settle.restart()
  Timer {
    id: settle
    interval: 1500
    onTriggered: if (root._wanted) root.check()
  }

  Connections {
    target: Startup
    function onSettledChanged() { if (root.on) root.check() }
  }

  SystemClock {
    enabled: root.on
    precision: SystemClock.Minutes
    onDateChanged: root._look()
  }

  // the time zone: /etc/localtime is a link that is replaced, which only its folder tells
  LazyLoader {
    active: root.on
    FileView {
      path: "/etc/"   // (without the slash Quickshell watches "" too, and warns)
      watchChanges: true
      printErrors: false
      onFileChanged: zone.restart()
    }
  }
  Timer {
    id: zone
    interval: 1000
    onTriggered: if (root.on) root.check()
  }

  FileView {
    id: fakeClock
    path: root._fake
    blockLoading: true
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoaded: root._look()
  }

  Process {
    id: proc
    command: [Quickshell.shellDir + "/../bin/nagi", "theme", "auto", "check", "--json"]
    stdout: StdioCollector { id: out }
    stderr: StdioCollector { id: err }
    onExited: code => {
      let r = null
      try { r = JSON.parse(out.text) } catch (e) {}
      const said = err.text.trim()
      if (said !== "" && said !== root._said) console.warn("theme: auto: " + said)
      root._said = said
      // it failed (a file that can't be written): not again every minute
      root.next = code === 0 && r ? r.next || 0 : root._now() + 3600 * 1000
      // the times can't be used: nothing to wait for until they change
      if (code === 0 && r && r.next === null) root.next = Infinity
      if (r && r.switched) console.info("theme: auto: " + r.switched)
      if (r && r.waiting) root._wanted = true
      else if (root._wanted) root.check()
      else root._look()   // the next one may be less than a minute away
    }
  }
}
