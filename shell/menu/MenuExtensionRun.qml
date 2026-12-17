import Quickshell.Io

// One run of an extension's backend (its argv holds the time limit). Cancelled runs are
// marked stale and report nothing; the object goes away when the process ends.
Process {
  id: root

  property string extId: ""
  property string key: ""
  property bool stale: false
  signal done(int code, string out, string err)

  function cancel() {
    root.stale = true
    root.running = false  // SIGTERM to `timeout`, which passes it to the backend's group
  }

  stdout: StdioCollector { id: collected }
  stderr: StdioCollector { id: errors }
  onExited: code => {
    if (!root.stale) root.done(code, collected.text, errors.text)
    root.destroy()
  }
}
