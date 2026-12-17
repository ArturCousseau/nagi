import QtQuick
import Quickshell
import qs
import qs.components
import qs.greeter

// The form, as the canvas has it:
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
  readonly property real fieldTop: px((height - Theme.lock.fieldHeight) / 2)
  readonly property real fieldCentre: fieldTop + Theme.lock.fieldHeight / 2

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
    y: Theme.greeter.headerBaseline - baselineOffset
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: Theme.greeter.markSize
    text: "凪"
  }

  Label {
    id: time
    anchors.left: mark.right
    anchors.leftMargin: Theme.greeter.itemGap
    anchors.baseline: mark.baseline
    font.family: Theme.font.display
    font.weight: Theme.font.displayWeight
    font.pixelSize: Theme.greeter.timeSize
    color: Theme.color.fgMuted
    text: clock.date.toLocaleString(root.locale, "HH:mm")
  }

  Label {
    anchors.left: time.right
    anchors.leftMargin: Theme.greeter.itemGap
    anchors.baseline: mark.baseline
    font.pixelSize: Theme.size.textSmall
    color: Theme.color.fgSubtle
    text: clock.date.toLocaleString(root.locale, "ddd d MMM")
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
      x: Theme.lock.marginX
      y: root.px(root.fieldCentre - Theme.greeter.userOffset - height / 2)
      gate: hoverGate
      onAccepted: field.takeFocus()
      onChosen: field.takeFocus()
    }

    GreeterField {
      id: field
      x: Theme.lock.marginX
      y: root.fieldTop
      focus: true
      mirror: root.mirror
    }

    GreeterSession {
      id: session
      x: Theme.lock.marginX
      // pushed down when PAM has a lot to say
      y: root.px(Math.max(root.fieldCentre + Theme.greeter.sessionOffset - height / 2,
                          field.y + field.linesEnd + Theme.space.md))
      gate: hoverGate
      listed: root.listed
      onOpen: root.listed = true
    }

    // the demo's stand-in for the session starting
    Column {
      x: Theme.lock.marginX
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
    Row {
      x: Theme.lock.cornerMargin
      y: root.px(root.height - Theme.greeter.keyboardBottom - height / 2)
      spacing: Theme.space.xs

      Label {
        font.pixelSize: Theme.size.textSmall
        color: Theme.color.fgSubtle
        text: "keyboard"
      }

      Label {
        font.pixelSize: Theme.size.textSmall
        color: Theme.color.fgMuted
        text: (Greeter.layout || "?").toLowerCase()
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
      cardX: Theme.lock.marginX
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
