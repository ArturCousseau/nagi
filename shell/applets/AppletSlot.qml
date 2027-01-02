import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.UPower
import qs

// Hosts one applet, isolated: manifest, requires check, backend, and its Widget.qml in
// a Loader. If anything fails, only this slot disappears (WARN in the log).
//
// The widget gets exactly these properties (see applets/README.md):
//   backendData, settings, theme, screen, panelOpen
// With a Panel.qml, a click on the applet toggles its panel (PanelHost, one open at a
// time, see Panels); while open, the applet sits on a surfaceAlt chip. A click on an
// applet without a panel closes whatever panel is open.
Item {
  id: slot

  required property string appletId
  required property string section
  property var barSettings: ({})
  property var screen: null
  property int generation: 0

  // unique per slot instance, so a slot only clears its own status entry
  readonly property string owner: appletId + ":" + Date.now() + ":" + Math.random()
  property string dir: ""
  property var manifest: null
  property string status: "loading"
  property var backendData: null
  readonly property var settings: Object.assign({}, manifest && manifest.settings ? manifest.settings : {}, barSettings)
  readonly property bool collapsible: typeof barSettings.collapsible === "boolean"
                                      ? barSettings.collapsible
                                      : manifest !== null && manifest.collapsible === true
  readonly property bool shown: status === "loaded" && loader.status === Loader.Ready
                                && loader.item !== null && loader.item.hidden !== true
  property bool hasPanel: false
  readonly property string screenName: screen ? screen.name : ""
  readonly property bool panelOpen: hasPanel && shown && Panels.isOpen(appletId, screenName)

  visible: shown
  implicitWidth: shown ? loader.item.implicitWidth : 0
  implicitHeight: shown ? loader.item.implicitHeight : 0
  width: implicitWidth
  height: implicitHeight

  function log(msg) { return "applet " + appletId + ": " + msg }

  function setStatus(status, detail) {
    slot.status = status
    AppletStatus.set(appletId, section, status, detail, dir, owner)
  }

  // ------------------------------------------------------------ manifest

  function readManifest(view, dir) {
    const text = view.text()
    if (!text) return false
    try {
      slot.manifest = JSON.parse(text)
    } catch (e) {
      console.warn(log("invalid manifest.json in " + dir + ": " + e.message))
      slot.dir = dir
      setStatus("error", "invalid manifest.json")
      return true
    }
    slot.dir = dir
    return true
  }

  Component.onCompleted: {
    // local applets (~/.config/nagi/applets) win over the repo's
    if (!readManifest(localManifest, BarConfig.userAppletsDir + "/" + appletId)
        && !readManifest(repoManifest, BarConfig.repoAppletsDir + "/" + appletId)) {
      console.warn(log("not found (no manifest.json in " + BarConfig.userAppletsDir + " or " + BarConfig.repoAppletsDir + ")"))
      setStatus("missing", "no manifest.json")
      return
    }
    if (status === "error") return
    const requires = Array.isArray(manifest.requires) ? manifest.requires : []
    if (requires.length > 0) {
      // ~/.local/bin too: user-installed tools (claude) aren't in the unit's PATH
      requiresCheck.command = ["sh", "-c", 'PATH="$PATH:$HOME/.local/bin"; for c; do command -v "$c" >/dev/null 2>&1 || { echo "$c"; exit 1; }; done', "sh"].concat(requires)
      requiresCheck.running = true
    } else {
      start()
    }
  }

  FileView {
    id: localManifest
    path: BarConfig.userAppletsDir + "/" + slot.appletId + "/manifest.json"
    blockLoading: true
    printErrors: false
  }
  FileView {
    id: repoManifest
    path: BarConfig.repoAppletsDir + "/" + slot.appletId + "/manifest.json"
    blockLoading: true
    printErrors: false
  }

  // Edits to this applet's files reload the bar (folder watches aren't recursive).
  FileView {
    path: slot.dir !== "" ? slot.dir + "/Widget.qml" : ""
    watchChanges: true
    printErrors: false
    onFileChanged: {
      console.info(slot.log("Widget.qml changed, reloading"))
      BarConfig.reload()
    }
  }
  FileView {
    id: panelFile
    path: slot.dir !== "" ? slot.dir + "/Panel.qml" : ""
    watchChanges: true
    printErrors: false
    onFileChanged: {
      console.info(slot.log("Panel.qml changed, reloading"))
      BarConfig.reload()
    }
  }
  FileView {
    path: slot.dir !== "" ? slot.dir + "/manifest.json" : ""
    watchChanges: true
    printErrors: false
    onFileChanged: {
      console.info(slot.log("manifest.json changed, reloading"))
      BarConfig.reload()
    }
  }
  // the reload makes a new slot: this one's `stream` process ends with it (Component.onDestruction)
  FileView {
    path: slot.dir !== "" ? slot.dir + "/backend.sh" : ""
    watchChanges: true
    printErrors: false
    onFileChanged: {
      console.info(slot.log("backend.sh changed, reloading"))
      BarConfig.reload()
    }
  }

  Process {
    id: requiresCheck
    stdout: StdioCollector { id: missingOut }
    onExited: code => {
      if (code === 0) {
        slot.start()
      } else {
        console.info(slot.log("not loaded, missing command: " + missingOut.text.trim()))
        slot.setStatus("requires", "missing: " + missingOut.text.trim())
      }
    }
  }

  // ------------------------------------------------------------ widget

  function start() {
    // the generation in the query makes the engine read the file again on reload
    loader.setSource("file://" + dir + "/Widget.qml?g=" + generation, {
      backendData: slot.backendData,
      settings: slot.settings,
      theme: Theme,
      screen: slot.screen,
      panelOpen: false
    })
    panelProbe.path = dir + "/Panel.qml"
    slot.hasPanel = panelProbe.text() !== ""
    const mode = manifest.mode || "none"
    if (mode === "poll") pollTimer.start()
    else if (mode === "stream") streamProc.running = true
    else if (mode !== "none") console.warn(log("unknown mode \"" + mode + "\""))
  }

  // the open chip, behind the widget (space.sm wider on each side, size.chip high)
  Rectangle {
    visible: slot.panelOpen
    x: -Theme.space.sm
    width: slot.width + 2 * Theme.space.sm
    height: Theme.size.chip
    anchors.verticalCenter: parent.verticalCenter
    radius: Theme.radius.chip
    color: Theme.color.surfaceAlt
  }

  // under the widget: the widget's own MouseAreas (workspace squares…) win
  MouseArea {
    anchors.fill: parent
    anchors.margins: -Theme.space.sm
    acceptedButtons: Qt.LeftButton
    enabled: slot.shown
    cursorShape: slot.hasPanel ? Qt.PointingHandCursor : Qt.ArrowCursor
    onClicked: {
      if (slot.hasPanel) Panels.toggle(slot.appletId, slot.screenName)
      else Panels.close("", "click on " + slot.appletId)
    }
  }

  FileView {
    id: panelProbe
    blockLoading: true
    printErrors: false
  }

  onHasPanelChanged: Panels.register(appletId, owner, screenName, hasPanel)
  onShownChanged: if (!shown && panelOpen) Panels.close(appletId, "applet hidden")

  PanelHost {
    slot: slot
    appletId: slot.appletId
    source: slot.hasPanel ? "file://" + slot.dir + "/Panel.qml?g=" + slot.generation : ""
    open: slot.panelOpen
    backendData: slot.backendData
    settings: slot.settings
    shellScreen: slot.screen
    chipX: -Theme.space.sm
    centered: slot.section === "center"
  }

  Loader {
    id: loader
    asynchronous: false
    onStatusChanged: {
      if (status === Loader.Ready) {
        if (slot.status !== "backend-dead") slot.setStatus("loaded", "")
      } else if (status === Loader.Error) {
        console.warn(slot.log("Widget.qml failed to load; hidden (see the QML error above)"))
        slot.setStatus("error", "Widget.qml failed to load")
      }
    }
  }

  // the contract: these five, nothing else
  Binding { target: loader.item; property: "backendData"; value: slot.backendData; when: loader.status === Loader.Ready }
  Binding { target: loader.item; property: "settings"; value: slot.settings; when: loader.status === Loader.Ready }
  Binding { target: loader.item; property: "theme"; value: Theme; when: loader.status === Loader.Ready }
  Binding { target: loader.item; property: "screen"; value: slot.screen; when: loader.status === Loader.Ready }
  Binding { target: loader.item; property: "panelOpen"; value: slot.panelOpen; when: loader.status === Loader.Ready }

  // ------------------------------------------------------------ backend

  readonly property string backendPath: dir + "/backend.sh"
  // the merged settings, as JSON. A change in bar.json makes a new slot, so a new backend with them
  readonly property var backendEnv: ({ NAGI_APPLET_SETTINGS: JSON.stringify(slot.settings) })

  function accept(text) {
    const line = text.trim()
    if (line === "") return
    try {
      slot.backendData = JSON.parse(line)
      if (slot.status === "backend-dead") slot.setStatus("loaded", "")
    } catch (e) {
      console.warn(log("invalid JSON from backend, keeping the last value: " + line.slice(0, 120)))
    }
  }

  // poll: one JSON per run, every `interval` s
  property int pollFailures: 0
  Timer {
    id: pollTimer
    // on battery: settings.batteryFactor times as long between runs (36a: the network ones)
    interval: Math.max(1, slot.manifest && slot.manifest.interval ? slot.manifest.interval : 5) * 1000
              * (UPower.onBattery ? Math.max(1, Number(slot.settings.batteryFactor) || 1) : 1)
    repeat: true
    triggeredOnStart: true
    onTriggered: if (!pollProc.running) pollProc.running = true
  }
  // `nagi … ` changed something, or the panel opened: read now. A run already under way
  // is read again when it ends
  property bool pollAgain: false
  Connections {
    target: Panels
    function onRefreshAsked(id) {
      if (id !== slot.appletId || !pollTimer.running) return
      if (pollProc.running) slot.pollAgain = true
      else pollProc.running = true
    }
  }

  Process {
    id: pollProc
    command: ["bash", slot.backendPath]
    workingDirectory: slot.dir
    environment: slot.backendEnv
    stdout: StdioCollector { id: pollOut }
    onExited: code => {
      if (slot.pollAgain) {
        slot.pollAgain = false
        Qt.callLater(() => pollProc.running = true)
      }
      if (code === 0) {
        slot.pollFailures = 0
        slot.accept(pollOut.text)
        return
      }
      slot.pollFailures++
      console.warn(slot.log("backend exited with " + code + " (" + slot.pollFailures + " in a row)"))
      if (slot.pollFailures >= 3 && slot.status === "loaded") {
        console.warn(slot.log("backend dead after 3 failures; hidden until it answers again"))
        slot.setStatus("backend-dead", "poll backend failing")
      }
    }
  }

  // stream: long-running, one JSON per line; restarted with backoff, at most 3× a minute
  property var restarts: []
  Process {
    id: streamProc
    command: ["bash", slot.backendPath]
    workingDirectory: slot.dir
    environment: slot.backendEnv
    stdout: SplitParser { onRead: line => slot.accept(line) }
    onExited: code => {
      if (slot.status === "error" || slot.status === "missing") return
      const now = Date.now()
      const recent = slot.restarts.filter(t => now - t < 60000)
      if (recent.length >= 3) {
        const wait = 60000 - (now - recent[0])
        console.warn(slot.log("stream backend died (" + code + "), 3 restarts in the last minute; hidden, retrying in " + Math.ceil(wait / 1000) + " s"))
        slot.setStatus("backend-dead", "stream backend restarting too often")
        restartTimer.interval = wait
      } else {
        restartTimer.interval = 1000 * Math.pow(2, recent.length) // 1, 2, 4 s
        console.warn(slot.log("stream backend died (" + code + "), restart " + (recent.length + 1) + "/3 in " + restartTimer.interval / 1000 + " s"))
      }
      slot.restarts = recent
      restartTimer.restart()
    }
  }
  Timer {
    id: restartTimer
    onTriggered: {
      slot.restarts = slot.restarts.concat([Date.now()])
      streamProc.running = true
    }
  }

  Component.onDestruction: {
    AppletStatus.remove(appletId, owner)
    if (hasPanel) Panels.register(appletId, owner, screenName, false)
    pollTimer.stop()
    restartTimer.stop()
    if (pollProc.running) pollProc.signal(15)
    if (streamProc.running) streamProc.signal(15)
  }
}
