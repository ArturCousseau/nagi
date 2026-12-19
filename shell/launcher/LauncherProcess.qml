import Quickshell.Io

// One launcher action running: its output and a failing exit code go to the shell log,
// then the object goes away. One per run (a slow command doesn't hold the next one).
Process {
  id: root

  property string line: ""

  stdout: StdioCollector { id: out }
  stderr: StdioCollector { id: err }
  onExited: code => {
    const text = (out.text + err.text).trim()
    if (text !== "") console.info("launcher: " + text.split("\n").join(" / "))
    if (code !== 0) console.warn("launcher: `" + root.line + "` exited with " + code)
    root.destroy()
  }
}
