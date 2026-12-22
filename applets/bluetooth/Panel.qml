pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.dialogs
import "js/rows.js" as Rows
import "../../shell/js/bluetooth.js" as Bt

// Bluetooth panel (35b: the panels' one grammar). Everything goes through `nagi bluetooth`
// (the Settings page's commands), so the fake system answers it in tests and nested.
//   data:    `nagi bluetooth power` + `nagi bluetooth devices --json` when it opens, every
//            applet.poll ms while open and after each action
//   header:  "Bluetooth" 青; "↻ searching…" while a scan runs (else "Scan": a click
//            scans) and the switch: `nagi bluetooth power on|off`
//   scan:    `nagi bluetooth scan <applet.scan>` when the panel opens (and when Bluetooth is
//            turned on here); stopped (SIGTERM) when the panel closes
//   sections "connected", "paired", "available" (shell/js/bluetooth.js, shared with Settings), a divider between them; each
//            only when it has devices.
//     connected: the stamp after the name; the battery under it ("20%" + icon, when the
//            device reports one); × on the right (forget). A click on the name disconnects.
//     paired: × (forget). A click on the name connects.
//     available: unpaired devices with a real name; the pair icon on the right. A click on
//            the name (or the icon) pairs: `nagi bluetooth pair`, its code shown as the meta
//            ("code 482 913") until the device confirms.
//     While a command works its state takes the meta ("connecting…"); a failure shows its
//     reason in color.warning until the next action. × asks first (the shell's dialog).
//   off:     the whole panel cools to grey: the paired devices in off, nothing to click
//            ("Bluetooth is off" when there are none)
//   footer:  "Bluetooth settings" (`nagi settings open bluetooth`)
AppletPanel {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  property var devices: []
  property bool loaded: false      // the first `devices` answer arrived (the headline waits for it)
  property string power: ""        // "on" / "off"; "" until known, or no adapter
  property var ui: ({})            // address → { busy, error, code }
  readonly property bool on: power === "on"
  readonly property bool scanning: scanProc.running
  readonly property var sections: Bt.sections(devices, on, true)
  // layout.connection headline (44c): one connected device on top (the one playing audio; else
  // the last that connected), the others in "also connected"
  readonly property bool headlined: on && root.theme.layout.connection === "headline"
  property string playing: ""      // address of the connected device that is the audio output
  property var order: []           // addresses in the order they were seen connected
  readonly property var current: headlined ? Bt.pickHeadline(sections.connected, playing, order) : null
  readonly property var headState: Bt.headlineState(current, current !== null && current.address === playing,
                                                      current ? ui[current.address] : null, on)
  readonly property var alsoRows: headlined ? sections.connected.filter(d => !current || d.address !== current.address)
                                            : sections.connected
  readonly property int count: sections.connected.length + sections.paired.length + sections.available.length

  title: "Bluetooth"
  kanji: "青"
  dimmed: !on
  switchVisible: power !== ""
  switchChecked: on
  onSwitchToggled: root.act(null, on ? "off" : "on")
  settingsLabel: "Bluetooth settings"
  settingsPage: "bluetooth"

  function setUi(address, v) {
    const u = Object.assign({}, root.ui)
    if (v) u[address] = v
    else delete u[address]
    root.ui = u
  }

  function load() {
    if (powerProc.running || listProc.running) return
    powerProc.running = true
  }

  function scan() {
    if (!root.on || scanProc.running) return
    console.info("bluetooth: nagi bluetooth scan " + root.theme.applet.scan)
    scanProc.running = true
  }

  // one command at a time; d: the device (null for the power)
  function act(d, action) {
    if (actProc.running || pairProc.running) return
    const args = Rows.args(d, action)
    console.info("bluetooth: nagi " + args.join(" "))
    if (action === "pair") {
      root.setUi(d.address, { busy: "pair", code: "" })
      pairProc.address = d.address
      pairProc.command = [root.nagi].concat(args)
      pairProc.running = true
      return
    }
    if (d) root.setUi(d.address, { busy: action })
    actProc.address = d ? d.address : ""
    actProc.command = [root.nagi].concat(args)
    actProc.running = true
  }

  // asks first; the dialog may outlive the panel, so its answer runs the command on its own
  function forget(d) {
    const cmd = [root.nagi].concat(Rows.args(d, "forget"))
    const err = Dialogs.ask({
      title: "Forget “" + d.name + "”?",
      button: "Forget",
      detail: "It has to be paired again to connect."
    }, () => {
      console.info("bluetooth: nagi " + cmd.slice(1).join(" "))
      Quickshell.execDetached(cmd)
    })
    if (err) console.warn("bluetooth: " + err)
  }

  Component.onCompleted: load()
  Component.onDestruction: {
    if (scanProc.running) scanProc.signal(15)
    if (pairProc.running) pairProc.signal(15)
  }
  onOnChanged: {
    if (on) Qt.callLater(scan)
    else if (scanProc.running) scanProc.signal(15)
  }

  Timer {
    interval: root.theme.applet.poll
    running: true
    repeat: true
    onTriggered: root.load()
  }

  Process {
    id: powerProc
    command: [root.nagi, "bluetooth", "power"]
    stdout: StdioCollector { id: powerOut }
    stderr: StdioCollector { id: powerErr }
    onExited: code => {
      const v = powerOut.text.trim()
      root.power = code === 0 && (v === "on" || v === "off") ? v : ""
      if (code !== 0) console.warn("bluetooth: `nagi bluetooth power` failed (" + code + "): " + powerErr.text.trim())
      listProc.running = true
    }
  }

  Process {
    id: listProc
    command: [root.nagi, "bluetooth", "devices", "--json"]
    stdout: StdioCollector { id: listOut }
    stderr: StdioCollector { id: listErr }
    onExited: code => {
      let list = null
      root.loaded = true
      try { list = JSON.parse(listOut.text) } catch (e) {}
      if (code === 0 && Array.isArray(list)) {
        root.devices = list
        root.order = Bt.trackOrder(root.order, Bt.sections(list, root.on, false).connected.map(d => d.address))
        if (root.headlined) outProc.running = true
      }
      else if (root.power !== "") console.warn("bluetooth: `nagi bluetooth devices` failed (" + code + "): " + listErr.text.trim())
    }
  }

  // which connected device is the audio output (the headline's "Playing audio")
  Process {
    id: outProc
    command: [root.nagi, "audio", "outputs", "--json"]
    stdout: StdioCollector { id: outOut }
    stderr: StdioCollector {}
    onExited: code => {
      let list = null
      try { list = JSON.parse(outOut.text) } catch (e) {}
      root.playing = code === 0 && Array.isArray(list) ? Bt.playingAddress(list, root.devices) : ""
    }
  }

  Process {
    id: scanProc
    command: [root.nagi, "bluetooth", "scan", String(root.theme.applet.scan)]
    stdout: StdioCollector {}
    stderr: StdioCollector { id: scanErr }
    onExited: code => {
      if (code !== 0 && scanErr.text.trim() !== "") console.warn("bluetooth: `nagi bluetooth scan`: " + scanErr.text.trim())
      root.load()
    }
  }

  Process {
    id: actProc
    property string address: ""
    stdout: StdioCollector { id: actOut }
    stderr: StdioCollector { id: actErr }
    onExited: code => {
      console.info("bluetooth: " + command.slice(1).join(" ") + " → " + code)
      if (address !== "") root.setUi(address, code === 0 ? null : { error: Rows.reason(actErr.text || actOut.text) })
      root.load()
    }
  }

  Process {
    id: pairProc
    property string address: ""
    stdout: SplitParser {
      onRead: data => {
        const m = /^nagi: code (\d+)/.exec(data)
        if (m) root.setUi(pairProc.address, { busy: "pair", code: m[1] })
        else if (/^nagi: paired /.test(data)) {
          root.setUi(pairProc.address, { busy: "connect" })
          root.load()
        }
      }
    }
    stderr: StdioCollector { id: pairErr }
    onExited: code => {
      console.info("bluetooth: pair " + pairProc.address + " → " + code)
      root.setUi(pairProc.address, code === 0 ? null : { error: Rows.reason(pairErr.text) })
      root.load()
    }
  }

  // ------------------------------------------------------------ header: searching…
  headerContent: Searching {
    visible: root.on
    active: root.scanning
    onClicked: root.scan()
  }

  // ------------------------------------------------------------ empty / off
  Label {
    visible: Rows.emptyShown(root.loaded, root.count)
    text: root.power === "" ? "no Bluetooth adapter" : !root.on ? "Bluetooth is off"
        : root.scanning ? "no devices yet" : "no devices"
    font.pixelSize: root.theme.applet.secondarySize
    color: root.on ? root.theme.color.fgSubtle : root.theme.color.off
  }

  // ------------------------------------------------------------ headline: the connected one
  ConnectionHeadline {
    visible: Bt.headlineShown(root.loaded, root.on, root.current)
    name: root.current ? root.current.name : ""
    lead: root.headState.lead
    strong: root.headState.strong
    tail: root.headState.tail
    error: root.headState.error

    Button {
      enabled: !root.headState.busy
      text: "Disconnect"
      onClicked: root.act(root.current, "disconnect")
    }

    Button {
      enabled: !root.headState.busy
      text: "Forget"
      onClicked: root.forget(root.current)
    }
  }

  // ------------------------------------------------------------ sections
  Section {
    label: root.headlined ? "also connected" : "connected"
    devices: root.alsoRows
    trailingBattery: root.headlined
  }

  Section {
    label: "paired"
    devices: root.sections.paired
    divider: root.alsoRows.length > 0
  }

  Section {
    label: "available"
    devices: root.sections.available
    divider: root.alsoRows.length + root.sections.paired.length > 0
  }

  // ------------------------------------------------------------ parts

  component Section: PanelSection {
    id: section

    property var devices: []
    // headline: the battery on the right ("20%" + icon) and not under the name
    property bool trailingBattery: false

    visible: devices.length > 0
    dimmed: !root.on

    Repeater {
      model: ScriptModel { values: section.devices; objectProp: "address" }

      PanelItem {
        id: item
        required property var modelData
        readonly property var device: modelData
        readonly property var st: Bt.itemState(device, root.ui[device.address], root.on)

        text: device.name
        chosen: st.chosen
        dimmed: !root.on
        clickable: st.action !== ""
        meta: st.meta
        metaColor: st.error ? root.theme.color.warning : root.theme.color.off
        onClicked: root.act(device, st.action)

        below: Row {
          visible: item.st.battery !== null && !section.trailingBattery
          spacing: root.theme.space.xs

          Label {
            anchors.verticalCenter: parent.verticalCenter
            text: item.st.battery + "%"
            font.family: root.theme.font.display
            font.weight: root.theme.font.displayWeight
            font.pixelSize: root.theme.applet.metaSize
            color: root.theme.color.fgSubtle
          }

          BatteryIcon {
            anchors.verticalCenter: parent.verticalCenter
            level: (item.st.battery || 0) / 100
            color: root.theme.color.fgSubtle
            knockout: item.hovered ? root.theme.color.surfaceAlt : root.theme.color.bgAlt
          }
        }

        Row {
          visible: section.trailingBattery && item.st.battery !== null
          spacing: root.theme.space.xs

          Label {
            anchors.verticalCenter: parent.verticalCenter
            text: item.st.battery + "%"
            font.family: root.theme.font.display
            font.weight: root.theme.font.displayWeight
            font.pixelSize: root.theme.applet.metaSize
            color: root.theme.color.fgSubtle
          }

          BatteryIcon {
            anchors.verticalCenter: parent.verticalCenter
            level: (item.st.battery || 0) / 100
            color: root.theme.color.fgSubtle
            knockout: root.theme.color.bgAlt
          }
        }

        PanelSlot {
          visible: item.st.forget || item.st.pair
          icon: item.st.pair ? "link" : "close"
          size: item.st.pair ? root.theme.size.icon : root.theme.applet.closeSize
          clickable: true
          destructive: item.st.forget
          onClicked: item.st.pair ? root.act(item.device, "pair") : root.forget(item.device)
        }
      }
    }
  }
}
