pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import Quickshell.Networking
import Quickshell.Services.UPower
import qs
import qs.services
import "../js/osdgroup.js" as Group

// What the OSD shows, and when. OsdWindow draws it.
// Two kinds of content:
//   value  icon + BlockMeter + number (font.display): volume, mic, brightness.
//          muted: grey icon and meter, "muted" instead of the number (output mute).
//   workspace  (a state without a mark) the workspace's label (kanji) in `frame`, its name
//          big in `label`, "Workspace 2, 3 windows" in `status`. Shown by `nagi osd workspace`
//          and, with settings.json osd.workspace on, when the focused workspace changes.
//   state  icon + label + status text + mark: a stamp-red square when on, an empty
//          square when off: mic mute, Caps Lock. Bluetooth: on with the stamp, off as
//          the canvas has it ("Bluetooth off", no mark). Wi-Fi: connected = the SSID
//          (elided) and "on"; radio off or disconnected = "Wi-Fi" and "off"; radio on,
//          not connected yet = "Wi-Fi" and "on". Ethernet doesn't show anything.
//          Caps Lock on is the only amber one. Do not disturb: bell-off + "on", bell + "off".
//          Airplane mode: "Airplane mode" + on/off + the mark. Keyboard layout: its name and
//          code ("BR"), no mark. Power profile: "Power profile" + Saver/Balanced/Performance.
//          Capture (bin/nagi, a capture copied without a file): camera, label, size, no mark.
// Shown on real changes (PipeWire volume/mute of the default output and input, the
// backlight, the Caps Lock LED, Wi-Fi power and connection, Bluetooth power, rfkill events,
// Hyprland's activelayout, the power profile) and by
// `nagi osd`. Do not disturb shows when `nagi notify dnd` changes it (Notifications
// doesn't call the OSD: the panel's switch shows the state already).
// Each show restarts the osd.timeout timer; the window fades out after it. One OSD at a time,
// in one place: a new one replaces what is on screen, whatever its type.
// One action, one OSD (44d2, js/osdgroup.js): airplane mode turns Wi-Fi and Bluetooth off or
// on too, and those changes come first; a real Wi-Fi or Bluetooth change waits osd.groupDelay
// (longer while the rfkill read is pending, Airplane.busy), an airplane change drops it, and
// radio changes for osd.groupWindow after an airplane change are part of it.
// Quiet: the first moments after startup (services settle) and a moment after the
// default device or adapter changes (its new volume isn't a change the user made).
// Not shown either: audio changes made in the audio panel (Audio.fromPanel), and Caps
// Lock unless settings.json osd.capsLock is on (CapsLock doesn't watch otherwise).
Singleton {
  id: root

  // ------------------------------------------------------------ content
  property string kind: "value"     // "value" | "state" | "workspace"
  property string source: ""        // volume, mic, brightness, mic-mute, caps, wifi, bluetooth
  property string icon: "volume"
  property real value: 0            // 0–1 (volume may go past 1 when boosted)
  property bool muted: false
  property string label: ""
  property string status: ""        // "on" / "off" / "muted"
  property bool on: false
  property bool warning: false
  property bool mark: true          // state: draw the on/off square
  property string frame: ""         // workspace: the label shown in the icon's frame

  property bool open: false
  // set by the window: true while anything of the card is on screen (fading included)
  property bool onScreen: false

  // snapMeter: the meter jumps to the new value (the OSD was hidden, or the meter now
  // shows something else); otherwise it animates from what it shows
  signal shown(bool snapMeter)

  readonly property var kinds: ["volume", "mute", "mic", "mic-mute", "brightness", "caps", "wifi", "bluetooth", "dnd", "airplane", "keyboard", "profile", "workspace"]

  function _show(next) {
    Group.drop(root._group)
    if (root._nested) console.info("osd: shown " + next.source)
    const snap = !root.onScreen || root.source !== next.source
    root.kind = next.kind
    root.source = next.source
    root.icon = next.icon
    root.value = next.value || 0
    root.muted = next.muted === true
    root.label = next.label || ""
    root.status = next.status || ""
    root.on = next.on === true
    root.warning = next.warning === true
    root.mark = next.mark !== false
    root.frame = next.frame || ""
    root.open = true
    hideTimer.restart()
    root.shown(snap)
  }

  // ---------------------------------------------------------- builders
  // value: undefined → the real state

  function volume(v, m) {
    const muted = m === undefined ? Audio.muted : m
    root._show({ kind: "value", source: "volume", icon: muted ? "volume-muted" : "volume",
                 value: v === undefined ? Audio.shown : v, muted: muted })
  }

  function mic(v) {
    root._show({ kind: "value", source: "mic", icon: Audio.sourceMuted ? "mic-off" : "mic",
                 value: v === undefined ? Audio.sourceVolume : v, muted: Audio.sourceMuted })
  }

  function micMute(m) {
    const muted = m === undefined ? Audio.sourceMuted : m
    root._show({ kind: "state", source: "mic-mute", icon: muted ? "mic-off" : "mic",
                 label: "Microphone", on: !muted, status: muted ? "muted" : "on" })
  }

  function brightness(v) {
    root._show({ kind: "value", source: "brightness", icon: "brightness",
                 value: v === undefined ? Brightness.value : v })
  }

  function caps(on) {
    const v = on === undefined ? CapsLock.on : on
    root._show({ kind: "state", source: "caps", icon: "capslock", label: "Caps Lock",
                 on: v, status: v ? "on" : "off", warning: v })
  }

  function dnd(on) {
    const v = on === undefined ? Notifications.dnd : on
    root._show({ kind: "state", source: "dnd", icon: v ? "bell-off" : "bell", label: "Do not disturb",
                 on: v, status: v ? "on" : "off" })
  }

  // on undefined: the real state (connected → the SSID; radio on, not connected yet →
  // "Wi-Fi" on; else "Wi-Fi" off). on given (`nagi osd wifi on|off`): "Wi-Fi" on|off.
  function wifi(on) {
    const real = on === undefined
    const ssid = real ? root._ssid : ""
    const v = real ? (ssid !== "" || (root._wifiOn && !root._wifiDropped)) : on
    root._show({ kind: "state", source: "wifi", icon: v ? "wifi" : "wifi-off",
                 label: ssid !== "" ? ssid : "Wi-Fi", on: v, status: v ? "on" : "off" })
  }

  function bluetooth(on) {
    const v = on === undefined ? root._btOn : on
    root._show({ kind: "state", source: "bluetooth", icon: v ? "bluetooth" : "bluetooth-off",
                 label: v ? "Bluetooth" : "Bluetooth off", on: v, status: v ? "on" : "", mark: v })
  }

  // Airplane mode (every radio blocked): "Airplane mode", on|off, the stamp or the empty square
  function airplane(on) {
    const v = on === undefined ? Airplane.on : on
    root._show({ kind: "state", source: "airplane", icon: "airplane", label: "Airplane mode",
                 on: v, status: v ? "on" : "off" })
  }

  // The keyboard layout: its name ("Portuguese (Brazil)") and its code ("BR"), no mark.
  // No argument: the real active layout.
  function keyboard(name, code) {
    const n = name === undefined ? root._kbName : name
    const c = code === undefined ? root._kbCode : code
    root._show({ kind: "state", source: "keyboard", icon: "keyboard", label: n || "Keyboard layout",
                 on: true, status: String(c || "").toUpperCase(), mark: false })
  }

  // The power profile: "Power profile" + Saver | Balanced | Performance, the stamp for any
  // (the chosen profile is the state, nothing here is "off"). p: "saver" | "balanced" |
  // "performance"; undefined: the real one.
  function profile(p) {
    const names = { saver: "Saver", balanced: "Balanced", performance: "Performance" }
    const key = p === undefined ? root._profileKey : p
    root._show({ kind: "state", source: "profile", icon: key === "saver" ? "leaf" : "gauge",
                 label: "Power profile", on: true, status: names[key] || "", mark: true })
  }

  // The focused workspace (id, name: undefined → the real one): its label, its name (or
  // "Workspace N") and how many windows it holds. `windows`: undefined → counted.
  function workspace(id, name, windows) {
    HyprlandState.sync()
    const fw = HyprlandState.focused
    const wid = id === undefined ? (fw ? fw.id : 0) : id
    const wname = name !== undefined ? name : id !== undefined ? String(id) : (fw ? fw.name : "")
    const n = windows !== undefined ? windows : Windows.onWorkspace(id !== undefined ? String(id) : Windows.currentTarget).length
    const named = wname !== "" && wname !== String(wid)
    const count = n === 0 ? "No windows" : n === 1 ? "1 window" : n + " windows"
    const number = wid >= 1 ? "Workspace " + wid : "Workspace"
    root._show({ kind: "workspace", source: "workspace", icon: "", frame: WorkspaceLabels.label(wid, wname),
                 label: named ? wname : number, status: named ? number + ", " + count : count,
                 on: true, mark: false })
  }

  // a capture that left no file (`nagi capture … --no-save`): camera, "Screenshot copied",
  // the size on the right, no mark (the canvas's "captura")
  function capture(label, detail) {
    root._show({ kind: "state", source: "capture", icon: "camera", label: label || "Screenshot copied",
                 on: true, status: detail || "", mark: false })
  }

  // `nagi osd <kind> [value] [label]`: value kinds take 0–100, state kinds on|off ("mute on"
  // = muted). No value: the real state. labelText (state kinds only, for tests) replaces
  // the label, e.g. a long name to check the elide. Returns "" or an error.
  function command(kind, arg, labelText) {
    const a = String(arg || "").trim().toLowerCase()
    const pct = () => {
      if (!/^\d+(\.\d+)?$/.test(a)) return NaN
      const n = parseFloat(a)
      return n >= 0 && n <= 100 ? n / 100 : NaN
    }
    const flag = () => a === "on" ? true : a === "off" ? false : null
    if (kind === "profile") {
      if (a !== "" && ["saver", "balanced", "performance"].indexOf(a) < 0) return "profile: value must be saver, balanced or performance"
      root.profile(a === "" ? undefined : a)
      return ""
    }
    if (kind === "keyboard") {
      // `nagi osd keyboard [code] [name]`: no code → the real layout
      root.keyboard(String(labelText || "") || undefined, a === "" ? undefined : a)
      return ""
    }
    const isValue = kind === "volume" || kind === "mic" || kind === "brightness"
    if (root.kinds.indexOf(kind) < 0) return "unknown osd type '" + kind + "' (" + root.kinds.join(", ") + ")"
    if (a !== "" && isValue && isNaN(pct())) return kind + ": value must be 0–100"
    if (kind === "workspace" && a !== "" && !/^\d+$/.test(a)) return "workspace: value must be a workspace number"
    if (a !== "" && !isValue && kind !== "workspace" && flag() === null) return kind + ": value must be on or off"
    const v = a === "" ? undefined : (isValue ? pct() : kind === "workspace" ? 0 : flag())
    const text = String(labelText || "")
    if (text !== "" && isValue) return kind + ": only state types take a label"
    if (kind === "workspace" && a === "" && text !== "") return "workspace: a name needs a workspace number"
    switch (kind) {
      case "volume": root.volume(v); break
      case "mute": root.volume(undefined, v); break
      case "mic": root.mic(v); break
      case "mic-mute": root.micMute(v); break
      case "brightness": root.brightness(v); break
      case "caps": root.caps(v); break
      case "wifi": root.wifi(v); break
      case "bluetooth": root.bluetooth(v); break
      case "dnd": root.dnd(v); break
      case "airplane": root.airplane(v); break
      case "workspace": root.workspace(a === "" ? undefined : parseInt(a), text !== "" ? text : undefined); return ""
    }
    if (text !== "") root.label = text
    return ""
  }

  Timer {
    id: hideTimer
    interval: Theme.osd.timeout
    onTriggered: root.open = false
  }

  // ------------------------------------------------------------ events

  readonly property bool _nested: Quickshell.env("NAGI_NESTED") === "1"

  // a real change (not `nagi osd`): shown now, held, or dropped (js/osdgroup.js); `show`
  // builds the OSD when it is shown, so a held change shows the state of that moment
  property var _group: Group.initial()
  property var _pending: null
  function _real(source, show) {
    const r = Group.onEvent(root._group, source, Date.now(),
                            { delay: Theme.osd.groupDelay, window: Theme.osd.groupWindow })
    if (r === Group.SHOW) show()
    else if (r === Group.HOLD) {
      root._pending = show
      if (!groupTimer.running) {
        groupTimer.waits = 0
        groupTimer.start()
      }
    }
  }
  Timer {
    id: groupTimer
    property int waits: 0
    interval: Theme.osd.groupDelay
    onTriggered: {
      // waits for the rfkill read a few times at most (a read that never ends)
      const r = Group.onTimer(root._group, Airplane.busy && waits < 4)
      if (r === Group.WAIT) {
        waits++
        restart()
      } else if (r !== "" && root._pending) {
        const show = root._pending
        root._pending = null
        show()
      }
    }
  }

  // nested only (`nagi osd event`): a real change as the radios would send it, to try the
  // grouping without touching the real Wi-Fi or Bluetooth. Returns "" or an error.
  function event(source, arg) {
    if (!root._nested) return "osd event: nested session only"
    const v = arg === "on" ? true : arg === "off" ? false : null
    if (v === null) return "osd event: value must be on or off"
    const builders = { wifi: () => root.wifi(v), bluetooth: () => root.bluetooth(v),
                       airplane: () => root.airplane(v), "airplane-radio": () => root.airplane(v),
                       volume: () => root.volume(v ? 0.6 : 0.3) }
    if (!builders[source]) return "osd event: type must be " + Object.keys(builders).join(", ")
    root._real(source, builders[source])
    return ""
  }

  property bool _armed: false
  Timer {
    running: true
    interval: 2000
    onTriggered: root._armed = true
  }

  property bool _quiet: false
  Timer {
    id: quietTimer
    interval: 500
    onTriggered: root._quiet = false
  }
  function _hush() {
    root._quiet = true
    quietTimer.restart()
  }
  function _live() {
    return root._armed && !root._quiet
  }

  readonly property var _sink: Audio.sink
  readonly property var _source: Audio.source
  readonly property bool _btPresent: BluetoothPower.present
  on_SinkChanged: _hush()
  on_SourceChanged: _hush()
  on_BtPresentChanged: _hush()

  // Audio.shown: the real volume, or the demo value (`nagi demoVolume`)
  // the node itself, not Audio.ready: when PipeWire ends, volume and mute change before it does
  readonly property real _volume: Audio.sink?.audio ? Audio.shown : -1
  readonly property bool _muted: Audio.muted
  readonly property real _micVolume: Audio.source?.audio ? Audio.sourceVolume : -1
  readonly property bool _micMuted: Audio.sourceMuted
  readonly property real _brightness: Brightness.ready ? Brightness.value : -1
  // only with osd.capsLock on: the lock screen also polls the LED (CapsLock.lockWatch)
  readonly property bool _caps: CapsLock.osdOn
  readonly property bool _wifiOn: Networking.wifiEnabled
  // the SSID of the connected Wi-Fi network, "" when none (or the radio is off)
  readonly property var _wifiDevice: (Networking.devices ? Networking.devices.values : [])
                                       .find(d => d.type === DeviceType.Wifi) ?? null
  readonly property string _ssid: {
    if (!root._wifiOn || root._wifiDevice === null) return ""
    const n = root._wifiDevice.networks.values.find(n => n.connected)
    return n ? n.name : ""
  }
  // a disconnect (SSID → "") with the radio still on shows "Wi-Fi off", not "on"
  property bool _wifiDropped: false
  readonly property bool _btOn: BluetoothPower.on

  // audio changes made in the open audio panel: the panel shows them already
  function _audioLive() {
    return _live() && !Audio.changedByPanel()
  }

  on_VolumeChanged: if (_audioLive() && _volume >= 0) volume()
  on_MutedChanged: if (_audioLive() && Audio.sink?.audio) volume()
  on_MicVolumeChanged: if (_audioLive() && _micVolume >= 0) mic()
  on_MicMutedChanged: if (_audioLive() && Audio.source?.audio) micMute()
  on_BrightnessChanged: if (_live() && _brightness >= 0) brightness()
  on_CapsChanged: if (_live()) caps()
  on_WifiOnChanged: {
    if (!_wifiOn) _wifiDropped = false
    if (_live()) _real("wifi", () => root.wifi())
  }
  on_SsidChanged: {
    _wifiDropped = _ssid === "" && _wifiOn
    if (_live()) _real("wifi", () => root.wifi())
  }
  // an adapter that comes already on, or goes, is not a switch being turned (as _hush, whichever comes first)
  property bool _btWas: false
  on_BtOnChanged: Qt.callLater(root._bluetoothChanged)
  function _bluetoothChanged() {
    if (_btOn === _btWas) return
    _btWas = _btOn
    if (_live()) _real("bluetooth", () => root.bluetooth())
  }

  // airplane mode: rfkill events (services/Airplane); the first read is never shown
  readonly property bool _airplane: Airplane.on
  // (44e: only airplane mode itself; the last radio turned off by hand shows that radio's OSD)
  on_AirplaneChanged: if (_live() && Airplane.known) _real(Airplane.action ? "airplane" : "airplane-radio", () => root.airplane())

  // power profile: power-profiles-daemon over D-Bus (Battery.profile). The profile read
  // at startup is never shown (the 2 s arming), and a daemon coming and going isn't a change.
  readonly property int _profile: Battery.profile
  readonly property string _profileKey: root._profile === PowerProfile.PowerSaver ? "saver"
    : root._profile === PowerProfile.Performance ? "performance" : "balanced"
  on_ProfileChanged: if (_live() && Battery.profilesAvailable) profile()

  // keyboard layout: Hyprland's activelayout event (once per keyboard: settled, then one read
  // of `hyprctl devices`); shown only when the main keyboard's layout really changed
  property string _kbName: ""
  property string _kbCode: ""
  Timer {
    id: kbSettle
    interval: 80
    onTriggered: kbRead.running = true
  }
  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name === "activelayout") kbSettle.restart()
      else if (event.name === "workspacev2" && Settings.get("osd", "workspace") === true) wsSettle.restart()
    }
  }
  // the focused workspace changed (osd.workspace on): the windows are counted once Windows
  // has heard of the move
  Timer {
    id: wsSettle
    interval: 60
    onTriggered: if (root._live()) root.workspace()
  }
  Process {
    id: kbRead
    running: true
    command: ["hyprctl", "-j", "devices"]
    stdout: StdioCollector {
      onStreamFinished: {
        try {
          const kbs = JSON.parse(text).keyboards || []
          const kb = kbs.find(k => k.main) || kbs[0]
          if (!kb) return
          const layouts = String(kb.layout || "").split(",").map(l => l.trim()).filter(l => l !== "")
          const code = layouts[kb.active_layout_index || 0] || layouts[0] || ""
          const name = String(kb.active_keymap || "")
          const changed = root._kbCode !== "" && (code !== root._kbCode || name !== root._kbName)
          root._kbCode = code
          root._kbName = name
          if (changed && root._live()) root.keyboard()
        } catch (e) {
          console.warn("osd: can't read hyprctl devices: " + e.message)
        }
      }
    }
  }
}
