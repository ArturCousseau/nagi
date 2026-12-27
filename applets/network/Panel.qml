pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import qs.components
import qs.dialogs
import qs.services
import "js/rows.js" as Rows
import "../../shell/js/wifi.js" as Model

// Wi-Fi panel (35b: the panels' one grammar). The data and the actions are the Wifi service's
// (shell/services/Wifi.qml, 47a), shared with Settings › Network:
//   data:    the current network is there when the panel opens (the shell's live state); the rest
//            is the last list, read again and searched for on opening, every applet.poll ms while
//            open and after each action. No list yet: the current network and "searching…"
//   header:  "Wi-Fi" 網; "↻ searching…" while a --rescan runs (else "Scan": a click scans
//            again) and the switch: `nagi wifi radio on|off`
//   wired:   with a cable connected, "wired · connected" on top
//   sections "known", "available" (js/rows.js), a divider between them; each only when it
//            has networks. On the right FIXED columns, in this order: × (known only: forget,
//            asks first) · lock (protected) · signal (three levels; weak: color.off).
//     known: the connected network first (the stamp; a click on the name disconnects), then
//            the saved ones in range by signal (a click connects), then those out of range by
//            name (color.off, the signal icon empty in color.border, no click, × stays): 5, then "Show all (N)".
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

  readonly property bool on: Wifi.on
  readonly property bool wired: Wifi.wired
  property bool showAllAway: false  // "Show all (N)": every saved network out of reach
  readonly property var sections: Model.sections(Wifi.networks, { showAll: showAllAway, max: settings.maxAvailable ?? 6 })
  // layout.connection headline (44c): the connected network on top, out of the "known" list
  readonly property bool headlined: on && root.theme.layout.connection === "headline"
  readonly property var current: headlined ? Model.activeNetwork(Wifi.networks) : null
  readonly property var headState: Rows.headlineState(current, current ? root.uiOf(current.ssid) : null)
  readonly property var knownRows: headlined ? sections.known.filter(n => !n.active) : sections.known
  readonly property string showAllText: Model.showAllText(sections, showAllAway)

  // the network whose password field is open ("" = none)
  property string pskFor: ""

  // a machine with only a cable: nothing here is about Wi-Fi
  title: Wifi.card ? "Wi-Fi" : "Network"
  kanji: "網"
  dimmed: !on && !(root.wired && !Wifi.card)
  switchVisible: Wifi.usable && Wifi.card
  switchChecked: on
  onSwitchToggled: root.act(null, on ? "off" : "on")
  settingsLabel: "Network settings"
  settingsPage: "network"

  // what is being done to a network, a failure in the panel's words
  function uiOf(ssid) {
    const u = Wifi.ui[ssid]
    return u && u.error ? { error: Rows.reason(u.error) } : u || null
  }

  // n: the network (null for the radio)
  function act(n, action, password) {
    if (action === "password") {
      root.pskFor = root.pskFor === n.ssid ? "" : n.ssid
      return
    }
    if (n && Wifi.ui[n.ssid] && Wifi.ui[n.ssid].busy) return
    Wifi.act(Rows.args(n, action, password !== undefined), n && action !== "login" ? n.ssid : "", action, password)
    if (password !== undefined) root.pskFor = ""
  }

  // asks first; the dialog may outlive the panel
  function forget(n) {
    const args = Rows.args(n, "forget")
    const err = Dialogs.ask({
      title: "Forget “" + n.ssid + "”?",
      button: "Forget",
      detail: "Its password has to be typed again to connect."
    }, () => Wifi.act(args, n.ssid, "forget"))
    if (err) console.warn("wifi: " + err)
  }

  Component.onCompleted: Wifi.open()
  Component.onDestruction: Wifi.close()

  Timer {
    interval: root.theme.applet.poll
    running: true
    repeat: true
    onTriggered: Wifi.poll()
  }

  // ------------------------------------------------------------ header: searching…
  headerContent: Searching {
    visible: root.on
    active: Wifi.searching
    onClicked: Wifi.search()
  }

  // ------------------------------------------------------------ empty / off
  Label {
    visible: !root.on && !(root.wired && !Wifi.card) || root.on && root.knownRows.length + root.sections.available.length + (root.current ? 1 : 0) === 0
    text: !Wifi.usable ? "no Wi-Fi" : !Wifi.card ? "not connected" : !root.on ? "Wi-Fi is off"
        : Wifi.searching ? "searching…" : "no networks"
    font.pixelSize: root.theme.applet.secondarySize
    color: root.on ? root.theme.color.fgSubtle : root.theme.color.off
  }

  // ------------------------------------------------------------ headline: the connected one
  ConnectionHeadline {
    visible: Model.headlineShown(root.on, root.current)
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
        readonly property var st: Rows.itemState(network, root.uiOf(network.ssid))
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
                 : entry.st.away ? root.theme.color.border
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
