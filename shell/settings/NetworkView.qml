import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.components
import qs.dialogs
import "js/lists.js" as Lists
import "../js/wifi.js" as Wifi

// The Network page's list (`view: "network"`), drawn at the end of its first section
// (Wi-Fi), under the Wi-Fi toggle the page's JSON keeps. `nagi wifi list --json`: on
// opening the list nmcli has, then again with --rescan ("↻ searching…" by "available" while it runs; again when Wi-Fi
// comes on), then every `refresh` seconds of the page while it is shown. Two lists: "known" (the active
// one with the stamp and "Connected · <IP>", Disconnect on hover; the saved ones, "Saved")
// and "available". A click connects (`nagi wifi connect`), or on a secured network that
// isn't saved opens the password field; the password goes to `nagi wifi connect <ssid>
// --password-stdin` on stdin, never in an argument or a log. × on a saved one: Forget,
// after the dialog. The order and sections are shell/js/wifi.js's (the bar's Wi-Fi panel shares
// them): saved ones out of range stay in "known" (dim, no signal, no click), 5 and "Show all (N)".
// Wi-Fi off: "Wi-Fi is off". A missing nmcli: nothing (the toggle says
// "Needs nmcli").
Column {
  id: root

  property var networks: []
  property bool loaded: false
  property bool searching: false
  property var ui: ({})            // ssid → { busy: "connect" | "forget", error }
  property string asking: ""       // the ssid whose password field is open
  property string _password: ""    // only between Connect and the process taking it

  readonly property var entry: SettingsState.values["wifi"]
  readonly property bool usable: !(entry && entry.unavailable)
  readonly property bool wifiOn: !!entry && entry.value === "on"
  readonly property bool wifiOff: !!entry && entry.value === "off"
  property bool showAllAway: false  // "Show all (N)": every saved network out of reach
  property var rows: []
  property real pageWidth: width
  // layout.connection headline (as the Wi-Fi panel): the current network at the top, out of the list
  readonly property bool headlined: Theme.layout.connection === "headline"
  readonly property var current: root.headlined && root.wifiOn ? Wifi.activeNetwork(root.networks) : null
  readonly property var headState: root.current ? Lists.wifiRow(root.current, root.ui[root.current.ssid]) : ({})
  readonly property bool headBusy: !!root.current && !!root.ui[root.current.ssid] && !!root.ui[root.current.ssid].busy
  readonly property var known: root.current ? root.sections.known.filter(n => n.ssid !== root.current.ssid) : root.sections.known
  readonly property var sections: Wifi.sections(root.networks, { showAll: root.showAllAway })
  readonly property string showAllText: Wifi.showAllText(root.sections, root.showAllAway)

  function load(rescan) {
    if (!root.usable || !root.wifiOn) return
    if (listProc.running) {
      if (rescan) {
        root._rescanAgain = true
        root.searching = true
      }
      return
    }
    root.searching = rescan
    listProc.command = [SettingsState.nagi, "wifi", "list"].concat(rescan ? ["--rescan"] : []).concat(["--json"])
    listProc.running = true
  }
  property bool _rescanAgain: false

  function setUi(ssid, v) {
    const u = Object.assign({}, root.ui)
    if (v) u[ssid] = v
    else delete u[ssid]
    root.ui = u
  }

  function activate(n) {
    const click = Lists.wifiClick(n, root.ui[n.ssid])
    if (click === "password") {
      root.asking = root.asking === n.ssid ? "" : n.ssid
      root.setUi(n.ssid, null)
    } else if (click === "connect") root.connect(n)
  }

  function connect(n) {
    root.asking = ""
    root.setUi(n.ssid, { busy: "connect" })
    SettingsState.hint = Lists.line(Lists.wifiArgs(n, "connect"))
    SettingsState.run(Lists.wifiArgs(n, "connect"), (code, out) => {
      root.setUi(n.ssid, code === 0 ? null : { error: Lists.wifiReason(out) })
      root.load(false)
    })
  }

  // the password goes to the process's stdin when it has started (pwProc.onStarted)
  function connectWith(n, password) {
    if (pwProc.running) return
    root.setUi(n.ssid, { busy: "connect" })
    root._password = password
    pwProc.ssid = n.ssid
    pwProc.command = [SettingsState.nagi].concat(Lists.wifiArgs(n, "connect", true))
    pwProc.running = true
  }

  function disconnect(n) {
    root.setUi(n.ssid, { busy: "disconnect" })
    SettingsState.hint = Lists.line(Lists.wifiArgs(n, "disconnect"))
    SettingsState.run(Lists.wifiArgs(n, "disconnect"), (code, out) => {
      root.setUi(n.ssid, code === 0 ? null : { error: out.replace(/^nagi: /, "") })
      root.load(false)
    })
  }

  // the active one is disconnected first, then forgotten
  function forget(n) {
    const err = Dialogs.ask({
      title: "Forget “" + n.ssid + "”?",
      button: "Forget",
      detail: "Its saved password is deleted. Connecting again asks for it."
    }, () => {
      root.setUi(n.ssid, { busy: "forget" })
      if (n.active) SettingsState.run(Lists.wifiArgs(n, "disconnect"))
      SettingsState.run(Lists.wifiArgs(n, "forget"), (code, out) => {
        root.setUi(n.ssid, code === 0 ? null : { error: out.replace(/^nagi: /, "") })
        root.load(false)
      })
    })
    if (err) console.warn("settings: " + err)
  }

  // the list nmcli has at once, then a new search
  function refreshAll() {
    root.load(false)
    root.load(true)
  }

  Component.onCompleted: root.refreshAll()
  onWifiOnChanged: {
    if (root.wifiOn) root.refreshAll()
    else {
      root.networks = []
      root.loaded = false
      root.asking = ""
    }
  }

  Timer {
    interval: SettingsState.current && SettingsState.current.refresh ? SettingsState.current.refresh * 1000 : 1000
    running: root.wifiOn && root.usable && SettingsState.open && !!SettingsState.current && !!SettingsState.current.refresh
    repeat: true
    onTriggered: root.load(false)
  }

  Process {
    id: listProc
    stdout: StdioCollector { id: listOut }
    stderr: StdioCollector { id: listErr }
    onExited: code => {
      let list = null
      try { list = JSON.parse(listOut.text) } catch (e) {}
      if (code === 0 && Array.isArray(list)) {
        root.networks = list
        root.loaded = true
      } else if (root.wifiOn) console.warn("settings: `nagi wifi list` failed (" + code + "): " + listErr.text.trim())
      root.searching = root._rescanAgain
      if (root._rescanAgain) {
        root._rescanAgain = false
        root.load(true)
      }
    }
  }

  Process {
    id: pwProc
    property string ssid: ""
    stdinEnabled: true
    stdout: StdioCollector {}
    stderr: StdioCollector { id: pwErr }
    onStarted: {
      pwProc.write(root._password + "\n")
      root._password = ""
      pwProc.stdinEnabled = false
    }
    onExited: code => {
      root._password = ""
      pwProc.stdinEnabled = true
      console.info("settings: nagi wifi connect " + pwProc.ssid + " --password-stdin → " + code)
      if (code === 0) {
        root.setUi(pwProc.ssid, null)
        if (root.asking === pwProc.ssid) root.asking = ""
      } else root.setUi(pwProc.ssid, { error: Lists.wifiReason(pwErr.text) })
      root.load(false)
    }
  }

  // ---------------------------------------------------------- Wi-Fi off
  Label {
    visible: root.usable && root.wifiOff
    height: visible ? Theme.settings.listRowHeight : 0
    verticalAlignment: Text.AlignVCenter
    text: "Wi-Fi is off"
    color: Theme.color.off
  }

  // ---------------------------------------------------------- the current one (headline)
  Item {
    visible: Wifi.headlineShown(root.loaded, root.wifiOn, root.current)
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
      name: root.current ? root.current.ssid : ""
      lead: !root.current ? "" : root.headBusy || root.headState.warning ? root.headState.detail : Lists.wifiFacts(root.current).join(", ")
      error: !!root.headState.warning

      SettingsButton {
        tab: true
        enabled: !root.headBusy
        text: "Disconnect"
        onClicked: root.disconnect(root.current)
        HoverHandler {
          onHoveredChanged: SettingsState.hint = hovered ? Lists.line(Lists.wifiArgs(root.current, "disconnect")) : ""
        }
      }
      SettingsButton {
        tab: true
        visible: !!root.current && !!root.current.known
        enabled: !root.headBusy
        text: "Forget"
        onClicked: root.forget(root.current)
        HoverHandler {
          onHoveredChanged: SettingsState.hint = hovered ? Lists.line(Lists.wifiArgs(root.current, "forget")) : ""
        }
      }
    }
  }

  // ---------------------------------------------------------- known
  ListSection {
    visible: root.wifiOn && root.known.length > 0
    width: root.width
    pageWidth: root.pageWidth
    title: "Known"
  }
  Repeater {
    model: ScriptModel { values: root.wifiOn ? root.known : []; objectProp: "ssid" }
    delegate: lineDelegate
  }

  Item {
    visible: root.wifiOn && root.showAllText !== ""
    width: root.width
    height: visible ? Theme.settings.listRowHeight : 0
    activeFocusOnTab: visible
    Keys.onSpacePressed: root.showAllAway = true
    Keys.onReturnPressed: root.showAllAway = true

    Label {
      anchors.verticalCenter: parent.verticalCenter
      text: root.showAllText
      font.pixelSize: Theme.settings.detailSize
      color: Theme.color.fgSubtle
    }

    FocusRing { shown: parent.activeFocus }
    TapHandler { onTapped: root.showAllAway = true }
  }

  // ---------------------------------------------------------- available
  ListSection {
    visible: root.wifiOn && (root.sections.available.length > 0 || root.searching)
    width: root.width
    pageWidth: root.pageWidth
    title: "Available"
    busy: root.searching
    busyText: "searching…"
  }
  Repeater {
    model: ScriptModel { values: root.wifiOn ? root.sections.available : []; objectProp: "ssid" }
    delegate: lineDelegate
  }

  Component {
    id: lineDelegate
    NetworkLine {
      required property var modelData
      width: root.width
      network: modelData
      lineState: Lists.wifiRow(modelData, root.ui[modelData.ssid])
      click: Lists.wifiClick(modelData, root.ui[modelData.ssid])
      open: root.asking === modelData.ssid
      line: click === "" ? "" : Lists.line(Lists.wifiArgs(modelData, "connect", click === "password"))
      forgetLine: Lists.line(Lists.wifiArgs(modelData, "forget"))
      disconnectLine: Lists.line(Lists.wifiArgs(modelData, "disconnect"))
      onActivated: root.activate(modelData)
      onForget: root.forget(modelData)
      onDisconnect: root.disconnect(modelData)
      onSubmit: password => root.connectWith(modelData, password)
      onCancel: {
        root.asking = ""
        root.setUi(modelData.ssid, null)
      }
    }
  }
}
