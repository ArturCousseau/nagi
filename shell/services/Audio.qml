pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Pipewire
import "js/audio.js" as A

// Default sink volume, plus a demo override used by `nagi demoVolume`:
// the meter shows the demo value until the next real volume change or scroll.
// Also the lists of outputs (sinks) and inputs (sources), the default of each, and
// short names from the active port ("Speakers", "Internal Microphone").
Singleton {
  id: root

  readonly property PwNode sink: Pipewire.defaultAudioSink
  readonly property bool ready: sink !== null && sink.audio !== null
  // the four reads follow the node itself, never `ready` / `sourceReady`: when PipeWire ends,
  // they can run with the node already null and those two not updated yet
  readonly property real volume: sink?.audio?.volume ?? 0
  readonly property bool muted: sink?.audio?.muted ?? false
  readonly property PwNode source: Pipewire.defaultAudioSource
  readonly property bool sourceReady: source !== null && source.audio !== null
  readonly property real sourceVolume: source?.audio?.volume ?? 0
  readonly property bool sourceMuted: source?.audio?.muted ?? false

  // Changes made from the audio panel: the panel shows them, so the OSD doesn't.
  // The panel calls fromPanel() right before a set; PipeWire answers within a few
  // tens of ms, so changes inside panelWindow ms count as the panel's.
  readonly property int panelWindow: 400
  property real _panelUntil: 0
  function fromPanel() {
    _panelUntil = Date.now() + panelWindow
  }
  function changedByPanel() {
    return Date.now() < _panelUntil
  }

  property bool demoActive: false
  property real demoValue: 0

  // what the meter and the number show (0–1, may exceed 1 when boosted)
  readonly property real shown: demoActive ? demoValue : volume

  function demo(fraction) {
    demoValue = Math.max(0, Math.min(1, fraction))
    demoActive = true
  }

  // step in fractions of 1 (0.05 = 5 %), snapped to the step and clamped to 0–100 %
  function step(delta) {
    demoActive = false
    if (!ready) return
    const next = Math.round((volume + delta) / Math.abs(delta)) * Math.abs(delta)
    sink.audio.volume = Math.max(0, Math.min(1, next))
  }

  // absolute volume (0–1), snapped to `snap` (a fraction, 0.05 = 5 %)
  function setVolume(fraction, snap) {
    demoActive = false
    if (!ready) return
    const s = snap > 0 ? snap : 0.01
    sink.audio.volume = Math.max(0, Math.min(1, Math.round(fraction / s) * s))
  }

  // default input: absolute volume on the `snap` grid, and steps (like step())
  function setSourceVolume(fraction, snap) {
    if (!sourceReady) return
    const s = snap > 0 ? snap : 0.01
    source.audio.volume = Math.max(0, Math.min(1, Math.round(fraction / s) * s))
  }

  function stepSource(delta) {
    if (!sourceReady) return
    const next = Math.round((sourceVolume + delta) / Math.abs(delta)) * Math.abs(delta)
    source.audio.volume = Math.max(0, Math.min(1, next))
  }

  function setMuted(value) {
    if (ready) sink.audio.muted = value
  }

  // hardware outputs / inputs (no streams), sorted by name
  readonly property var sinks: Pipewire.nodes.values
    .filter(n => n.isSink && !n.isStream && n.audio !== null)
    .sort((a, b) => root.nodeName(a).localeCompare(root.nodeName(b)))
  readonly property var sources: Pipewire.nodes.values
    .filter(n => !n.isSink && !n.isStream && n.audio !== null)
    .sort((a, b) => root.nodeName(a).localeCompare(root.nodeName(b)))

  // node id → description of its device's active port, from pw-dump (see ports)
  property var portNames: ({})

  // the most descriptive name there is (js/audio.js): the device's, the screen's, or the
  // active port and the codec
  function nodeName(node) {
    if (!node) return ""
    return A.deviceName({ name: node.name, description: node.description, nickname: node.nickname }, root.portNames[node.id] || "")
  }

  function setDefaultSink(node) {
    if (!node) return
    console.info("audio: default output → " + root.nodeName(node) + " (" + node.name + ")")
    Pipewire.preferredDefaultAudioSink = node
  }

  function setDefaultSource(node) {
    if (!node) return
    console.info("audio: default input → " + root.nodeName(node) + " (" + node.name + ")")
    Pipewire.preferredDefaultAudioSource = node
  }

  function setNodeMuted(node, value) {
    if (!node || !node.audio) return
    console.info("audio: " + root.nodeName(node) + (value ? " muted" : " unmuted"))
    node.audio.muted = value
  }

  // ------------------------------------------------------------ port names
  // PwNode doesn't expose the device's Route params, so read them with pw-dump: for
  // each Audio/Sink|Source node, the active Route of its device (device.id) whose
  // `device` matches the node's card.profile.device. Re-read when the node list
  // changes and when a panel asks (refreshPorts). No pw-dump → plain descriptions.
  function refreshPorts() {
    if (!ports.running) ports.running = true
  }

  readonly property int nodeCount: sinks.length + sources.length
  onNodeCountChanged: refreshPorts()

  Process {
    id: ports
    command: ["pw-dump"]
    stdout: StdioCollector { id: portsOut }
    onExited: code => {
      if (code !== 0) return
      try {
        const objs = JSON.parse(portsOut.text)
        const routes = {}
        for (const o of objs) {
          const r = o.info && o.info.params && o.info.params.Route
          if (o.type === "PipeWire:Interface:Device" && Array.isArray(r)) routes[o.id] = r
        }
        const names = {}
        for (const o of objs) {
          const p = o.info && o.info.props
          if (!p || !/^Audio\/(Sink|Source)$/.test(p["media.class"] || "")) continue
          const list = routes[p["device.id"]] || []
          const route = list.find(x => x.device === p["card.profile.device"])
          if (route && route.description) names[o.id] = route.description
        }
        root.portNames = names
      } catch (e) {
        console.warn("audio: can't read port names from pw-dump: " + e.message)
      }
    }
  }

  onVolumeChanged: demoActive = false

  // bound nodes: volume/mute of the default output and of every input (per-mic mute)
  PwObjectTracker {
    objects: (root.sink ? [root.sink] : []).concat(root.source ? [root.source] : []).concat(root.sources)
  }
}
