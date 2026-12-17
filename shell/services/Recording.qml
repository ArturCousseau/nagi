pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "js/capture.js" as C

// The recording in progress, for the bar's chip and its panel (applets/recording).
// Reads $NAGI_STATE_DIR (default ${XDG_STATE_HOME:-~/.local/state}/nagi) record.json, which
// `nagi record` keeps only while it records (docs/agents/capture.md), and doesn't trust it
// alone: every recording.poll ms it reads it again and checks that the recorder's pid still has its start time
// (/proc/<pid>/stat) and reads the file's size. A dead recorder (its supervisor killed too,
// so nobody cleaned up) and the file is removed here: the chip goes.
//   active        recording now (the file says so and the recorder lives)
//   elapsed       seconds recorded, pauses left out; ticks every second
//   paused, canPause, summary ("region 812 × 466 · with system audio"), size ("18 MB"), file
// Log lines start with "recording:".
Singleton {
  id: root

  readonly property string stateDir: {
    const own = Quickshell.env("NAGI_STATE_DIR")
    if (own) return own
    const xdg = Quickshell.env("XDG_STATE_HOME")
    return (xdg ? xdg : Quickshell.env("HOME") + "/.local/state") + "/nagi"
  }
  readonly property string path: stateDir + "/record.json"

  property var state: null
  // the recorder answered the last check
  property bool alive: false
  readonly property bool active: state !== null && alive
  readonly property bool paused: active && state.paused === true
  readonly property bool canPause: active && C.canPause(state.recorder)
  readonly property string summary: active ? C.recordSummary(state) : ""
  readonly property string file: active ? state.file : ""
  property string size: ""
  property real now: Date.now() / 1000
  readonly property int elapsed: active ? C.recordElapsed(state, Math.floor(now)) : 0
  readonly property string elapsedText: C.elapsedText(elapsed)

  function _read() {
    const s = C.parseState(stateFile.text())
    const same = s && root.state && s.pid === root.state.pid && s.pidStart === root.state.pidStart
    root.state = s
    if (!same) {
      root.alive = false
      root.size = ""
    }
    if (s) root._check()
  }

  function _check() {
    if (!root.state || check.running) return
    // line 1: the stat line ("" when gone); line 2: the file's size in bytes
    check.command = ["sh", "-c", "printf '%s\\n' \"$(cat /proc/\"$1\"/stat 2>/dev/null)\"; stat -c %s -- \"$2\" 2>/dev/null",
                     "sh", String(root.state.pid), root.state.file]
    check.running = true
  }

  Process {
    id: check
    stdout: StdioCollector {
      onStreamFinished: {
        if (!root.state) return
        const lines = text.split("\n")
        const ok = C.procStartTime(lines[0]) === String(root.state.pidStart)
        if (!ok) {
          console.info("recording: recorder " + root.state.pid + " is gone; removing " + root.path)
          root.alive = false
          root.state = null
          Quickshell.execDetached(["rm", "-f", "--", root.path])
          return
        }
        if (!root.alive) console.info("recording: " + root.state.recorder + " pid " + root.state.pid + " -> " + root.state.file)
        root.alive = true
        const bytes = Number(lines[1])
        root.size = lines[1] !== "" && isFinite(bytes) ? C.sizeText(bytes) : ""
      }
    }
  }

  // the file is read again each time too (cheap): a watch may miss its creation or removal;
  // reading it checks the recorder
  Timer {
    interval: Theme.recording.poll
    repeat: true
    running: true
    onTriggered: {
      root.now = Date.now() / 1000
      stateFile.reload()
    }
  }

  FileView {
    id: stateFile
    path: root.path
    watchChanges: true
    printErrors: false
    onLoaded: root._read()
    onLoadFailed: {
      root.state = null
      root.alive = false
    }
    onFileChanged: reload()
  }
}
