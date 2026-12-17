pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io

// Runs `nagi` commands for a panel, one at a time, and remembers how each item's went:
// run(key, args, state) → state[key] = { busy: state } while it works, { error } when it
// fails (until the next try); text(key) is what the item shows. Log lines start with `name`.
Item {
  id: root

  property string name: "applet"
  property var state: ({})
  readonly property bool busy: proc.running
  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  visible: false

  function run(key, args, label) {
    if (proc.running) return
    console.info(root.name + ": nagi " + args.join(" "))
    root._set(key, { busy: label || "working…" })
    proc.key = key
    proc.command = [root.nagi].concat(args)
    proc.running = true
  }

  // a command with nothing to wait for (opens a window, copies)
  function launch(args) {
    console.info(root.name + ": nagi " + args.join(" "))
    Quickshell.execDetached([root.nagi].concat(args))
  }

  function working(key) { return state[key] !== undefined && state[key].busy !== undefined }
  function failed(key) { return state[key] !== undefined && state[key].error !== undefined }
  function text(key) { return state[key] ? state[key].busy || state[key].error || "" : "" }

  function _set(key, value) {
    const s = Object.assign({}, root.state)
    if (value) s[key] = value
    else delete s[key]
    root.state = s
  }

  Process {
    id: proc
    property string key: ""
    stdout: StdioCollector {}
    stderr: StdioCollector { id: err }
    onExited: code => {
      console.info(root.name + ": " + command.slice(1).join(" ") + " → " + code)
      const lines = err.text.trim().split("\n")
      root._set(key, code === 0 ? null : { error: lines[lines.length - 1].replace(/^nagi: /, "") || "failed" })
    }
  }
}
