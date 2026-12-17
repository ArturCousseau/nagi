import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.components
import qs.dialogs
import "js/lists.js" as Lists

// The Bluetooth page's devices (`view: "bluetooth"`), drawn after its first section (the
// Bluetooth and Discoverable toggles the page's JSON keeps). `nagi bluetooth devices --json`
// when it opens and every `refresh` seconds of the page. "My devices" (paired): Connect /
// Disconnect, × on hover = Forget after the dialog. "Other devices": Pair; while pairing the
// detail shows the code to confirm on the device and the button is Cancel (it stops the
// `nagi bluetooth pair` process: SIGTERM, which cancels the pairing). Paired ("nagi: paired"),
// it moves up to My devices as "Connecting…", then "Connected". A failure shows its reason
// as the detail for settings.noticeHold ms (a device that paired but didn't connect: "Not
// connected" after it). While the page is shown
// and Bluetooth is on, `nagi bluetooth scan` runs ("↻ scanning…" by "Other devices"); it is
// stopped (SIGTERM) when the page goes, the window closes or Bluetooth goes off.
// Bluetooth off: "Bluetooth is off". A missing bluetoothctl: nothing (the toggle says
// "Needs bluetoothctl").
Column {
  id: root

  // seconds of one `nagi bluetooth scan`; another follows while the page is shown
  readonly property int scanSeconds: 20

  property var devices: []
  property var ui: ({})            // address → { busy: "connect" | "disconnect" | "pair" | "forget", error, code }
  property bool alive: true        // false once the view is going: no scan starts again

  readonly property var entry: SettingsState.values["power"]
  readonly property bool usable: !(entry && entry.unavailable)
  readonly property bool powered: !!entry && entry.value === "on"
  readonly property bool poweredOff: !!entry && entry.value === "off"
  readonly property var sections: Lists.btSections(root.devices)
  readonly property bool scanning: scanProc.running

  function load() {
    if (!root.usable || !root.powered) return
    if (listProc.running) root._loadAgain = true
    else listProc.running = true
  }
  property bool _loadAgain: false

  function setUi(address, v) {
    const u = Object.assign({}, root.ui)
    if (v) u[address] = v
    else delete u[address]
    root.ui = u
  }

  // a failure: its reason for a while, then the line's own state
  function fail(address, why) {
    root.setUi(address, { error: why })
    errorHold.restart()
  }
  Timer {
    id: errorHold
    interval: Theme.settings.noticeHold
    onTriggered: {
      const u = {}
      for (const a in root.ui) if (root.ui[a].busy) u[a] = root.ui[a]
      root.ui = u
    }
  }

  function press(d) {
    const s = Lists.btRow(d, root.ui[d.address])
    if (!s.buttonEnabled) return
    if (s.action === "cancel") {
      pairProc.cancelled = true
      pairProc.signal(15)
    } else if (s.action === "pair") root.pair(d)
    else {
      root.setUi(d.address, { busy: s.action })
      SettingsState.hint = Lists.line(Lists.btArgs(d, s.action))
      SettingsState.run(Lists.btArgs(d, s.action), (code, out) => {
        if (code === 0) root.setUi(d.address, null)
        else root.fail(d.address, root.reason(out))
        root.load()
      })
    }
  }

  function pair(d) {
    if (pairProc.running) return
    root.setUi(d.address, { busy: "pair", code: "" })
    pairProc.address = d.address
    pairProc.cancelled = false
    pairProc.command = [SettingsState.nagi].concat(Lists.btArgs(d, "pair"))
    pairProc.running = true
  }

  function forget(d) {
    const err = Dialogs.ask({
      title: "Forget “" + Lists.btRow(d, null).label + "”?",
      button: "Forget",
      detail: "It has to be paired again to connect."
    }, () => {
      root.setUi(d.address, { busy: "forget" })
      SettingsState.run(Lists.btArgs(d, "forget"), (code, out) => {
        if (code === 0) root.setUi(d.address, null)
        else root.fail(d.address, root.reason(out))
        root.load()
      })
    })
    if (err) console.warn("settings: " + err)
  }

  // "nagi: connect AA:…: Failed to connect: org.bluez.Error.X" → "Failed to connect: org.bluez.Error.X"
  function reason(out) {
    return String(out || "").split("\n")[0].replace(/^nagi: /, "").replace(/^\w+ [0-9A-Fa-f:]{17}: /, "") || "Failed"
  }

  // not while a change is being written: Bluetooth shown on may not be on yet
  function scan() {
    if (root.alive && root.powered && root.usable && SettingsState.open && !SettingsState.busy && !scanProc.running)
      scanProc.running = true
  }

  function stopScan() {
    if (scanProc.running) scanProc.signal(15)
  }

  Component.onCompleted: {
    root.load()
    root.scan()
  }
  Component.onDestruction: {
    root.alive = false
    root.stopScan()
    if (pairProc.running) {
      pairProc.cancelled = true
      pairProc.signal(15)
    }
  }
  onPoweredChanged: {
    if (root.powered) {
      root.load()
      // after SettingsState.set has queued the command that turns it on
      Qt.callLater(root.scan)
    } else {
      root.stopScan()
      root.devices = []
    }
  }

  Connections {
    target: SettingsState
    function onBusyChanged() { if (!SettingsState.busy) root.scan() }
  }

  Timer {
    interval: SettingsState.current && SettingsState.current.refresh ? SettingsState.current.refresh * 1000 : 1000
    running: root.powered && root.usable && SettingsState.open && !!SettingsState.current && !!SettingsState.current.refresh
    repeat: true
    onTriggered: root.load()
  }

  Process {
    id: listProc
    command: [SettingsState.nagi, "bluetooth", "devices", "--json"]
    stdout: StdioCollector { id: listOut }
    stderr: StdioCollector { id: listErr }
    onExited: code => {
      let list = null
      try { list = JSON.parse(listOut.text) } catch (e) {}
      if (code === 0 && Array.isArray(list)) root.devices = list
      else if (root.powered) console.warn("settings: `nagi bluetooth devices` failed (" + code + "): " + listErr.text.trim())
      if (root._loadAgain) {
        root._loadAgain = false
        root.load()
      }
    }
  }

  // one scan after another while the page is shown; the list is read after each, and a
  // failing one waits a refresh before the next
  Process {
    id: scanProc
    command: [SettingsState.nagi, "bluetooth", "scan", String(root.scanSeconds)]
    stdout: StdioCollector {}
    stderr: StdioCollector { id: scanErr }
    onExited: code => {
      if (code !== 0 && scanErr.text.trim() !== "") console.warn("settings: `nagi bluetooth scan`: " + scanErr.text.trim())
      root.load()
      if (code === 0) Qt.callLater(root.scan)
      else scanAgain.restart()
    }
  }
  Timer {
    id: scanAgain
    interval: SettingsState.current && SettingsState.current.refresh ? SettingsState.current.refresh * 1000 : 1000
    onTriggered: root.scan()
  }

  Process {
    id: pairProc
    property string address: ""
    property bool cancelled: false
    stdout: SplitParser {
      onRead: data => {
        const m = /^nagi: code (\d+)/.exec(data)
        if (m) root.setUi(pairProc.address, { busy: "pair", code: m[1] })
        // paired: up to My devices, connecting
        else if (/^nagi: paired /.test(data)) {
          root.setUi(pairProc.address, { busy: "connect" })
          root.load()
        }
      }
    }
    stderr: StdioCollector { id: pairErr }
    onExited: code => {
      console.info("settings: nagi bluetooth pair " + pairProc.address + " → " + code + (pairProc.cancelled ? " (cancelled)" : ""))
      if (code === 0 || pairProc.cancelled) root.setUi(pairProc.address, null)
      else root.fail(pairProc.address, root.reason(pairErr.text))
      root.load()
    }
  }

  // ---------------------------------------------------------- Bluetooth off
  Label {
    visible: root.usable && root.poweredOff
    height: visible ? Theme.settings.listRowHeight : 0
    verticalAlignment: Text.AlignVCenter
    text: "Bluetooth is off"
    color: Theme.color.off
  }

  // ---------------------------------------------------------- my devices
  Title {
    visible: root.powered && root.sections.mine.length > 0
    text: "My devices"
  }
  Repeater {
    model: ScriptModel { values: root.powered ? root.sections.mine : []; objectProp: "address" }
    delegate: deviceDelegate
  }

  // ---------------------------------------------------------- other devices
  Title {
    visible: root.powered
    text: "Other devices"
    busy: root.scanning
  }
  Repeater {
    model: ScriptModel { values: root.powered ? root.sections.other : []; objectProp: "address" }
    delegate: deviceDelegate
  }

  Component {
    id: deviceDelegate
    DeviceLine {
      required property var modelData
      width: root.width
      lineState: Lists.btRow(modelData, root.ui[modelData.address])
      line: Lists.line(Lists.btArgs(modelData, lineState.action === "cancel" ? "pair" : lineState.action))
      forgetLine: Lists.line(Lists.btArgs(modelData, "forget"))
      onPressed: root.press(modelData)
      onForget: root.forget(modelData)
    }
  }

  // a section of its own: the divider above, the title (as SettingsSection's), "↻ scanning…"
  // at its right while busy
  component Title: Column {
    id: title
    property string text: ""
    property bool busy: false
    width: root.width

    Item {
      width: parent.width
      height: Theme.settings.sectionGap
      Divider {
        horizontal: true
        width: parent.width
        anchors.verticalCenter: parent.verticalCenter
      }
    }

    Item {
      width: parent.width
      height: titleLabel.implicitHeight
      Label {
        id: titleLabel
        text: title.text
        font.weight: Theme.font.textMediumWeight
        color: Theme.color.fg
        bottomPadding: Theme.settings.sectionTitleGap
      }
      Spinner {
        anchors.right: parent.right
        anchors.top: parent.top
        visible: title.busy
        text: "scanning…"
      }
    }
  }
}
