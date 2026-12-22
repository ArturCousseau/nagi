import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.components
import qs.dialogs
import "js/lists.js" as Lists
import "../js/bluetooth.js" as Bt

// The Bluetooth page's devices (`view: "bluetooth"`), drawn after its first section (the
// Bluetooth and Discoverable toggles the page's JSON keeps). `nagi bluetooth devices --json`
// when it opens and every `refresh` seconds of the page. Groups as the bar's panel
// (shell/js/bluetooth.js): "Connected", "Paired", "Available" (unpaired with a name). A click
// (or Enter) on a device connects, disconnects or pairs it; × (paired) forgets after the
// dialog; the link icon pairs. While pairing the description shows the code to confirm on the
// device and "Cancel" stops the `nagi bluetooth pair` process (SIGTERM, which cancels the
// pairing). Paired ("nagi: paired"), it moves up as "Connecting…". A failure shows its reason
// for settings.noticeHold ms. layout.connection headline (Akane): one connected device on top
// (the one playing audio, else the last that connected) with Disconnect and Forget, the
// others in "Also connected". While the page is shown and Bluetooth is on, `nagi bluetooth
// scan` runs ("↻ scanning…" by "Available"); stopped (SIGTERM) when the page goes, the window
// closes or Bluetooth goes off. Bluetooth off: "Bluetooth is off". A missing bluetoothctl:
// nothing (the toggle says "Needs bluetoothctl").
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
  readonly property var sections: Bt.sections(root.devices, root.powered, true)
  readonly property bool scanning: scanProc.running
  property real pageWidth: width
  readonly property bool headlined: Theme.layout.connection === "headline"
  property string playing: ""      // the connected device that is the audio output
  property var order: []           // addresses in the order they were seen connected
  readonly property var current: root.headlined ? Bt.pickHeadline(root.sections.connected, root.playing, root.order) : null
  readonly property var headState: Bt.headlineState(root.current, !!root.current && root.current.address === root.playing,
                                                    root.current ? root.ui[root.current.address] : null, root.powered)
  readonly property var connected: root.current ? root.sections.connected.filter(d => d.address !== root.current.address)
                                                : root.sections.connected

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

  function press(d, action) {
    const s = { action: action || Lists.btRow(d, root.ui[d.address]).action }
    if (s.action === "") return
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
      if (code === 0 && Array.isArray(list)) {
        root.devices = list
        root.order = Bt.trackOrder(root.order, Bt.sections(list, root.powered, false).connected.map(d => d.address))
        if (root.headlined && !outProc.running) outProc.running = true
      }
      else if (root.powered) console.warn("settings: `nagi bluetooth devices` failed (" + code + "): " + listErr.text.trim())
      if (root._loadAgain) {
        root._loadAgain = false
        root.load()
      }
    }
  }

  // which connected device is the audio output (the headline's "Playing audio")
  Process {
    id: outProc
    command: [SettingsState.nagi, "audio", "outputs", "--json"]
    stdout: StdioCollector { id: outOut }
    stderr: StdioCollector {}
    onExited: code => {
      let list = null
      try { list = JSON.parse(outOut.text) } catch (e) {}
      root.playing = code === 0 && Array.isArray(list) ? Bt.playingAddress(list, root.devices) : ""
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

  // ---------------------------------------------------------- the headline
  Item {
    visible: Bt.headlineShown(true, root.powered, root.current)
    width: root.width
    height: visible ? Theme.settings.headlineTop + headline.implicitHeight : 0

    ConnectionHeadline {
      id: headline
      y: Theme.settings.headlineTop
      nameSize: Theme.settings.headlineSize
      smallNameSize: Theme.settings.headlineSmallSize
      nameHeight: Theme.settings.headlineHeight
      stateSize: Theme.settings.detailSize
      buttonHeight: Theme.settings.buttonHeight
      footLine: false
      name: root.current ? root.current.name : ""
      lead: root.headState.lead
      strong: root.headState.strong
      tail: root.headState.tail
      error: root.headState.error

      SettingsButton {
        tab: true
        enabled: !root.headState.busy
        text: "Disconnect"
        onClicked: root.press(root.current, "disconnect")
        HoverHandler {
          onHoveredChanged: SettingsState.hint = hovered ? Lists.line(Lists.btArgs(root.current, "disconnect")) : ""
        }
      }
      SettingsButton {
        tab: true
        enabled: !root.headState.busy
        text: "Forget"
        onClicked: root.forget(root.current)
        HoverHandler {
          onHoveredChanged: SettingsState.hint = hovered ? Lists.line(Lists.btArgs(root.current, "forget")) : ""
        }
      }
    }
  }

  // ---------------------------------------------------------- the groups
  ListSection {
    visible: root.connected.length > 0
    width: root.width
    pageWidth: root.pageWidth
    title: root.headlined ? "Also connected" : "Connected"
  }
  Repeater {
    model: ScriptModel { values: root.connected; objectProp: "address" }
    delegate: deviceDelegate
  }

  ListSection {
    visible: root.powered && root.sections.paired.length > 0
    width: root.width
    pageWidth: root.pageWidth
    title: "Paired"
  }
  Repeater {
    model: ScriptModel { values: root.powered ? root.sections.paired : []; objectProp: "address" }
    delegate: deviceDelegate
  }

  ListSection {
    visible: root.powered && (root.sections.available.length > 0 || root.scanning)
    width: root.width
    pageWidth: root.pageWidth
    title: "Available"
    busy: root.scanning
    busyText: "scanning…"
  }
  Repeater {
    model: ScriptModel { values: root.sections.available; objectProp: "address" }
    delegate: deviceDelegate
  }

  Component {
    id: deviceDelegate
    ListItem {
      id: item
      required property var modelData
      readonly property var st: Lists.btRow(modelData, root.ui[modelData.address])
      width: root.width
      text: st.label
      detail: st.detail
      warning: st.warning
      stamp: st.stamp
      clickable: st.action !== "" && st.action !== "cancel"
      line: st.action === "" ? "" : Lists.line(Lists.btArgs(modelData, st.action === "cancel" ? "pair" : st.action))
      onActivated: root.press(modelData)

      SettingsButton {
        anchors.verticalCenter: parent.verticalCenter
        visible: item.st.pairing
        tab: true
        text: "Cancel"
        onClicked: root.press(item.modelData, "cancel")
      }
      Item {
        anchors.verticalCenter: parent.verticalCenter
        visible: !item.st.pairing
        width: Theme.size.icon
        height: Theme.size.icon
        IconAction {
          visible: item.st.forget || item.st.action === "pair"
          icon: item.st.forget ? "close" : "link"
          destructive: item.st.forget
          line: Lists.line(Lists.btArgs(item.modelData, item.st.forget ? "forget" : "pair"))
          back: item.line
          onClicked: item.st.forget ? root.forget(item.modelData) : root.press(item.modelData, "pair")
        }
      }
    }
  }
}
