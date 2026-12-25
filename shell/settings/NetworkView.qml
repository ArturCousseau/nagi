import QtQuick
import Quickshell
import qs
import qs.components
import qs.dialogs
import qs.services
import "js/lists.js" as Lists
import "../js/wifi.js" as Model

// The Network page's list (`view: "network"`), drawn at the end of its first section
// (Wi-Fi), under the Wi-Fi toggle the page's JSON keeps. The data and the actions are the Wifi
// service's (shell/services/Wifi.qml, 47a), shared with the bar's panel: the current network is there at
// once, the last list too; it is read again and searched for on opening ("↻ searching…" by
// "available"), then every `refresh` seconds of the page while it is shown. Two lists: "known" (the active
// one with the stamp and "Connected · <IP>", Disconnect on hover; the saved ones, "Saved")
// and "available". A click connects (`nagi wifi connect`), or on a secured network that
// isn't saved opens the password field; the password goes to `nagi wifi connect <ssid>
// --password-stdin` on stdin, never in an argument or a log. × on a saved one: Forget,
// after the dialog. The order and sections are shell/js/wifi.js's (the bar's Wi-Fi panel shares
// them): saved ones out of range stay in "known" (dim, no signal, no click), 5 and "Show all (N)".
// Nothing around: "No networks found". Wi-Fi off: "Wi-Fi is off". A missing nmcli: nothing (the toggle says
// "Needs nmcli").
Column {
  id: root

  property string asking: ""       // the ssid whose password field is open

  readonly property var entry: SettingsState.values["wifi"]
  readonly property bool usable: !(entry && entry.unavailable)
  readonly property bool wifiOn: usable && Wifi.on
  readonly property bool wifiOff: Wifi.usable && !Wifi.on
  property bool showAllAway: false  // "Show all (N)": every saved network out of reach
  property var rows: []
  property real pageWidth: width
  // layout.connection headline (as the Wi-Fi panel): the current network at the top, out of the list
  readonly property bool headlined: Theme.layout.connection === "headline"
  readonly property var current: root.headlined && root.wifiOn ? Model.activeNetwork(Wifi.networks) : null
  readonly property var headState: root.current ? Lists.wifiRow(root.current, root.uiOf(root.current.ssid)) : ({})
  readonly property bool headBusy: !!root.current && !!Wifi.ui[root.current.ssid] && !!Wifi.ui[root.current.ssid].busy
  readonly property var known: root.current ? root.sections.known.filter(n => n.ssid !== root.current.ssid) : root.sections.known
  readonly property var sections: Model.sections(Wifi.networks, { showAll: root.showAllAway })
  readonly property bool nothing: Wifi.networks.length === 0
  readonly property string showAllText: Model.showAllText(root.sections, root.showAllAway)

  // what is being done to a network, a failure in the page's words
  function uiOf(ssid) {
    const u = Wifi.ui[ssid]
    return u && u.error ? { error: Lists.wifiReason(u.error) } : u || null
  }

  function activate(n) {
    const click = Lists.wifiClick(n, Wifi.ui[n.ssid])
    if (click === "password") {
      root.asking = root.asking === n.ssid ? "" : n.ssid
      Wifi.clearUi(n.ssid)
    } else if (click === "connect") {
      root.asking = ""
      root.run(n, "connect")
    }
  }

  function run(n, action) {
    SettingsState.hint = Lists.line(Lists.wifiArgs(n, action))
    Wifi.act(Lists.wifiArgs(n, action), n.ssid, action)
  }

  // the field stays open after a refused password
  function connectWith(n, password) {
    if (Wifi.ui[n.ssid] && Wifi.ui[n.ssid].busy) return
    Wifi.act(Lists.wifiArgs(n, "connect", true), n.ssid, "connect", password, code => {
      if (code === 0 && root && root.asking === n.ssid) root.asking = ""
    })
  }

  function disconnect(n) {
    root.run(n, "disconnect")
  }

  // the active one is disconnected first, then forgotten
  function forget(n) {
    const err = Dialogs.ask({
      title: "Forget “" + n.ssid + "”?",
      button: "Forget",
      detail: "Its saved password is deleted. Connecting again asks for it."
    }, () => {
      if (n.active) Wifi.act(Lists.wifiArgs(n, "disconnect"), n.ssid, "forget")
      Wifi.act(Lists.wifiArgs(n, "forget"), n.ssid, "forget")
    })
    if (err) console.warn("settings: " + err)
  }

  Component.onCompleted: Wifi.open()
  Component.onDestruction: Wifi.close()
  onWifiOnChanged: if (!root.wifiOn) root.asking = ""

  Timer {
    interval: SettingsState.current && SettingsState.current.refresh ? SettingsState.current.refresh * 1000 : 1000
    running: root.wifiOn && root.usable && SettingsState.open && !!SettingsState.current && !!SettingsState.current.refresh
    repeat: true
    onTriggered: Wifi.poll()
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
    visible: Model.headlineShown(root.wifiOn, root.current)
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
    Keys.onEnterPressed: root.showAllAway = true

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
    visible: root.wifiOn && (root.sections.available.length > 0 || Wifi.searching || root.nothing)
    width: root.width
    pageWidth: root.pageWidth
    title: "Available"
    busy: Wifi.searching
    busyText: "searching…"
  }
  Label {
    visible: root.wifiOn && root.nothing
    height: visible ? Theme.settings.listRowHeight : 0
    verticalAlignment: Text.AlignVCenter
    text: Wifi.searching ? "" : "No networks found"     // its line is there from the start: no jump
    color: Theme.color.off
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
      lineState: Lists.wifiRow(modelData, root.uiOf(modelData.ssid))
      click: Lists.wifiClick(modelData, Wifi.ui[modelData.ssid])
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
        Wifi.clearUi(modelData.ssid)
      }
    }
  }
}
