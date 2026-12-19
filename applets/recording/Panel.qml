pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.services

// The recording panel, under the chip (the canvas's "clique no chip"), recording.panelWidth
// wide:
//   header  "Recording" 録 ("Paused" while paused), no switch, no footer
//   time    the time recorded (font.display, recording.timeSize) and the file's size
//           (textSmall, fgSubtle) on its baseline
//   line    what is recorded: "region 812 × 466 · with system audio" (textSmall, fgMuted)
//   buttons Stop and save (destructive) · Pause / Resume (gpu-screen-recorder only) ·
//           Discard (asks first: `nagi record confirm-discard`)
// Every button runs a `nagi record …` command; its output goes to the log. When the
// recording ends the chip hides and the panel closes with it.
AppletPanel {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"

  title: Recording.paused ? "Paused" : "Recording"
  kanji: "録"
  switchVisible: false
  footerVisible: false
  bodyWidth: root.theme.recording.panelWidth

  function run(args) {
    if (action.running) return
    console.info("recording: nagi " + args.join(" "))
    action.command = [root.nagi].concat(args)
    action.running = true
  }

  Process {
    id: action
    stdout: StdioCollector { id: actionOut }
    stderr: StdioCollector { id: actionErr }
    onExited: code => {
      const out = (actionOut.text + actionErr.text).trim()
      if (out !== "") console.info("recording: " + out.split("\n").join(" / "))
      if (code !== 0) console.warn("recording: `nagi " + action.command.slice(1).join(" ") + "` exited with " + code)
    }
  }

  // ------------------------------------------------------------ time
  // layout.headline stacked (Akane, 44e): the time as the other applets' main number (ValueText,
  // recording.timeSize 36, its gradient; paused: the muted one), the size at the right on its
  // baseline. inline (Shizuka): the time and the size side by side, as before.
  readonly property bool stacked: root.theme.layout.headline === "stacked"

  Row {
    visible: !root.stacked
    spacing: root.theme.recording.timeGap

    Label {
      id: time
      text: Recording.elapsedText
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
      font.pixelSize: root.theme.recording.timeSize
      color: Recording.paused ? root.theme.color.fgSubtle : root.theme.color.fg
    }

    Label {
      anchors.baseline: time.baseline
      visible: text !== ""
      text: Recording.size
      font.pixelSize: root.theme.size.textSmall
      color: root.theme.color.fgSubtle
    }
  }

  Item {
    visible: root.stacked
    width: root.contentWidth
    height: bigTime.height

    ValueText {
      id: bigTime
      pixelSize: root.theme.recording.timeSize
      text: Recording.elapsedText
      topColor: Recording.paused ? root.theme.color.valueMutedTop : root.theme.color.valueTop
      bottomColor: Recording.paused ? root.theme.color.valueMutedBottom : root.theme.color.valueBottom
    }

    Label {
      anchors.right: parent.right
      anchors.baseline: bigTime.baseline
      visible: text !== ""
      text: Recording.size
      font.pixelSize: root.theme.size.textSmall
      color: root.theme.color.fgSubtle
    }
  }

  Label {
    width: root.contentWidth
    elide: Text.ElideRight
    text: Recording.summary
    font.pixelSize: root.theme.size.textSmall
    color: root.theme.color.fgMuted
  }

  // ------------------------------------------------------------ actions
  // Akane: a little more room over the buttons, as the canvas
  Item { visible: root.stacked; width: 1; height: root.theme.space.xs }

  Row {
    spacing: root.theme.space.sm

    Button {
      text: "Stop and save"
      variant: "destructive"
      onClicked: root.run(["record", "stop"])
    }

    Button {
      visible: Recording.canPause
      text: Recording.paused ? "Resume" : "Pause"
      onClicked: root.run(["record", Recording.paused ? "resume" : "pause"])
    }

    Button {
      text: "Discard"
      onClicked: root.run(["record", "confirm-discard"])
    }
  }
}
