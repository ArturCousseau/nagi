// The polkit request on screen (shell/polkit), a pure reducer: backends (RealPolkit,
// DemoPolkit) and the window send events, it gives the next state and what to do.
// An answer typed never passes through here: only the fact that one was sent.
//
// Backend events:
//   request {message, actionId, identities: [{label, group}], selected}
//   prompt {text, echo}      PAM asks; note {text, error}  PAM / polkit's own words
//   failure                  an answer was refused; the backend starts over by itself
//   identity {selected}      another one chosen
//   done | cancelled | closed   it worked | the program gave up | the request is gone
// Window events: submit {empty}, dismiss (Cancel, Esc), choose {index}, details
// Effects: respond, abort (cancel the request), select {index}, clear (empty the field)
//
// phase: waiting (no prompt yet) | input | verifying | wrong | stopped (given up: only Cancel)

var WRONG = "Wrong password"
var GAVE_UP = "Authentication failed"
// refusals in a row with nothing sent: PAM refuses without asking, don't loop
var MAX_UNASKED = 3

function initial() {
  return { open: false, message: "", actionId: "", identities: [], selected: 0, details: false,
           phase: "waiting", prompted: false, prompt: "", echo: false, error: "",
           note: "", noteError: false, errorNoted: false, unasked: 0 }
}

function copy(state, changes) {
  var out = {}
  for (var k in state) out[k] = state[k]
  for (var c in changes) out[c] = changes[c]
  return out
}

function canSubmit(state) {
  return state.open && state.prompted && (state.phase === "input" || state.phase === "wrong")
}

function reduce(state, event) {
  function to(changes, effects) { return { state: copy(state, changes), effects: effects || [] } }
  var same = { state: state, effects: [] }
  var type = event.type

  if (type === "request") {
    return { state: copy(initial(), { open: true, message: event.message, actionId: event.actionId,
                                      identities: event.identities, selected: event.selected }),
             effects: [{ type: "clear" }] }
  }
  if (!state.open) return same
  if (type === "dismiss") return { state: initial(), effects: [{ type: "abort" }, { type: "clear" }] }
  if (type === "details") return to({ details: !state.details })
  // given up: whatever the backend still says stays off the screen
  if (state.phase === "stopped") return same
  if (type === "done" || type === "cancelled" || type === "closed")
    return { state: initial(), effects: [{ type: "clear" }] }

  if (type === "prompt")
    return to({ prompted: true, prompt: event.text, echo: event.echo,
                phase: state.phase === "wrong" ? "wrong" : "input" })
  if (type === "note")
    return to({ note: event.text, noteError: event.error,
                errorNoted: state.errorNoted || (event.error && state.phase === "verifying") })
  if (type === "submit") {
    if (event.empty || !canSubmit(state)) return same
    return to({ phase: "verifying", prompted: false, error: "", errorNoted: false, unasked: 0 },
              [{ type: "respond" }, { type: "clear" }])
  }
  if (type === "failure") {
    if (state.phase === "verifying")
      // PAM's own error line, when this answer got one, says it better
      return to({ phase: "wrong", error: state.errorNoted ? "" : WRONG }, [{ type: "clear" }])
    if (state.unasked + 1 < MAX_UNASKED) return to({ unasked: state.unasked + 1 })
    return to({ phase: "stopped", prompted: false, error: state.note ? "" : GAVE_UP },
              [{ type: "abort" }, { type: "clear" }])
  }
  if (type === "choose") {
    if (state.phase === "verifying" || event.index === state.selected
        || event.index < 0 || event.index >= state.identities.length) return same
    return to({ selected: event.index, phase: "waiting", prompted: false, error: "", note: "",
                noteError: false, unasked: 0 },
              [{ type: "clear" }, { type: "select", index: event.index }])
  }
  if (type === "identity") return to({ selected: event.selected })
  return same
}

// the screen under the cursor: `hyprctl cursorpos` ("x, y") against [{name, x, y, width,
// height}]; "" when it can't tell
function screenAt(screens, text) {
  var m = /^\s*(-?\d+)\s*,\s*(-?\d+)/.exec(text || "")
  if (!m) return ""
  var x = Number(m[1]), y = Number(m[2])
  for (var i = 0; i < screens.length; i++) {
    var s = screens[i]
    if (x >= s.x && x < s.x + s.width && y >= s.y && y < s.y + s.height) return s.name
  }
  return ""
}
