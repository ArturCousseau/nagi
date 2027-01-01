pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import qs
import qs.components.thumbnails
import "js/windows.js" as W
import "../windows/js/mru.js" as M
import "../windows/js/workspaces.js" as S

// The windows, minimize and restore, for every part of the shell (the dock, the keybind
// through `nagi window`, alt-tab and the overview). Not the dock's: the dock only reads
// `minimized` and calls minimize / restore. The logic is in js/windows.js (pure, tested in
// Node); this file talks to Hyprland (its lists come from HyprlandState, never a binding on
// Quickshell's own).
//
// Hyprland has no minimize: a minimized window is parked on the special workspace
// "special:minimized" (W.MINIMIZED). `minimized` is derived live from Hyprland's
// windows (HyprlandState), so it never disagrees with the compositor (a window moved out by hand is simply no
// longer minimized).
//   minimize(address)         "" = the active window. Records where it came from, moves it
//                             there silently, and when it had focus hands focus to the most
//                             recently focused window of the same workspace (never another
//                             workspace; none left: no window has focus). No pointer warp.
//   restore(address, where)   back to its origin workspace (going there) or to the current
//                             one: `where` "origin" | "current" | "" (= restoreTo). Focused,
//                             no pointer warp.
//   restoreLast()             the newest minimized window
//   close(address)            a close request (graceful: the app may ask)
//   focus(address)            focus it (switching to its workspace), no pointer warp: the
//                             dock's left click and its menu's window rows
// Effect (dock.json `minimizeAnimation`, DockState keeps it in step; js/windows.js effect):
//   fade   minimize: after the frame is taken, the window takes the tag "nagi-minimizing"
//          (a window rule in the Hyprland config makes it opacity 0, animated by Hyprland's
//          `fade` leaf), focus is handed off at once, and motion.minimizeFade later a
//          Hyprland timer parks it and takes the tag off. Restore: Hyprland's own windowsIn /
//          fadeIn. Hyprland's animations off: the plain move, no wait.
//   none   no tag, no wait; restore with the window's no_anim set for motion.minimizeFade.
//   motion.enabled false (the shell's battery profile): as none.
// While a window fades out it isn't minimized yet: a second minimize of it is refused.
// Before the move, minimize asks components/thumbnails/Frames for the window's still frame
// (a parked window isn't drawn; the dock's tile and preview show the frame). It waits for
// it (or for the capturer's timeout, 400 ms) and then moves. Restore and close drop it.
// A minimized window with no frame (the shell restarted, it was parked another way, the
// capture before the move was refused) gets one from where it is: a window on
// special:minimized still exports its last buffer. Same gate; tried again every 30 s
// while it has none.
//   activate(address)         the window picked in alt-tab / the overview / `nagi window
//                             focus`: restored when minimized (as the dock does), else focused
//   move(address, workspace)  to a workspace (S.parseTarget), silently: the view stays. A
//                             minimized one is unparked there
// Each returns "" on success, else an error.
// Recency (windows/js/mru.js): `mru` is every window, most recently focused first, from the
// focus changes seen, seeded once at start with Hyprland's focusHistoryID. Nagi's own
// layers are no toplevels: they are never listed and never change the order.
// Origins (address → { workspace, at }) are kept in $NAGI_STATE_DIR/minimized.json (default
// ${XDG_STATE_HOME:-~/.local/state}/nagi), so a shell restart still restores to the right
// place; a window's origin goes when it closes, and on start the ones of windows that no
// longer exist. A minimized window with no origin restores to the current workspace.
// An app's own minimize request reaches Hyprland's event socket as `minimized>>ADDR,1`
// (0.56.2 sends it for foreign-toplevel requests, not for an xdg-shell app's "_" button): 1 minimizes, 0 restores.
// Log lines start with "windows:".
Singleton {
  id: root

  readonly property bool ready: _loaded
  // dock.json `restoreTo` (DockState keeps it in step): origin | current
  property string restoreTo: "origin"
  // dock.json `minimizeAnimation` (DockState keeps it in step): fade | none
  property string minimizeAnimation: "fade"
  readonly property var effect: W.effect(root.minimizeAnimation, Theme.motion.enabled ? Theme.motion.minimizeFade : 0)
  // address → ms when its fade started (a minimize under way)
  property var _fading: ({})

  readonly property string stateDir: {
    const own = Quickshell.env("NAGI_STATE_DIR")
    if (own) return own
    const xdg = Quickshell.env("XDG_STATE_HOME")
    return (xdg ? xdg : Quickshell.env("HOME") + "/.local/state") + "/nagi"
  }
  readonly property string statePath: stateDir + "/minimized.json"

  // address → { workspace (a W.workspaceTarget), at (ms) }
  property var origins: ({})
  property bool _loaded: false

  // focus order: address → counter, bumped when a window takes focus (the dock reads it too)
  property var focusedAt: ({})
  property int _focusTick: M.SEED_BASE

  // Quickshell has no active window until the first focus change after the shell starts:
  // until then, the one `hyprctl activewindow` named at start
  property string _startActive: ""
  // Set by handlers, not a binding: during a live reload the old generation's context is
  // invalid but Hyprland's signals still reach it, and a typed binding re-run there gives
  // undefined ("Unable to assign [undefined]"); a handler in that context doesn't run.
  property string activeAddress: ""
  function _updateActive() {
    root.activeAddress = Hyprland.activeToplevel ? W.normalizeAddress(Hyprland.activeToplevel.address) : root._startActive
  }
  on_StartActiveChanged: root._updateActive()
  Connections {
    target: Hyprland
    function onActiveToplevelChanged() { root._updateActive() }
  }

  onActiveAddressChanged: {
    root._pending = null
    if (!activeAddress) return
    const m = Object.assign({}, root.focusedAt)
    m[activeAddress] = ++root._focusTick
    root.focusedAt = m
  }

  // plain windows: { address, appId, title, workspace (name), workspaceId, focusedAt, minimized,
  // width, height, x, y (Hyprland's last report: refresh() for current ones) }
  readonly property var windows: {
    const out = []
    for (const t of HyprlandState.toplevels) {
      const address = W.normalizeAddress(t.address)
      // the recording's camera window (38c) is not a window to switch to, show or pin in the dock
      if (W.isAuxiliary(t.appId)) continue
      const ipc = t.ipc
      const w = {
        address: address,
        appId: t.appId,
        title: t.title,
        workspace: t.workspace,
        workspaceId: t.workspaceId,
        focusedAt: root.focusedAt[address] || 0,
        width: ipc.size ? ipc.size[0] : 0,
        height: ipc.size ? ipc.size[1] : 0,
        x: ipc.at ? ipc.at[0] : 0,
        y: ipc.at ? ipc.at[1] : 0
      }
      w.minimized = W.isMinimized(w)
      out.push(w)
    }
    return out
  }

  // the minimized windows, oldest first: { address, appId, title, origin, at }
  readonly property var minimized: W.minimizedList(root.windows, root.origins).map(w => ({
    address: w.address,
    appId: w.appId,
    title: w.title,
    origin: root.origins[w.address] ? root.origins[w.address].workspace : "",
    at: root.origins[w.address] ? root.origins[w.address].at : 0
  }))

  // ------------------------------------------------------------ lists

  // every window, most recently focused first (minimized ones marked)
  readonly property var mru: M.sortMru(root.windows)
  // [{ workspace: target, windows: [addresses, MRU] }]; minimized ones under their origin
  readonly property var byWorkspace: M.byWorkspace(root.windows, root.origins)
  readonly property string currentTarget: {
    const w = HyprlandState.focused
    return w ? W.workspaceTarget(w.name, w.id) : ""
  }
  readonly property int currentId: HyprlandState.focused ? HyprlandState.focused.id : 0

  // the workspace a window belongs to (minimized: the one it came from)
  function homeOf(w) {
    return M.homeOf(w, root.origins)
  }

  // the windows of a workspace target, most recently focused first
  function onWorkspace(target) {
    return M.onWorkspace(root.mru, target, root.origins)
  }

  // the overview's workspace strip (windows/js/workspaces.js)
  readonly property var strip: S.strip(HyprlandState.workspaces, root.mru, root.currentId, Settings.workspaces.labelOptions)

  function _target(arg) {
    return S.parseTarget(arg, root.currentTarget, root.strip[root.strip.length - 1].id)
  }

  // JSON for `nagi window list`: { windows } or { error }. workspace: "" = all
  function listJson(mru, workspace) {
    let target = ""
    if (workspace !== "") {
      const t = root._target(workspace)
      if (t.error) return JSON.stringify({ error: t.error })
      target = t.target
    }
    return JSON.stringify({ windows: M.listRows(root.windows, root.origins, { mru: mru, workspace: target, active: root.activeAddress }) })
  }

  // what a capture of the window needs: { wayland (its Wayland toplevel), monitor (name) }, or null
  function toplevel(address) {
    const a = W.normalizeAddress(address)
    return HyprlandState.toplevels.find(t => W.normalizeAddress(t.address) === a) || null
  }

  // ask Hyprland again for sizes and the rest of lastIpcObject (the answer comes later)
  function refresh() {
    Hyprland.refreshToplevels()
    Hyprland.refreshWorkspaces()
  }

  // an address as `windows` has it (Hyprland's events say it without the 0x)
  function addressOf(text) {
    return W.normalizeAddress(text)
  }

  function isMinimized(address) {
    const a = W.normalizeAddress(address)
    return root.minimized.some(m => m.address === a)
  }

  function minimize(address) {
    const a = W.normalizeAddress(address) || root.activeAddress
    if (!a) return "no active window"
    const w = root.windows.find(x => x.address === a)
    if (!w) return "no window " + a
    if (w.minimized) return "window " + a + " is already minimized"
    if (root._isFading(a)) return "window " + a + " is already being minimized"
    const origin = W.workspaceTarget(w.workspace, w.workspaceId)
    const handoff = a === root.activeAddress ? W.handoffTarget(root.windows, a, w.workspace) : ""
    const o = Object.assign({}, root.origins)
    o[a] = { workspace: origin, at: Date.now() }
    root.origins = o
    root._save()
    console.info("windows: minimize " + a + " (" + (w.appId || "?") + ") from " + (origin || "?")
                 + (handoff ? ", focus to " + handoff : a === root.activeAddress ? ", no window left to focus" : ""))
    const t = root.toplevel(a)
    const fx = root.effect
    const f = Object.assign({}, root._fading)
    f[a] = Date.now() + 400 + fx.ms
    root._fading = f
    // the frame first (a faded window would capture faded), then the effect and the move
    Frames.capture(a, t ? t.wayland : null, t ? t.monitor : "", () => {
      if (fx.kind === "fade") console.info("windows: fade " + a + " out over " + fx.ms + " ms, then park")
      root._eval(W.minimizeLua(a, handoff, fx.ms))
    })
    return ""
  }

  // `address` to the workspace in view, focused there (a minimized one is restored there):
  // the view doesn't go to the window, the window comes
  function bring(address) {
    const a = W.normalizeAddress(address)
    if (root._isFading(a)) return "window " + a + " is being minimized"
    if (root.isMinimized(a)) return root.restore(a, "current")
    const current = root.currentTarget
    if (!current) return "no workspace in view"
    root._eval(W.restoreLua(a, current, 0))
    return ""
  }

  // a floating window to `r` ({ x, y, width, height }): the settings window after its monitor
  // changed. Focus and pointer stay
  function place(address, r) {
    root._eval(W.placeLua(W.normalizeAddress(address), r))
  }

  function restore(address, where, pointer) {
    const a = W.normalizeAddress(address)
    if (!a) return "no window given"
    const w = root.windows.find(x => x.address === a)
    if (!w) return "no window " + a
    if (!w.minimized) return "window " + a + " is not minimized"
    const current = root.currentTarget
    const target = W.restoreTarget(root.origins[a], current, root.restoreTo, where || "")
    if (!target) return "nowhere to restore " + a + " to"
    root._dropOrigin(a)
    Frames.drop(a)
    delete root._backfillAt[a]
    const fx = root.effect
    console.info("windows: restore " + a + " (" + (w.appId || "?") + ") to " + target + (fx.kind === "fade" ? "" : ", no animation"))
    root._eval(W.restoreLua(a, target, fx.kind === "fade" ? 0 : Theme.motion.minimizeFade, pointer === true))
    return ""
  }

  // a minimize of `a` is under way (the frame, the fade); the window shows up on
  // special:minimized at its end
  function _isFading(a) {
    const until = root._fading[a]
    if (!until) return false
    if (Date.now() < until && !root.isMinimized(a)) return true
    const f = Object.assign({}, root._fading)
    delete f[a]
    root._fading = f
    return false
  }

  function restoreLast() {
    const w = W.lastMinimized(root.windows, root.origins)
    if (!w) return "no minimized window"
    return root.restore(w.address, "")
  }

  // address → true: told to close just now, so its live picture asks for no more frames. One that
  // is still there a while later (it asked something first) goes on.
  property var closing: ({})
  Timer {
    id: stillThere
    interval: 1500
    onTriggered: root.closing = {}
  }

  function close(address) {
    const a = W.normalizeAddress(address)
    if (!root.windows.some(x => x.address === a)) return "no window " + address
    console.info("windows: close " + a)
    root.closing = Object.assign({ [a]: true }, root.closing)
    stillThere.restart()
    Hyprland.dispatch('hl.dsp.window.close({ window = "address:' + W.luaString(a) + '" })')
    return ""
  }

  function focus(address, pointer) {
    const a = W.normalizeAddress(address)
    if (!root.windows.some(x => x.address === a)) return "no window " + address
    root._eval(W.focusLua(a, pointer === true))
    return ""
  }

  // pointer: true also takes the pointer to the window when it is on another monitor (a click on a
  // notification; W.followLua)
  function activate(address, pointer) {
    const a = W.normalizeAddress(address)
    if (root._isFading(a)) return "window " + a + " is being minimized"
    if (root.isMinimized(a)) return root.restore(a, "", pointer)
    return root.focus(a, pointer)
  }

  // activate() once the layer `namespace` (alt-tab, the overview: exclusive keyboard focus)
  // has closed: an exclusive layer that goes away gives the focus back to the window it took
  // it from, over a focus asked while it was there. Waits for Hyprland's closelayer, at most
  // motion.layerCloseWait; a layer Hyprland never showed (a quick tap) isn't waited for, but
  // if it shows up late and closes, it is done again. "" or an error (checked now)
  property var _afterLayer: null
  // namespace → how many of its layers Hyprland has open (its openlayer / closelayer events)
  property var _layers: ({})
  // the window about to take the focus this way (Hyprland hasn't said so yet), or "": the next
  // alt-tab starts from it
  property var _pending: null
  function pendingFocus() {
    const p = root._pending
    return p && p.address !== root.activeAddress && Date.now() - p.at < 1000 ? p.address : ""
  }
  function activateAfterLayer(namespace, address, pointer) {
    const a = W.normalizeAddress(address)
    if (!root.windows.some(x => x.address === a)) return "no window " + address
    if (root._isFading(a)) return "window " + a + " is being minimized"
    root._pending = { address: a, at: Date.now() }
    root._runLater(namespace, a, () => root.activate(a, pointer))
    return ""
  }

  // a workspace instead of a window, the same way
  function goToAfterLayer(namespace, workspace) {
    const t = root._target(workspace)
    if (t.error) return t.error
    root._runLater(namespace, "workspace " + t.target, () => root.goTo(t.target))
    return ""
  }

  function _runLater(namespace, what, run) {
    root._afterLayer = { namespace: namespace, what: what, run: run, done: false }
    afterLayerWait.restart()
    if (!root._layers[namespace]) root._runAfterLayer("never shown")
  }

  function _runAfterLayer(why) {
    const p = root._afterLayer
    if (!p) return
    if (why === "timeout" && !p.done) console.info("windows: " + p.namespace + " didn't report closing; " + p.what + " anyway")
    if (why !== "timeout" || !p.done) {
      const e = p.run()
      if (e) console.info("windows: " + e)
    }
    p.done = true
    if (why !== "never shown") {
      root._afterLayer = null
      afterLayerWait.stop()
    }
  }
  function _layerEvent(name, opened) {
    if (!name.startsWith("nagi-")) return
    root._layers[name] = Math.max(0, (root._layers[name] || 0) + (opened ? 1 : -1))
    if (!opened && root._afterLayer && root._afterLayer.namespace === name && root._layers[name] === 0) root._runAfterLayer("closelayer")
  }
  Timer {
    id: afterLayerWait
    interval: Theme.motion.layerCloseWait
    onTriggered: root._runAfterLayer("timeout")
  }

  function move(address, workspace) {
    const a = W.normalizeAddress(address)
    const w = root.windows.find(x => x.address === a)
    if (!w) return "no window " + address
    if (root._isFading(a)) return "window " + a + " is being minimized"
    const t = root._target(workspace)
    if (t.error) return t.error
    if (w.minimized) {
      root._dropOrigin(a)
      Frames.drop(a)
      delete root._backfillAt[a]
    }
    console.info("windows: move " + a + " (" + (w.appId || "?") + ") to " + t.target + (w.minimized ? ", unminimized" : ""))
    root._eval(W.moveLua(a, t.target))
    return ""
  }

  // focus a workspace (the overview's strip): an id, name:, current or new. "" or an error
  function goTo(workspace) {
    const t = root._target(workspace)
    if (t.error) return t.error
    if (t.target.indexOf("special:") === 0) return "can't go to " + t.target
    console.info("windows: go to workspace " + t.target)
    Hyprland.dispatch('hl.dsp.focus({ workspace = "' + W.luaString(t.target) + '" })')
    return ""
  }

  // ------------------------------------------------------------ frames of parked windows

  // address → ms of the last try
  property var _backfillAt: ({})
  readonly property var _needFrames: root.minimized.filter(m => !(m.address in Frames.frames)).map(m => m.address)

  on_NeedFramesChanged: {
    if (_needFrames.length > 0) backfillSoon.restart()
    root._updateBackfillTimer()
  }

  Connections {
    target: Frames
    function onCapturerChanged() {
      if (Frames.capturer) backfillSoon.restart()
      root._updateBackfillTimer()
    }
  }

  // after a minimize, its own capture runs first; after a start, the list settles
  Timer {
    id: backfillSoon
    interval: 1000
    onTriggered: root._backfill()
  }

  // running set by handlers, not a binding (live reload, see activeAddress)
  function _updateBackfillTimer() {
    backfillEvery.running = root._needFrames.length > 0 && Frames.capturer !== null
  }
  Timer {
    id: backfillEvery
    repeat: true
    interval: 30000
    onTriggered: root._backfill()
  }

  function _backfill() {
    if (!Frames.capturer) return
    const now = Date.now()
    for (const a of root._needFrames) {
      if (root._backfillAt[a] && now - root._backfillAt[a] < 29000) continue
      root._backfillAt[a] = now
      const t = root.toplevel(a)
      if (!t || !t.wayland) continue
      Frames.capture(a, t.wayland, t.monitor, () => {
        if (a in Frames.frames) console.info("windows: frame for " + a + " taken from " + W.MINIMIZED)
      })
    }
  }

  // JSON for `nagi window minimized --json`
  function json() {
    return JSON.stringify(root.minimized)
  }

  // ------------------------------------------------------------ Hyprland

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name === "activewindowv2") {
        root._heardFocus = true
        root._startActive = ""
      }
      if (event.name === "openlayer" || event.name === "closelayer") {
        root._layerEvent(event.data, event.name === "openlayer")
      } else if (event.name === "openwindow" || event.name === "movewindow") {
        // sizes for the overview, which reads lastIpcObject
        Qt.callLater(Hyprland.refreshToplevels)
      } else if (event.name === "closewindow") {
        root._dropOrigin(W.normalizeAddress(event.data))
        Frames.drop(W.normalizeAddress(event.data))
      } else if (event.name === "minimized") {
        const e = W.parseMinimizedEvent(event.data)
        if (!e) return
        // the event may come before Quickshell's list has the window's workspace
        Qt.callLater(() => {
          HyprlandState.sync()
          const w = root.windows.find(x => x.address === e.address)
          if (!w || w.minimized === e.minimize) return
          console.info("windows: the app asks to " + (e.minimize ? "minimize " : "restore ") + e.address)
          const err = e.minimize ? root.minimize(e.address) : root.restore(e.address, "")
          if (err) console.warn("windows: " + err)
        })
      }
    }
  }

  // a Lua chunk on Hyprland's dispatch socket, no process (each minimize / restore is one
  // chunk: the move and the focus land in the same compositor frame). Quickshell logs an error
  function _eval(lua) {
    Hyprland.dispatch("function()\n" + lua + "end")
  }

  // ------------------------------------------------------------ focus history at start

  property bool _heardFocus: false

  Process {
    id: seedProc
    command: ["hyprctl", "-j", "clients"]
    stdout: StdioCollector {
      onStreamFinished: root.focusedAt = M.withSeed(root.focusedAt, M.seedFromClients(text))
    }
  }

  Process {
    id: activeProc
    command: ["hyprctl", "-j", "activewindow"]
    stdout: StdioCollector {
      onStreamFinished: if (!root._heardFocus) root._startActive = M.activeFrom(text)
    }
  }

  // ------------------------------------------------------------ state file

  function _dropOrigin(a) {
    if (!a || !(a in root.origins)) return
    const o = Object.assign({}, root.origins)
    delete o[a]
    root.origins = o
    root._save()
  }

  function _save() {
    if (!root._loaded) return
    stateFile.setText(W.stateText(root.origins))
  }

  // blockWrites: done before setText returns; atomicWrites: a temp file renamed over it
  FileView {
    id: stateFile
    path: root.statePath
    blockLoading: true
    blockWrites: true
    atomicWrites: true
    printErrors: false
    onSaveFailed: error => console.warn("windows: could not write " + root.statePath + " (" + FileViewError.toString(error) + ")")
  }

  Process {
    id: makeDir
    command: ["mkdir", "-p", root.stateDir]
  }

  Component.onCompleted: {
    root._updateActive()
    root._updateBackfillTimer()
    seedProc.running = true
    activeProc.running = true
    root.refresh()
    makeDir.running = true
    const r = W.parseState(stateFile.text())
    if (r.error) console.warn("windows: " + root.statePath + " is not valid (" + r.error + "); no origins")
    root.origins = r.origins
    root._loaded = true
    pruneTimer.start()
  }

  // the windows of the last session that are gone (Hyprland restarted, closed while no
  // shell ran): once the toplevel list has come in
  Timer {
    id: pruneTimer
    interval: 2000
    onTriggered: {
      const r = W.prune(root.origins, root.windows.map(w => w.address))
      if (!r.changed) return
      console.info("windows: dropped " + (Object.keys(root.origins).length - Object.keys(r.origins).length) + " origins of windows that are gone")
      root.origins = r.origins
      root._save()
    }
  }
}
