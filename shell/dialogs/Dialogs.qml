pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import qs

// State of the system dialogs and the power menu; ConfirmDialog and PowerMenu draw them.
//   confirm(action, detail)  poweroff | reboot | logout | empty-trash: opens the
//                    confirmation dialog; detail: a line of text under the title (the
//                    trash: how many items go)
//   ask(what, then)  the same dialog for another part's action. `destructive: false` when it deletes
//                    nothing and doesn't end the session (Restart the shell): the action's button is the
//                    neutral main one and has the focus; not said: destructive
//   openMenu()       the power menu (Lock, Suspend, Restart, Shut down, Log out)
// Confirming runs `nagi system <action>` (empty-trash: `nagi trash empty --all`) (NAGI_DRY_RUN=1 in its environment: it only
// logs "would run: …"). Its output goes to the shell log.
// Countdown (Shut down, Restart, and Log out with no app open): the dialog acts on its own
// after dialog.countdown ms unless cancelled; "… now" acts at once.
// Log out with apps open: no countdown, the apps are listed and the button is "Log out anyway".
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  readonly property var specs: ({
    poweroff: { title: "Shut down the computer?", kanji: "止", verb: "Shuts down", button: "Shut down now" },
    reboot:   { title: "Restart the computer?", kanji: "再", verb: "Restarts", button: "Restart now" },
    logout:   { title: "Log out?", kanji: "出", verb: "Logs out", button: "Log out now", anyway: "Log out anyway" },
    "empty-trash": { title: "Empty the trash?", kanji: "空", button: "Empty trash", noCountdown: true }
  })

  // ------------------------------------------------------------ dialog
  property string action: ""          // the open dialog, "" = none
  readonly property var spec: action === "custom" ? custom : specs[action] || null
  // ask()'s dialog: its spec, and what accepting it does
  property var custom: null
  property var _then: null
  // destructive: focus starts on Cancel, the action button has the red border. Else the
  // action is the main button (filled, no red), with the focus
  readonly property bool destructive: action !== "custom" || !custom || custom.destructive !== false
  // logout: apps still open when the dialog opened, [{ name, icon }]
  property var apps: []
  // a line of text under the title ("" = none)
  property string detail: ""
  property bool counting: false
  property int remaining: 0           // ms left in the countdown
  property real _deadline: 0

  readonly property string buttonLabel: !spec ? ""
                                     : action === "logout" && apps.length > 0 ? spec.anyway
                                     : spec.button

  // "" on success, else an error
  function confirm(a, detail) {
    if (!root.specs[a]) return "unknown action '" + a + "' (poweroff, reboot, logout, empty-trash)"
    root.menuOpen = false
    root.detail = detail || ""
    root.apps = a === "logout" ? root._openApps() : []
    root.counting = root.apps.length === 0 && Theme.dialog.countdown > 0 && !root.specs[a].noCountdown
    root.remaining = Theme.dialog.countdown
    root._deadline = Date.now() + Theme.dialog.countdown
    root.action = a
    // test only: a frozen clock in the nested session (visual shots) freezes the countdown too
    const frozen = Quickshell.env("NAGI_NESTED") === "1" && !!Quickshell.env("NAGI_FIXED_TIME")
    if (root.counting && !frozen) tick.start()
    console.info("dialogs: " + a + " (" + (root.counting ? "countdown " + Theme.dialog.countdown + " ms"
                                         : a === "logout" ? root.apps.length + " apps open"
                                         : root.detail || "no countdown") + ")")
    return ""
  }

  // a dialog for someone else's action: { title, detail, button, destructive (true) },
  // no countdown. "" or an error
  function ask(what, then) {
    if (root.action !== "") return "a dialog is already open"
    root.menuOpen = false
    root.custom = { title: what.title, kanji: "確", button: what.button, destructive: what.destructive }
    root._then = then
    root.detail = what.detail || ""
    root.apps = []
    root.counting = false
    root.action = "custom"
    console.info("dialogs: ask \"" + what.title + "\"")
    return ""
  }

  function cancel() {
    if (root.action === "") return
    console.info("dialogs: " + root.action + " cancelled"
                 + (root.counting ? " with " + root.remaining + " ms left" : ""))
    tick.stop()
    root.action = ""
  }

  // the action button, or the countdown's end
  function accept() {
    if (root.action === "") return
    const a = root.action
    tick.stop()
    root.action = ""
    if (a === "custom") {
      const then = root._then
      root._then = null
      console.info("dialogs: confirmed")
      if (then) then()
      return
    }
    root.run(a === "empty-trash" ? ["trash", "empty", "--all"] : ["system", a])
  }

  Timer {
    id: tick
    interval: 100
    repeat: true
    onTriggered: {
      root.remaining = Math.max(0, root._deadline - Date.now())
      if (root.remaining <= 0) {
        console.info("dialogs: " + root.action + " countdown ended")
        root.accept()
      }
    }
  }

  // DesktopEntries scans the application folders on first use, in the background: touch it
  // at startup so the lookups below find the entries when the dialog opens
  // (var: at a live reload the old generation reads it once more and gets undefined)
  readonly property var _desktopEntries: DesktopEntries.applications.values.length

  // unique apps of the open windows, named from their desktop entry when there is one
  function _openApps() {
    const seen = {}
    const out = []
    for (const t of ToplevelManager.toplevels.values) {
      const id = t.appId || ""
      if (id === "" || seen[id]) continue
      seen[id] = true
      const entry = DesktopEntries.heuristicLookup(id)
      out.push({ name: entry && entry.name ? entry.name : id,
                 icon: entry && entry.icon ? Quickshell.iconPath(entry.icon, true) : "" })
    }
    return out
  }

  // ------------------------------------------------------------ power menu
  property bool menuOpen: false

  function openMenu() {
    if (root.action !== "") return  // a dialog is up: it keeps the screen
    root.menuOpen = true
  }

  function closeMenu() { root.menuOpen = false }

  function toggleMenu() {
    if (root.menuOpen) root.closeMenu()
    else root.openMenu()
  }

  // power menu entries: lock and suspend run at once, the rest ask first
  function choose(id) {
    root.menuOpen = false
    if (id === "lock" || id === "suspend") root.run(["system", id])
    else root.confirm(id)
  }

  // ------------------------------------------------------------ running
  // one at a time; output and exit code go to the log
  function run(args) {
    if (runner.running) {
      console.warn("dialogs: `nagi " + args.join(" ") + "` ignored, `nagi " + runner.command.slice(1).join(" ") + "` still running")
      return
    }
    console.info("dialogs: nagi " + args.join(" "))
    runner.command = [root.nagi].concat(args)
    runner.running = true
  }

  Process {
    id: runner
    stdout: StdioCollector { id: runOut }
    stderr: StdioCollector { id: runErr }
    onExited: code => {
      const out = (runOut.text + runErr.text).trim()
      if (out !== "") console.info("dialogs: " + out.split("\n").join(" / "))
      if (code !== 0) console.warn("dialogs: `nagi " + runner.command.slice(1).join(" ") + "` exited with " + code)
    }
  }
}
