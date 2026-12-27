pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Networking
import qs
import "../js/wifi.js" as Model

// The one Wi-Fi model (47a): the bar's Wi-Fi panel and Settings › Network draw from it.
//   live:  the radio, the current network (name, signal, security), the cable and the captive portal are
//          Quickshell.Networking's (NetworkManager over D-Bus, what the bar's icon uses): there when
//          the panel opens, no process, and a network that drops goes at once
//   list:  `nagi wifi list --json`, the other networks and the current one's IP: the last answer stays
//          in memory, so a panel opens on it. It never says which network is current (Model.merge)
//   open() (a view shows up): the list NetworkManager has (--no-rescan), then a --rescan that
//          completes it in place (`searching`); poll(): the first again, or, with the last search
//          older than applet.scan seconds, a search without a word; refresh(): after a change
//   act()  the actions, one after another; `ui` (ssid → { busy, error }) is how each one stands
// Nested with the fake system: the live part is the fake's state.json, never the real network.
Singleton {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  // ---- live
  readonly property string _fakeDir: Quickshell.env("NAGI_NESTED") === "1" ? Quickshell.env("NAGI_FAKE_SYSTEM") || "" : ""
  property var _fake: null
  readonly property var _devices: root._fakeDir === "" && Networking.devices ? Networking.devices.values : []
  readonly property var _network: {
    for (const d of root._devices) {
      const n = d.type === DeviceType.Wifi && d.networks ? d.networks.values.find(n => n.connected) : null
      if (n) return n
    }
    return null
  }
  // NetworkManager answers
  readonly property bool usable: root._fakeDir !== "" ? root._fake !== null : Networking.backend !== NetworkBackendType.None
  // there is a Wi-Fi card: NetworkManager calls the radio on without one too
  readonly property bool card: root._fake ? root._fake.card : root._devices.some(d => d.type === DeviceType.Wifi)
  readonly property bool on: root.usable && root.card && (root._fake ? root._fake.on : Networking.wifiEnabled)
  readonly property bool wired: root._fake ? root._fake.wired : root._devices.some(d => d.type === DeviceType.Wired && d.connected)
  readonly property bool portal: root._fake ? root._fake.portal : Networking.connectivity === NetworkConnectivity.Portal
  // the network connected now, { ssid, signal, security, known }, or null
  readonly property var current: !root.on ? null
    : root._fake ? root._fake.current
    : root._network ? { ssid: root._network.name, signal: Math.round(root._network.signalStrength * 100),
                        security: root._security(root._network.security), known: root._network.known }
    : null
  readonly property string ssid: root.current ? root.current.ssid : ""

  // ---- the list
  property var _list: []
  readonly property var networks: root.on ? Model.merge(root._list, root.current, root.portal) : []
  readonly property bool searching: root.on && (root._scan || listProc.running && listProc.rescan && !listProc.quiet)
  property bool _again: false       // a list is wanted when the one running ends
  property bool _scan: false        // and a search after it
  property double _scanned: 0       // when the last search ended (ms)
  property int _views: 0

  // ---- the actions
  property var ui: ({})             // ssid → { busy: "connect" | "disconnect" | "forget", error: nmcli's words }
  property var _jobs: []

  // as nmcli writes it
  function _security(s) {
    switch (s) {
    case WifiSecurityType.Sae: case WifiSecurityType.Owe: return "WPA3"
    case WifiSecurityType.Wpa3SuiteB192: return "WPA3 802.1X"
    case WifiSecurityType.Wpa2Psk: return "WPA2"
    case WifiSecurityType.Wpa2Eap: return "WPA2 802.1X"
    case WifiSecurityType.WpaPsk: return "WPA1"
    case WifiSecurityType.WpaEap: return "WPA1 802.1X"
    case WifiSecurityType.StaticWep: case WifiSecurityType.DynamicWep: case WifiSecurityType.Leap: return "WEP"
    }
    return ""
  }

  // a view shows up / goes: old errors go, the list is read now and then searched for
  function open() {
    root._views++
    const u = {}
    for (const k in root.ui) if (root.ui[k].busy) u[k] = root.ui[k]
    root.ui = u
    root.search()
  }

  function close() {
    root._views--
  }

  // the list NetworkManager has at once, then the search completes it in place
  function search() {
    if (!root.on) return
    if (listProc.running && listProc.rescan) {
      listProc.quiet = false
      return
    }
    root._scan = true
    if (!listProc.running) root._run(false, false)
  }

  function refresh() {
    if (!root.on) return
    if (listProc.running) root._again = true
    else root._run(false, false)
  }

  function poll() {
    if (!root.on || listProc.running) return
    const old = Date.now() - root._scanned > Theme.applet.scan * 1000
    root._run(old, old)
  }

  function _run(rescan, quiet) {
    listProc.rescan = rescan
    listProc.quiet = quiet
    listProc.command = [root.nagi, "wifi", "list", rescan ? "--rescan" : "--no-rescan", "--json"]
    listProc.running = true
  }

  // args: a `nagi` line; ssid / busy: whose row shows it ("" for none); password: on the
  // process's stdin, never in an argument or a log; then(code): afterwards
  function act(args, ssid, busy, password, then) {
    if (ssid) root._setUi(ssid, { busy: busy })
    root._jobs = root._jobs.concat([{ args: args, ssid: ssid || "", password: password || "", then: then || null }])
    if (!actProc.running) root._next()
  }

  function clearUi(ssid) {
    if (root.ui[ssid] && !root.ui[ssid].busy) root._setUi(ssid, null)
  }

  function _setUi(ssid, v) {
    const u = Object.assign({}, root.ui)
    if (v) u[ssid] = v
    else delete u[ssid]
    root.ui = u
  }

  function _next() {
    if (root._jobs.length === 0) return
    actProc.stdinEnabled = root._jobs[0].password !== ""
    actProc.command = [root.nagi].concat(root._jobs[0].args)
    actProc.running = true
  }

  // another network (or none): the address the list has is the old one's
  onSsidChanged: {
    root._list = Model.withoutAddress(root._list)
    if (root._views > 0) root.refresh()
  }
  onOnChanged: {
    if (!root.on) {
      root._list = []       // what is in range is not known after the radio was off
      root._again = root._scan = false
    } else if (root._views > 0) root.search()
  }

  Process {
    id: listProc
    property bool rescan: false
    property bool quiet: false
    stdout: StdioCollector { id: listOut }
    stderr: StdioCollector { id: listErr }
    onExited: code => {
      let list = null
      try { list = JSON.parse(listOut.text) } catch (e) {}
      if (code === 0 && Array.isArray(list)) { if (root.on) root._list = list }
      else if (root.on) console.warn("wifi: `nagi wifi list` failed (" + code + "): " + listErr.text.trim())
      if (listProc.rescan) root._scanned = Date.now()
      Qt.callLater(root._after)
    }
  }

  function _after() {
    if (!root.on || listProc.running) return
    if (root._again) {
      root._again = false
      root._run(false, false)
    } else if (root._scan) {
      root._run(true, false)
      root._scan = false
    }
  }

  Process {
    id: actProc
    stdout: StdioCollector { id: actOut }
    stderr: StdioCollector { id: actErr }
    onStarted: {
      const job = root._jobs[0]
      if (job.password === "") return
      actProc.write(job.password + "\n")
      job.password = ""
      actProc.stdinEnabled = false
    }
    onExited: code => {
      const job = root._jobs[0]
      root._jobs = root._jobs.slice(1)
      console.info("wifi: nagi " + job.args.join(" ") + " → " + code)
      // "forget" of the current one is two commands: its row stays busy until the last
      if (job.ssid && !root._jobs.some(j => j.ssid === job.ssid)) root._setUi(job.ssid, code === 0 ? null : { error: (actErr.text || actOut.text).trim() || "Couldn't connect" })
      if (job.then) job.then(code)
      root.refresh()
      root._next()
    }
  }

  FileView {
    path: root._fakeDir === "" ? "" : root._fakeDir + "/state.json"
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoaded: {
      try { root._fake = Model.fakeLive(JSON.parse(text())) } catch (e) {}
    }
  }
}
