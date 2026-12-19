import QtQuick
import qs
import qs.components

// The password field (components/SecretField) and the line under it (components/FieldLine).
// States (Lock.shownPhase, Lock.caps):
//   empty      border fg, cursor, placeholder "Enter password"; "↵ unlock"
//   typing     dots + cursor; "↵ unlock"
//   caps       as empty/typing, border and line in color.warning: "Caps Lock on"
//   verifying  border color.border, the typed dots kept in color.off (no cursor); under it
//              "verifying" with its dots lighting one by one (. → .. → ..., motion.ellipsis
//              ms a step); motion off: "verifying…", still
//   wrong      border color.active, field cleared, no cursor; the message in color.active
//   lockedout  border surfaceAlt, disabled, "Wait to try again" in offDim; message in active
//   PAM text   info (off) / error (active) from the PAM conversation, and "Couldn't verify.
//              Try again." after a cancel or timeout, on the line while idle or verifying
// Keys: Enter sends (an empty field never), Esc clears (demo: Esc closes the demo),
// Backspace. The text sits in SecretField's hidden TextInput; it leaves through Lock.submit().
Column {
  id: root

  // the demo window: no PAM, Esc closes it
  property bool demo: false

  readonly property bool akane: Theme.layout.lock === "akane"
  readonly property string phase: Lock.shownPhase
  readonly property bool editable: phase === "idle" || phase === "wrong"
  readonly property int dots: input.length > 0 ? input.length : (demo ? Lock.demoDots : 0)
  readonly property bool cursorShown: phase === "idle"
  readonly property color accent: phase === "verifying" ? Theme.color.border
                                : phase === "wrong" ? Theme.color.active
                                : phase === "lockedout" ? Theme.color.surfaceAlt
                                : Lock.caps ? Theme.color.warning
                                : akane ? Theme.color.border
                                : Theme.color.fg

  spacing: Theme.space.md

  function takeFocus() {
    input.takeFocus()
  }

  Connections {
    target: Lock
    function onClearField() {
      input.clear()
    }
  }

  SecretField {
    id: input
    width: Theme.lock.fieldWidth
    height: Theme.lock.fieldHeight
    focus: true
    accent: root.accent
    readOnly: !root.editable
    dots: root.dots
    dotsShown: root.phase === "idle" || root.phase === "verifying"
    dotColor: root.phase === "verifying" ? Theme.color.off : Theme.color.fg
    cursorShown: root.cursorShown
    // Akane: the key hint is a line inside the field, not the boxed ↵ under it
    hint: root.akane && root.phase === "idle" && Lock.shownNotice === "" && !Lock.caps ? "Enter to unlock" : ""
    placeholderShown: root.dots === 0 && root.phase !== "verifying"
    placeholder: root.phase === "lockedout" ? "Wait to try again" : "Enter password"
    placeholderColor: root.phase === "lockedout" ? Theme.color.offDim : Theme.color.off
    onEdited: hasText => Lock.edited(hasText)
    onEscaped: {
      if (root.demo) Lock.setDemo("off")
      else if (root.editable) input.clear()  // not while PAM checks it
    }
    // the text stays (drawn as dots, read-only) while PAM checks it; Lock clears it on
    // every result, cancel or timeout
    onSubmitted: text => Lock.submit(text)
  }

  // the line under the field. PAM's own info/error text (and "Couldn't verify. Try
  // again.") goes first while verifying or idle; wrong / locked out show their message
  FieldLine {
    readonly property bool notice: (root.phase === "idle" || root.phase === "verifying") && Lock.shownNotice !== ""
    width: Theme.lock.fieldWidth
    verifying: root.phase === "verifying"
    hint: root.akane ? "" : "unlock"
    text: notice ? Lock.shownNotice
        : root.phase === "verifying" ? ""
        : root.phase === "idle" ? (Lock.caps ? "Caps Lock on" : "")
        : Lock.message
    color: notice ? (Lock.noticeIsError ? Theme.color.active : Theme.color.off)
         : root.phase === "idle" ? Theme.color.warning
         : Theme.color.active
  }
}
