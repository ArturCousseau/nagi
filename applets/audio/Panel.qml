pragma ComponentBehavior: Bound
import QtQuick
import qs.components
import qs.services

// Audio panel (35b: the panels' one grammar).
//   header: "Audio" 音, the switch = output on (unmuted) / off (muted); no number on top
//   sections "output" and "input" (a divider between them), the same shape: the level
//           (VolumeRow: the number in font.display applet.valueSize + the blocks at
//           applet.blockSize; click/drag on block k fills up to k, on the settings.step grid,
//           so the last block is 100; scroll ±settings.step %, default 5), then the devices
//           (PanelItem): the default one with the stamp; a click makes another the default.
//   input:  the default mic's item has a small switch (applet.switchSmall*) that mutes it;
//           a muted mic greys its level.
//   names:  Audio.nodeName (services/js/audio.js): "Speakers · ALC256",
//           "LG ULTRAWIDE · HDMI", a Bluetooth or USB device's own name; elided.
//   off (the output muted): the whole panel cools to grey: title off, both levels
//           offMuted / offDim, names off, stamps hollow.
//   footer: "Sound settings" (`nagi settings open sound`)
// layout.headline stacked (Akane): each section's label moves to the number's right (the
// VolumeRow's caption); the input's headline is the smaller one.
// settings.simulate: { "muted": true, "volume": 0.64 } (the widget's) draws that state here
// too; clicks then only log.
AppletPanel {
  id: root

  readonly property real step: (settings.step || 5) / 100
  readonly property var simulate: settings.simulate || null
  readonly property bool muted: simulate ? simulate.muted === true : Audio.muted

  dimmed: muted

  title: "Audio"
  kanji: "音"
  switchChecked: (simulate !== null || Audio.ready) && !muted
  onSwitchToggled: {
    if (simulate) return console.info("audio: mute " + (muted ? "off" : "on") + " (simulated: not run)")
    Audio.fromPanel()
    Audio.setMuted(!Audio.muted)
  }
  settingsLabel: "Sound settings"
  settingsPage: "sound"

  Repeater {
    model: [
      { label: "output", input: false },
      { label: "input", input: true }
    ]

    PanelSection {
      id: section
      required property var modelData
      readonly property bool input: modelData.input
      readonly property var nodes: input ? Audio.sources : Audio.sinks
      // the level greys with the panel, and the input's with its default mic's mute
      readonly property bool levelMuted: root.muted || (input && Audio.sourceMuted)

      visible: nodes.length > 0
      label: modelData.label
      labelInHeadline: true
      dimmed: root.muted
      divider: input && Audio.sinks.length > 0

      VolumeRow {
        id: level
        visible: section.input ? Audio.sourceReady : (root.simulate !== null || Audio.ready)
        value: section.input ? Audio.sourceVolume
             : root.simulate && root.simulate.volume !== undefined ? Number(root.simulate.volume) : Audio.volume
        muted: section.levelMuted
        // layout.headline stacked: the section's label beside the number; the input smaller
        caption: section.label
        captionColor: root.muted ? root.theme.color.offMuted : root.theme.color.off
        secondary: section.input
        interactive: root.simulate === null
        onSetRequested: fraction => {
          Audio.fromPanel()
          const grid = level.fine ? 0 : root.step   // 0: 1 %
          if (section.input) Audio.setSourceVolume(fraction, grid)
          else Audio.setVolume(fraction, grid)
        }
        onStepRequested: direction => {
          Audio.fromPanel()
          if (section.input) Audio.stepSource(direction * root.step)
          else Audio.step(direction * root.step)
        }
      }

      Repeater {
        model: section.nodes

        PanelItem {
          id: item
          required property var modelData
          readonly property var node: modelData
          readonly property var defaultNode: section.input ? Audio.source : Audio.sink
          readonly property bool current: defaultNode !== null && node.id === defaultNode.id
          readonly property bool nodeMuted: node.audio !== null && node.audio.muted

          text: Audio.nodeName(node)
          chosen: current
          dimmed: root.muted
          clickable: !current && root.simulate === null
          onClicked: {
            if (section.input) Audio.setDefaultSource(item.node)
            else Audio.setDefaultSink(item.node)
          }

          // the default mic's own mute
          PixelSwitch {
            visible: section.input && item.current
            applet: true
            small: true
            checked: !item.nodeMuted
            onToggled: {
              if (root.simulate) return console.info("audio: mic mute (simulated: not run)")
              Audio.fromPanel()
              Audio.setNodeMuted(item.node, !item.nodeMuted)
            }
          }
        }
      }
    }
  }

  Component.onCompleted: Audio.refreshPorts()
}
