import QtQuick
import Quickshell.Io
import qs
import qs.components

// The About page's diagnostics (`view: "doctor"`): `nagi doctor --json`, run when the page is
// shown and by "Run again", in the background. How many warnings and failures, then the text of
// each and how to fix it, the failures first.
Column {
  id: root

  property var rows: []
  readonly property var row: rows.length ? rows[0] : null
  property var report: null          // the last answer; null: none yet
  property bool failed: false        // it gave no answer
  readonly property var issues: {
    const all = report ? report.checks.filter(c => c.status !== "ok") : []
    return all.filter(c => c.status === "fail").concat(all.filter(c => c.status !== "fail"))
  }

  function count(n, one, many) {
    return n === 0 ? "" : n === 1 ? "1 " + one : n + " " + many
  }

  function run() {
    if (!proc.running) proc.running = true
  }
  Component.onCompleted: root.run()

  Process {
    id: proc
    command: [SettingsState.nagi, "doctor", "--json"]
    stdout: StdioCollector { id: out }
    stderr: StdioCollector {}
    onExited: code => {   // 1: something fails, and it says what
      let r = null
      try { r = JSON.parse(out.text) } catch (e) {}
      root.failed = !r || !Array.isArray(r.checks)
      root.report = root.failed ? null : r
    }
  }

  SettingsRow {
    visible: !!root.row
    width: root.width
    row: root.row ? Object.assign({}, root.row, { label:
      root.failed ? "No answer"
      : !root.report ? "Checking…"
      : root.issues.length === 0 ? "All checks passed"
      : [root.count(root.report.fail, "failure", "failures"), root.count(root.report.warn, "warning", "warnings")].filter(s => s).join(", ") }) : null
    ownDetail: proc.running ? "nagi doctor is running…" : root.failed ? "Run nagi doctor in a terminal to see why"
      : root.report ? "nagi doctor · " + root.count(root.report.checks.length, "check", "checks") : ""
    own: SettingsButton {
      tab: true
      dim: proc.running
      text: root.row && root.row.buttonLabel ? root.row.buttonLabel : "Run again"
      line: "nagi doctor"
      onClicked: root.run()
    }
  }

  Repeater {
    model: root.issues
    ListItem {
      required property var modelData
      width: root.width
      clickable: false
      wrap: true
      text: modelData.text
      detail: (modelData.status === "fail" ? "Failure" : "Warning") + (modelData.fix ? " · fix: " + modelData.fix : "")
      warning: modelData.status === "fail"
      line: "nagi doctor"
    }
  }
}
