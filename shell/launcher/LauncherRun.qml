import Quickshell.Io

// One run of an extension's backend, in its own process (its argv holds the time limit,
// and the secrets runner when it has secrets). Cancelled runs are marked stale and report
// nothing; the object goes away when the process ends.
Process {
  id: root

  property string key: ""
  property bool stale: false
  signal done(int code, string out, string err)

  function cancel() {
    root.stale = true
    root.running = false  // SIGTERM to `timeout` (or the runner exec'd into it): the backend's group goes
  }

  stdout: StdioCollector { id: collected }
  stderr: StdioCollector { id: errors }
  onExited: code => {
    if (!root.stale) root.done(code, collected.text, errors.text)
    root.destroy()
  }
}
