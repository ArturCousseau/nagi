import QtQuick
import qs
import qs.components

// The selection layer's bar: region / window / screen · capture / record · audio (the system's), mic
// and camera (record only) · freeze · delay. Each chip is a click; its key is in CaptureWindow.
// layout.capture akane (44e): no fill on the chosen chips, the stamp after their name, dividers the
// bar's height in color.line (ModeChip, BarDivider); capture.barInsetX more at the sides.
Rectangle {
  width: row.width + 2 * (Theme.capture.barPadding + Theme.capture.barInsetX)
  height: Theme.capture.chipHeight + 2 * Theme.capture.barPadding
  color: Theme.color.bgAlt
  radius: Theme.radius.panel

  SurfaceBorder {}

  // clicks on the bar stay here
  MouseArea { anchors.fill: parent; hoverEnabled: true }

  Row {
    id: row
    x: Theme.capture.barPadding + Theme.capture.barInsetX
    y: Theme.capture.barPadding
    height: Theme.capture.chipHeight
    spacing: Theme.capture.barGap

    ModeChip { icon: "region"; text: "Region"; selected: Capture.mode === "region"; onClicked: Capture.setMode("region") }
    ModeChip { icon: "window"; text: "Window"; selected: Capture.mode === "window"; onClicked: Capture.setMode("window") }
    ModeChip { icon: "monitor"; text: "Screen"; selected: Capture.mode === "screen"; onClicked: Capture.setMode("screen") }

    BarDivider {}

    ModeChip { icon: "camera"; text: "Capture"; selected: !Capture.record; onClicked: Capture.setRecord(false) }
    ModeChip { icon: "record"; text: "Record"; selected: Capture.record; onClicked: Capture.setRecord(true) }

    BarDivider {}

    ModeChip {
      icon: "volume"
      text: "audio"
      available: Capture.record
      mark: true
      marked: Capture.record && Capture.audio
      onClicked: Capture.toggleAudio()
    }

    // with no microphone it says so, in its own name
    ModeChip {
      icon: Capture.micAvailable ? "mic" : "mic-off"
      text: Capture.micAvailable ? "mic" : "no mic"
      available: Capture.record && Capture.micAvailable
      mark: Capture.micAvailable
      marked: available && Capture.mic
      onClicked: Capture.toggleMic()
    }

    ModeChip {
      icon: "webcam"
      text: "camera"
      available: Capture.record
      mark: true
      marked: Capture.record && Capture.camera
      onClicked: Capture.toggleCamera()
    }

    BarDivider {}

    ModeChip {
      icon: "image"
      text: "freeze"
      // a recording and a delay are of the live screen
      available: !Capture.record && Capture.delay === 0
      mark: true
      marked: available && Capture.freeze
      onClicked: Capture.toggleFreeze()
    }

    BarDivider {}

    ModeChip { icon: "timer"; text: Capture.delay + " s"; numeric: true; onClicked: Capture.cycleDelay() }
  }
}
