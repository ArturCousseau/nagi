pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.dialogs
import "js/rows.js" as Rows
import "../../shell/js/wifi.js" as Wifi

// Wi-Fi panel (35b: the panels' one grammar). Everything goes through `nagi wifi` (the
// Settings page's commands), so the fake system answers it in tests and nested.
//   data:    `nagi wifi radio`, `nagi wifi list --json` and `nagi network info --json` (the
//            cable) when it opens: the list NetworkManager has at once (saved ones too), then
//            a --rescan that completes it in place (41c); every applet.poll ms while open and
//            after each action
//   header:  "Wi-Fi" 網; "↻ searching…" while a --rescan runs (else "Scan": a click scans
//            again) and the switch: `nagi wifi radio on|off`
//   wired:   with a cable connected, "wired · connected" on top
//   sections "known", "available" (js/rows.js), a divider between them; each only when it
//            has networks. On the right FIXED columns, in this order: × (known only: forget,
//            asks first) · lock (protected) · signal (three levels; weak: color.off).
//     known: the connected network first (the stamp; a click on the name disconnects), then
//            the saved ones in range by signal (a click connects), then those out of range by
//            name (color.off, no signal icon, no click, × stays): 5, then "Show all (N)".
//            Shared with Settings: shell/js/wifi.js. "searching…" never empties the list.
//     behind a captive portal (the connected one): name and a login icon in color.warning,
//            the login in the signal's column; a click on the name or the icon opens the
//            login page (`nagi wifi login`).
//     available: the strongest settings.maxAvailable (6). A click connects (open network) or
//            opens a password field under the name (protected; Enter connects, Esc cancels;
//            the password goes on stdin to `nagi wifi connect <ssid> --password-stdin`).
//     "connecting…" / "disconnecting…" or a failure ("wrong password", color.warning) as
//     the meta.
//   off:     the whole panel cools to grey ("Wi-Fi is off")
//   footer:  "Network settings" (`nagi settings open network`)
AppletPanel {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  property var networks: []
  property bool loaded: false      // the first `wifi list` answer arrived (the headline waits for it)
  property string radio: ""        // "on" / "off"; "" until known, or no Wi-Fi
  property bool wired: false
  property var ui: ({})            // ssid → { busy, error }
  property bool searching: false   // a --rescan list is running
  readonly property bool on: radio === "on"
  property bool showAllAway: false  // "Show all (N)": every saved network out of reach
  property bool rescanNext: false   // the quick list is running; the search follows it
  readonly property var sections: Wifi.sections(on ? networks : [], { showAll: showAllAway, max: settings.maxAvailable ?? 6 })
  // layout.connection headline (44c): the connected network on top, out of the "known" list
  readonly property bool headlined: on && root.theme.layout.connection === "headline"
  readonly property var current: headlined ? Rows.activeNetwork(networks) : null
  readonly property var headState: Rows.headlineState(current, current ? ui[current.ssid] : null)
  readonly property var knownRows: headlined ? sections.known.filter(n => !n.active) : sections.known
  readonly property string showAllText: Wifi.showAllText(sections, showAllAway)

  // the network whose password field is open ("" = none)
  property string pskFor: ""

  title: "Wi-Fi"
  kanji: "網"
  dimmed: !on
  switchVisible: radio !== ""
  switchChecked: on
  onSwitchToggled: root.act(null, on ? "off" : "on")
  settingsLabel: "Network settings"
  settingsPage: "network"

  function setUi(ssid, v) {
    const u = Object.assign({}, root.ui)
    if (v) u[ssid] = v
    else delete u[ssid]
    root.ui = u
  }

  function load(rescan) {
    if (radioProc.running || listProc.running) {
      if (rescan === true) root.rescanNext = true
      return
    }
    listProc.rescan = rescan === true
    radioProc.running = true
  }

  // one command at a time; n: the network (null for the radio)
  function act(n, action, password) {
    if (actProc.running) return
    if (action === "password") {
      root.pskFor = root.pskFor === n.ssid ? "" : n.ssid
      return
    }
    const args = Rows.args(n, action, password !== undefined)
    console.info("wifi: nagi " + args.join(" "))
    if (n && action !== "login") root.setUi(n.ssid, { busy: action })
    actProc.ssid = n ? n.ssid : ""
    actProc.password = password !== undefined ? password : ""
    actProc.stdinEnabled = password !== undefined
    actProc.command = [root.nagi].concat(args)
    actProc.running = true
    if (password !== undefined) root.pskFor = ""
  }

  // asks first; the dialog may outlive the panel, so its answer runs the command on its own
  function forget(n) {
    const cmd = [root.nagi].concat(Rows.args(n, "forget"))
    const err = Dialogs.ask({
      title: "Forget “" + n.ssid + "”?",
      button: "Forget",
      detail: "Its password has to be typed again to connect."
    }, () => {
      console.info("wifi: nagi " + cmd.slice(1).join(" "))
      Quickshell.execDetached(cmd)
    })
    if (err) console.warn("wifi: " + err)
  }

  // the list NetworkManager has at once, then the search completes it in place
  function open() {
    root.rescanNext = true
    root.load(false)
  }

  Component.onCompleted: open()
  onOnChanged: if (on) Qt.callLater(() => open())

  Timer {
    interval: root.theme.applet.poll
    running: true
    repeat: true
    onTriggered: root.load(false)
  }

  Process {
    id: radioProc
    command: [root.nagi, "wifi", "radio"]
    stdout: StdioCollector { id: radioOut }
    stderr: StdioCollector { id: radioErr }
    onExited: code => {
      const v = radioOut.text.trim()
      root.radio = code === 0 && (v === "on" || v === "off") ? v : ""
      if (code !== 0) console.warn("wifi: `nagi wifi radio` failed (" + code + "): " + radioErr.text.trim())
      if (root.on) {
        root.searching = listProc.rescan || root.rescanNext
        listProc.running = true
      }
      infoProc.running = true
    }
  }

  Process {
    id: listProc
    property bool rescan: false
    command: [root.nagi, "wifi", "list"].concat(rescan ? ["--rescan"] : []).concat(["--json"])
    stdout: StdioCollector { id: listOut }
    stderr: StdioCollector { id: listErr }
    onExited: code => {
      root.searching = root.rescanNext
      let list = null
      try { list = JSON.parse(listOut.text) } catch (e) {}
      if (code === 0 && Array.isArray(list)) { root.networks = list; root.loaded = true }
      else console.warn("wifi: `nagi wifi list` failed (" + code + "): " + listErr.text.trim())
      if (root.rescanNext) {
        root.rescanNext = false
        Qt.callLater(() => root.load(true))
      }
    }
  }

  Process {
    id: infoProc
    command: [root.nagi, "network", "info", "--json"]
    stdout: StdioCollector { id: infoOut }
    stderr: StdioCollector {}
    onExited: code => {
      let info = null
      try { info = JSON.parse(infoOut.text) } catch (e) {}
      root.wired = code === 0 && info !== null && info.wired === "connected"
    }
  }

  Process {
    id: actProc
    property string ssid: ""
    property string password: ""
    stdout: StdioCollector { id: actOut }
    stderr: StdioCollector { id: actErr }
    onStarted: if (stdinEnabled) { write(password + "\n"); password = ""; stdinEnabled = false }
    onExited: code => {
      console.info("wifi: " + command.slice(1).filter(a => a !== "--password-stdin").join(" ") + " → " + code)
      if (ssid !== "") root.setUi(ssid, code === 0 ? null : { error: Rows.reason(actErr.text || actOut.text) })
      root.load(false)
    }
  }

  // ------------------------------------------------------------ header: searching…
  headerContent: Searching {
    visible: root.on
    active: root.searching
    onClicked: root.load(true)
  }

  // ------------------------------------------------------------ empty / off
  Label {
    visible: !root.on || root.knownRows.length + root.sections.available.length + (root.current ? 1 : 0) === 0
    text: root.radio === "" ? "no Wi-Fi" : !root.on ? "Wi-Fi is off"
        : root.searching ? "searching…" : "no networks"
    font.pixelSize: root.theme.applet.secondarySize
    color: root.on ? root.theme.color.fgSubtle : root.theme.color.off
  }

  // ------------------------------------------------------------ headline: the connected one
  ConnectionHeadline {
    visible: Rows.headlineShown(root.loaded, root.on, root.current)
    name: root.current ? root.current.ssid : ""
    lead: root.headState.lead
    strong: root.headState.strong
    tail: root.headState.tail
    error: root.headState.error

    Button {
      enabled: !root.headState.busy
      text: root.headState.login ? "Log in" : "Disconnect"
      onClicked: root.act(root.current, root.headState.login ? "login" : "disconnect")
    }

    Button {
      enabled: !root.headState.busy
      text: "Forget"
      onClicked: root.forget(root.current)
    }
  }

  // ------------------------------------------------------------ wired + sections
  PanelSection {
    visible: root.wired

    PanelItem {
      text: "wired · connected"
      clickable: false
      leading: Icon {
        name: "ethernet"
        color: root.theme.color.fg
      }
    }
  }

  Section {
    label: "known"
    networks: root.knownRows
    divider: root.wired
    moreText: root.showAllText
    onMore: root.showAllAway = true
  }

  Section {
    label: "available"
    networks: root.sections.available
    divider: root.wired || root.knownRows.length > 0
  }

  // ------------------------------------------------------------ parts

  component Section: PanelSection {
    id: section

    property var networks: []
    property string moreText: ""    // "Show all (N)" under the list, or ""
    signal more()

    visible: root.on && networks.length > 0

    Repeater {
      model: ScriptModel { values: section.networks; objectProp: "ssid" }

      Column {
        id: entry
        required property var modelData
        readonly property var network: modelData
        readonly property var st: Rows.itemState(network, root.ui[network.ssid])
        readonly property bool asking: root.pskFor === network.ssid

        width: parent ? parent.width : 0
        spacing: root.theme.space.sm

        PanelItem {
          id: item
          text: entry.network.ssid
          chosen: entry.st.chosen
          tint: entry.st.portal ? root.theme.color.warning : entry.st.away ? root.theme.color.off : root.theme.color.item
          clickable: entry.st.action !== ""
          meta: entry.st.meta
          metaColor: entry.st.error ? root.theme.color.warning : root.theme.color.off
          onClicked: root.act(entry.network, entry.st.action)

          // fixed columns: × · lock · signal (or the login)
          PanelSlot {
            icon: entry.st.forget ? "close" : ""
            size: root.theme.applet.closeSize
            clickable: true
            destructive: true
            onClicked: root.forget(entry.network)
          }

          PanelSlot {
            icon: entry.st.locked ? "lock" : ""
          }

          PanelSlot {
            icon: entry.st.signal
            clickable: entry.st.portal
            color: entry.st.portal ? root.theme.color.warning
                 : entry.st.weak ? root.theme.color.off
                 : entry.st.chosen ? root.theme.color.fg : root.theme.color.fgSubtle
            onClicked: root.act(entry.network, "login")
          }
        }

        // password field (protected network, not saved): Enter connects, Esc cancels
        Rectangle {
          visible: entry.asking
          width: parent.width
          height: root.theme.button.height
          radius: root.theme.radius.chip
          color: root.theme.color.bg

          Label {
            anchors.verticalCenter: parent.verticalCenter
            x: root.theme.button.paddingX
            visible: field.text === ""
            text: "password"
            font.pixelSize: root.theme.applet.metaSize
            color: root.theme.color.off
          }

          TextInput {
            id: field
            anchors.verticalCenter: parent.verticalCenter
            x: root.theme.button.paddingX
            width: parent.width - 2 * root.theme.button.paddingX
            clip: true
            echoMode: TextInput.Password
            renderType: root.theme.font.renderType
            font.family: root.theme.font.text
            font.weight: root.theme.font.textWeight
            font.pixelSize: root.theme.applet.metaSize
            color: root.theme.color.fg
            selectionColor: root.theme.color.surfaceAlt
            selectedTextColor: root.theme.color.fg

            onVisibleChanged: {
              text = ""
              if (visible) forceActiveFocus()
            }

            Keys.onReturnPressed: event => submit(event)
            Keys.onEnterPressed: event => submit(event)
            Keys.onEscapePressed: event => { event.accepted = true; root.pskFor = "" }

            function submit(event) {
              event.accepted = true
              if (text === "") return
              const psk = text
              text = ""
              root.act(entry.network, "connect", psk)
            }
          }
        }
      }
    }

    PanelItem {
      visible: section.moreText !== ""
      text: section.moreText
      tint: root.theme.color.fgSubtle
      onClicked: section.more()
    }
  }
}
