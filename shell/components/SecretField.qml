import QtQuick
import qs

// The password field (the lock screen's and the polkit window's): a border and nothing
// behind it, dots for what was typed, a cursor, a placeholder. The text sits in a hidden
// TextInput and is only ever read by the owner of `submitted(text)`; of a secret only its
// length is drawn (`echo`: a prompt PAM wants shown). The owner gives the state; Enter and
// Esc are signals; other keys go on to the parents. Sizes: Theme.lock.field*, dot*, cursor*.
FocusScope {
  id: root

  property color accent: Theme.color.fg
  property bool readOnly: false
  property bool echo: false
  // dots to draw: what is typed, unless the owner says otherwise
  property int dots: input.length
  property bool dotsShown: true
  property color dotColor: Theme.color.fg
  property bool cursorShown: true
  property bool placeholderShown: dots === 0
  property string placeholder: "Enter password"
  property color placeholderColor: Theme.color.off
  // a short line at the field's right end ("Enter to unlock", Akane's lock screen)
  property string hint: ""
  readonly property int length: input.length

  signal submitted(string text)
  signal escaped()
  signal edited(bool hasText)

  function takeFocus() { input.forceActiveFocus() }
  // as Enter does (a button beside the field)
  function submitNow() { root.submitted(input.text) }
  function clear() { input.text = "" }

  implicitWidth: Theme.lock.fieldWidth
  implicitHeight: Theme.lock.fieldHeight

  Rectangle {
    anchors.fill: parent
    // lock.fieldFill: how much of color.bgAlt shows behind the field (0: nothing)
    color: Qt.alpha(Theme.color.bgAlt, Theme.lock.fieldFill)
    radius: Theme.radius.panel
    border.width: Theme.lock.fieldBorder
    border.color: root.accent
  }

  TextInput {
    id: input
    // never drawn: only its length is (the dots)
    width: 0
    height: 0
    opacity: 0
    focus: true
    echoMode: TextInput.Password
    readOnly: root.readOnly
    inputMethodHints: Qt.ImhSensitiveData | Qt.ImhNoPredictiveText | Qt.ImhHiddenText | Qt.ImhNoAutoUppercase
    onTextChanged: root.edited(text.length > 0)

    Keys.onPressed: event => {
      if (event.key === Qt.Key_Escape) root.escaped()
      else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) root.submitted(text)
      else return
      event.accepted = true
    }
  }

  // dots, then the cursor
  Row {
    id: dotRow
    x: Theme.lock.fieldPadding
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.lock.dotGap
    visible: !root.echo && root.dotsShown

    Repeater {
      model: root.dots

      Rectangle {
        width: Theme.lock.dotSize
        height: width
        // Akane: squares
        radius: Theme.layout.lock === "akane" ? Theme.radius.chip : width / 2
        color: root.dotColor
      }
    }
  }

  Label {
    id: shown
    x: Theme.lock.fieldPadding
    width: Math.min(implicitWidth, root.width - 2 * Theme.lock.fieldPadding)
    anchors.verticalCenter: parent.verticalCenter
    visible: root.echo
    elide: Text.ElideLeft
    text: root.echo ? input.text : ""
  }

  Rectangle {
    x: root.echo && input.length > 0 ? shown.x + shown.width + Theme.lock.cursorGap
       : root.dots > 0 ? dotRow.x + dotRow.width + Theme.lock.cursorGap : Theme.lock.fieldPadding
    anchors.verticalCenter: parent.verticalCenter
    width: Theme.lock.cursorWidth
    height: Theme.lock.cursorHeight
    color: Theme.color.fg
    visible: root.cursorShown
  }

  Label {
    // after the cursor's place, as on the canvas
    x: Theme.lock.fieldPadding + Theme.lock.cursorWidth + Theme.space.xs
    anchors.verticalCenter: parent.verticalCenter
    visible: root.placeholderShown
    text: root.placeholder
    color: root.placeholderColor
  }

  Label {
    anchors.right: parent.right
    anchors.rightMargin: Theme.lock.fieldPadding
    anchors.verticalCenter: parent.verticalCenter
    visible: root.hint !== ""
    text: root.hint
    font.pixelSize: Theme.lock.hintSize
    color: Theme.color.off
  }
}
