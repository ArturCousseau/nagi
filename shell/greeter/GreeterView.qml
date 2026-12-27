import QtQuick
import Quickshell
import qs
import qs.components
import qs.greeter

// The form, as the canvas has it (layout.greeter plain; akane, 44f: 凪 top left and the time
// and date centred on top, the people, field and session centred on the screen, inside the
// picture's sun; "Keyboard BR" and the buttons as before):
//   top left      凪, the time, the date
//   left          the people, the password field (centred on the screen's height), the
//                 session; greeter.userOffset / sessionOffset from the field's centre
//   bottom left   the keyboard layout
//   bottom right  Suspend, Restart, Shut down
// Tab / Shift+Tab: people → password → session → actions. Esc closes the session list,
// leaves a check that hangs, else clears the password; in the demo, Esc leaves (the list
// and the confirmation still close first). The demo's band is GreeterWindow's.
FocusScope {
  id: root

  readonly property var locale: Qt.locale("en_US")
  readonly property real dpr: Window.window && Window.window.screen ? Window.window.screen.devicePixelRatio : 1
  function px(v) { return Math.round(v * dpr) / dpr }

  // another screen has the keyboard: the field shows its dots (GreeterField.mirror)
  property bool mirror: false
  property bool listed: false
  readonly property bool covered: listed || Greeter.confirm !== ""
  readonly property bool akane: Theme.layout.greeter === "akane"
  readonly property real fieldHeight: akane ? Theme.greeter.fieldHeight : Theme.lock.fieldHeight
  readonly property real fieldTop: px((height - fieldHeight) / 2)
  readonly property real fieldCentre: fieldTop + fieldHeight / 2
  // the form's left edge (akane: the field centred; the people and the session centred too)
  readonly property real formX: akane ? px((width - field.width) / 2) : Theme.lock.marginX

  focus: true
  Component.onCompleted: field.takeFocus()

  Keys.onEscapePressed: {
    if (Greeter.demo) Greeter.leaveDemo("Esc")
    else if (Greeter.phase === "authenticating") Greeter.cancel()
    else if (field.hasText) field.clear()
    field.takeFocus()
  }

  // the demo's way out: the focus moving is a key pressed
  Connections {
    target: root.Window.window
    function onActiveFocusItemChanged() { Greeter.touch() }
  }

  PointerGate {
    id: hoverGate
    frame: root
  }

  SystemClock {
    id: clock
    precision: SystemClock.Minutes
  }

  // ------------------------------------------------------------ 凪 time date
  Label {
    id: mark
    x: Theme.lock.cornerMargin
    // akane: centred on the time's height
    y: root.akane ? Math.round(bigTime.y + (bigTime.height - height) / 2) : Theme.greeter.headerBaseline - baselineOffset
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: Theme.greeter.markSize
    text: "凪"
  }

  Label {
    id: time
    visible: !root.akane
    anchors.left: mark.right
    anchors.leftMargin: Theme.greeter.itemGap
    anchors.baseline: mark.baseline
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: Theme.greeter.timeSize
    color: Theme.color.fgMuted
    text: clock.date.toLocaleString(root.locale, Greeter.timeFormat)
  }

  Label {
    visible: !root.akane
    anchors.left: time.right
    anchors.leftMargin: Theme.greeter.itemGap
    anchors.baseline: mark.baseline
    font.pixelSize: Theme.size.textSmall
    color: Theme.color.fgSubtle
    text: clock.date.toLocaleString(root.locale, "ddd d MMM")
  }

  // akane: the time big (ValueText, the theme's gradient) and the date, centred on top
  Item {
    id: header
    visible: root.akane
    x: root.px((root.width - width) / 2)
    width: bigTime.width + Theme.greeter.itemGap + bigDate.width
    height: bigTime.height

    ValueText {
      id: bigTime
      y: root.px(Theme.greeter.headerBaseline - baselineOffset)
      pixelSize: Theme.greeter.timeSize
      text: clock.date.toLocaleString(root.locale, Greeter.timeFormat)
    }

    Label {
      id: bigDate
      x: bigTime.width + Theme.greeter.itemGap
      anchors.baseline: bigTime.baseline
      font.family: Theme.font.display
      font.weight: Theme.font.displayWeight
      font.pixelSize: Theme.greeter.dateSize
      color: Theme.color.fgStrong
      text: clock.date.toLocaleString(root.locale, "ddd d MMM")
    }
  }

  // ------------------------------------------------------------ the form
  Item {
    id: form
    anchors.fill: parent
    enabled: !root.covered && !Greeter.leaving
    opacity: Greeter.leaving ? 0 : 1
    Behavior on opacity {
      enabled: Theme.motion.enabled
      NumberAnimation { duration: Theme.greeter.successFade }
    }

    GreeterUsers {
      x: root.akane ? root.px((root.width - width) / 2) : Theme.lock.marginX
      y: root.px(root.fieldCentre - Theme.greeter.userOffset - height / 2)
      gate: hoverGate
      onAccepted: field.takeFocus()
      onChosen: field.takeFocus()
    }

    GreeterField {
      id: field
      x: root.formX
      y: root.fieldTop
      focus: true
      mirror: root.mirror
    }

    GreeterSession {
      id: session
      x: root.akane ? root.px((root.width - width) / 2) : Theme.lock.marginX
      // pushed down when PAM has a lot to say
      y: root.px(Math.max(root.fieldCentre + Theme.greeter.sessionOffset - height / 2,
                          field.y + field.linesEnd + Theme.space.md))
      gate: hoverGate
      listed: root.listed
      onOpen: root.listed = true
    }

    // the demo's stand-in for the session starting
    Column {
      x: root.formX
      y: session.y + session.height + Theme.space.xl
      spacing: Theme.space.md
      visible: Greeter.launched !== ""

      Label {
        font.pixelSize: Theme.size.textSmall
        color: Theme.color.fgMuted
        text: "Demo: " + Greeter.launched + " would start now"
      }

      GreeterButton {
        text: "Start over"
        gate: hoverGate
        onClicked: {
          Greeter.startOver()
          field.takeFocus()
        }
      }
    }

    // -------------------------------------------------------- bottom
    // akane: "Keyboard BR", the layout in the display font (the same words, drawn with capitals)
    Row {
      x: Theme.lock.cornerMargin
      y: root.px(root.height - Theme.greeter.keyboardBottom - height / 2)
      spacing: root.akane ? Theme.space.sm : Theme.space.xs

      Label {
        anchors.baseline: layoutName.baseline
        font.pixelSize: root.akane ? Theme.greeter.keyboardSize : Theme.size.textSmall
        color: Theme.color.fgSubtle
        text: root.akane ? "Keyboard" : "keyboard"
      }

      Label {
        id: layoutName
        font.family: root.akane ? Theme.font.display : Theme.font.text
        font.pixelSize: root.akane ? Theme.greeter.keyboardSize : Theme.size.textSmall
        color: root.akane ? Theme.color.fgStrong : Theme.color.fgMuted
        text: root.akane ? (Greeter.layout || "?").toUpperCase() : (Greeter.layout || "?").toLowerCase()
      }
    }

    // the demo: a power button says so instead of acting
    Label {
      visible: Greeter.demoNotice !== ""
      x: root.px(actions.x + actions.width - width)
      y: root.px(actions.y - Theme.space.md - height)
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.fgMuted
      text: Greeter.demoNotice
    }

    Row {
      id: actions
      x: root.px(root.width - Theme.lock.cornerMargin - width)
      y: root.px(root.height - Theme.greeter.actionsBottom - height)
      spacing: Theme.greeter.buttonGap

      GreeterButton { text: "Suspend"; gate: hoverGate; onClicked: Greeter.power("suspend") }
      GreeterButton { text: "Restart"; gate: hoverGate; onClicked: Greeter.power("reboot") }
      GreeterButton { text: "Shut down"; gate: hoverGate; onClicked: Greeter.power("poweroff") }
    }
  }

  Loader {
    anchors.fill: parent
    active: root.listed
    focus: active

    sourceComponent: GreeterSessionList {
      gate: hoverGate
      cardX: root.akane ? root.px((root.width - cardWidth) / 2) : Theme.lock.marginX
      cardY: root.px(session.y + session.height + Theme.space.sm)
      onDone: {
        root.listed = false
        session.forceActiveFocus()
      }
    }
  }

  // Restart and Shut down ask first
  Loader {
    anchors.fill: parent
    active: Greeter.confirm !== ""
    focus: active

    sourceComponent: GreeterConfirm {}

    onActiveChanged: if (!active) field.takeFocus()
  }
}
