import QtQuick
import qs
import qs.components
import qs.greeter

// The answer to PAM, and the lines under it. The text sits in a hidden TextInput; of a
// secret only its length is drawn, and it leaves through Greeter.submit(). Enter sends.
//   typing      dots and cursor; border fgMuted (unfocused: border)
//   verifying   border color.border, the dots kept in off; "verifying" under it
//   refused     border active; the message stays under it until the next answer is sent
//   locked      border surfaceAlt, "Account locked" in the field while it is empty
//   Caps Lock   border and "Caps Lock on" in warning
// The item is the box; the lines hang under it (`linesEnd`: where they end).
// layout.greeter akane (44f): greeter.field* box filled with bgAlt (lock.fieldFill), the focused
// border color.fieldLine, the hint greeter.hintSize.
FocusScope {
  id: root

  // the keyboard is on another screen's form (task 41b): show its dots, never its text
  property bool mirror: false
  readonly property bool empty: (mirror ? Greeter.typedDots : input.length) === 0
  readonly property bool checking: Greeter.phase === "authenticating"
  readonly property bool busy: checking || Greeter.phase === "success"
  readonly property bool lockedOut: Greeter.auth.locked && empty && !busy
  readonly property bool refused: Greeter.phase === "failed" && empty
  // how many dots to keep while the answer is away
  property int sent: 0
  readonly property int dots: mirror ? Greeter.typedDots : busy ? sent : input.length
  readonly property bool hasText: !empty
  readonly property real linesEnd: lines.y + lines.height
  readonly property bool akane: Theme.layout.greeter === "akane"
  readonly property real padding: akane ? Theme.greeter.fieldPadding : Theme.lock.fieldPadding

  function takeFocus() { input.forceActiveFocus() }
  function clear() { input.text = "" }

  width: akane ? Theme.greeter.fieldWidth : Theme.lock.fieldWidth
  height: akane ? Theme.greeter.fieldHeight : Theme.lock.fieldHeight

  Connections {
    target: Greeter
    function onClearField() { input.text = "" }
  }

  // the field with the keyboard tells the others how many dots it shows
  Binding {
    target: Greeter
    property: "typedDots"
    value: root.dots
    when: !root.mirror
  }

  Rectangle {
    anchors.fill: parent
    color: root.akane ? Qt.alpha(Theme.color.bgAlt, Theme.lock.fieldFill) : "transparent"
    radius: Theme.radius.panel
    border.width: Theme.lock.fieldBorder
    border.color: root.busy ? Theme.color.border
                : root.lockedOut ? Theme.color.surfaceAlt
                : root.refused ? Theme.color.active
                : Greeter.caps ? Theme.color.warning
                : input.activeFocus ? (root.akane ? Theme.color.fieldLine : Theme.color.fgMuted) : Theme.color.border
  }

  TextInput {
    id: input
    width: 0
    height: 0
    opacity: 0
    focus: true
    activeFocusOnTab: true
    echoMode: TextInput.Password
    readOnly: !Greeter.editable
    inputMethodHints: Qt.ImhSensitiveData | Qt.ImhNoPredictiveText | Qt.ImhHiddenText | Qt.ImhNoAutoUppercase
    onTextChanged: {
      Greeter.touch()
      if (text.length > 0) Greeter.edited()
    }

    Keys.onPressed: event => {
      if (event.key !== Qt.Key_Return && event.key !== Qt.Key_Enter) return
      if (Greeter.editable && text.length > 0) root.sent = text.length
      Greeter.submit(text)
      event.accepted = true
    }
  }

  // a secret is dots; a prompt PAM wants echoed is shown
  Row {
    id: dotRow
    x: root.padding
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.lock.dotGap
    visible: Greeter.auth.secret

    Repeater {
      model: root.dots

      Rectangle {
        width: Theme.lock.dotSize
        height: width
        radius: width / 2
        color: root.busy ? Theme.color.off : Theme.color.fg
      }
    }
  }

  Label {
    id: echoed
    x: root.padding
    anchors.verticalCenter: parent.verticalCenter
    visible: !Greeter.auth.secret
    text: input.text
  }

  Rectangle {
    readonly property Item typed: Greeter.auth.secret ? dotRow : echoed
    x: root.empty ? root.padding : typed.x + typed.width + Theme.lock.cursorGap
    anchors.verticalCenter: parent.verticalCenter
    width: Theme.lock.cursorWidth
    height: root.akane ? Theme.greeter.cursorHeight : Theme.lock.cursorHeight
    color: root.akane ? Theme.color.fgStrong : Theme.color.fg
    visible: input.activeFocus && Greeter.editable
  }

  Label {
    x: root.padding + Theme.lock.cursorWidth + (root.akane ? Theme.lock.cursorGap : Theme.space.xs)
    anchors.verticalCenter: parent.verticalCenter
    visible: root.empty && !root.busy
    font.pixelSize: root.akane ? Theme.greeter.hintSize : Theme.size.text
    color: root.lockedOut ? Theme.color.offDim : Theme.color.fgSubtle
    text: root.lockedOut ? "Account locked" : Greeter.auth.promptText.replace(/:\s*$/, "") || "Password"
  }

  MouseArea {
    anchors.fill: parent
    cursorShape: Qt.IBeamCursor
    onClicked: input.forceActiveFocus()
  }

  // "verifying" and 1, 2, 3 dots (motion off: "verifying…", still)
  Timer {
    id: ellipsis
    property int step: 1
    running: root.checking && Theme.motion.enabled
    repeat: true
    interval: Math.max(50, Theme.motion.ellipsis)
    onRunningChanged: step = 1
    onTriggered: step = step % 3 + 1
  }

  Column {
    id: lines
    y: root.height + Theme.space.sm
    width: root.width
    spacing: Theme.space.xs

    // why it was refused: PAM's words as they came, or "Wrong password"
    Label {
      width: parent.width
      wrapMode: Text.Wrap
      visible: text !== ""
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.active
      textFormat: Text.PlainText
      text: Greeter.auth.message
    }

    // what PAM says in passing (not said again under a refusal)
    Label {
      width: parent.width
      wrapMode: Text.Wrap
      visible: text !== ""
      font.pixelSize: Theme.size.textSmall
      color: Greeter.auth.infoIsError ? Theme.color.active : Theme.color.off
      textFormat: Text.PlainText
      text: Greeter.auth.message.indexOf(Greeter.auth.info) >= 0 && Greeter.auth.message !== "" ? "" : Greeter.auth.info
    }

    Label {
      visible: root.checking
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.off
      text: Theme.motion.enabled ? "verifying" + ".".repeat(ellipsis.step) : "verifying…"
    }

    Label {
      visible: Greeter.caps && !root.busy
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.warning
      text: "Caps Lock on"
    }
  }
}
