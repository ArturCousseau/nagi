// The greeter's login conversation as a pure reducer, shared by both backends
// (docs/agents/greeter.md). reduce(state, event) → {state, effects}.
//
// What a refusal says (`message`, kept until the next answer is sent): PAM's own lines of
// that session as they came; else greetd's description; "Wrong password" only for a plain
// authentication failure. `locked`: those words say the account is locked.
//
// phase: idle            no prompt yet (a session is being opened, or nobody is chosen)
//        askingPassword  PAM waits for an answer
//        authenticating  the answer is being checked
//        failed          `message` says why; with `prompt` the next answer can be typed
//        success         authenticated: the session is launched
//
// Effects: {type: "create", user} · {type: "cancel"} · {type: "respond", text} ·
// {type: "launch"}. The answer only passes through the "respond" effect: it is never
// part of the state.

var FAILED = "Wrong password"

// greetd's description of an ordinary refusal
function isPlain(description) {
  return !description || /^(pam_\w+: )?(AUTH_ERR|authentication (error|failure))\.?$/i.test(description)
}

function isLocked(text) { return /\b(locked|to unlock)\b/i.test(text || "") }

function refusal(said, description) {
  if (said.length) return said.join("\n")
  return isPlain(description) ? FAILED : description
}

function initial() {
  return { phase: "idle", user: "", active: false, prompt: false, promptText: "", secret: true,
    answered: false, said: [], message: "", locked: false, info: "", infoIsError: false }
}

function copy(state, changes) {
  var next = {}
  for (var k in state) next[k] = state[k]
  for (var c in changes) next[c] = changes[c]
  return next
}

function out(state, effects) { return { state: state, effects: effects || [] } }

// open a session for the state's user; what the screen says stays unless changed
function open(state, changes) {
  var next = copy(state, changes)
  next.active = true
  next.prompt = false
  next.answered = false
  next.said = []
  next.info = ""
  next.infoIsError = false
  return out(next, [{ type: "create", user: next.user }])
}

function reduce(state, event) {
  var done = state.phase === "success"
  switch (event.type) {
  case "select": {
    if (done || !event.user) return out(state)
    var opened = open(initial(), { user: event.user })
    if (state.active) opened.effects.unshift({ type: "cancel" })
    return opened
  }
  case "message":
    if (done || !state.active) return out(state)
    if (!event.required)
      return out(copy(state, { said: state.said.concat([event.text]), info: event.text, infoIsError: !!event.error }))
    return out(copy(state, { phase: state.phase === "failed" ? "failed" : "askingPassword",
      prompt: true, promptText: event.text, secret: !event.echo }))
  case "edited":
    // the refusal stays on screen until the next answer is sent
    if (state.phase !== "failed" || !state.prompt) return out(state)
    return out(copy(state, { phase: "askingPassword" }))
  case "submit":
    if (done) return out(state)
    // after an error there is no session: Enter opens one again
    if (!state.active) return state.phase === "failed" && state.user ? open(state, { phase: "idle", message: "", locked: false }) : out(state)
    if (!state.prompt || !event.text) return out(state)
    return out(copy(state, { phase: "authenticating", prompt: false, answered: true, message: "", locked: false, info: "", infoIsError: false }),
      [{ type: "respond", text: event.text }])
  case "cancel":
    // leaving a check that doesn't come back
    if (state.phase !== "authenticating") return out(state)
    var again = open(state, { phase: "idle", message: "", locked: false })
    again.effects.unshift({ type: "cancel" })
    return again
  case "failure": {
    if (done || !state.active) return out(state)
    var why = refusal(state.said, event.message)
    // asked and answered: a new session for the next try. Refused before any answer:
    // no new one, or it would loop
    if (state.answered) return open(state, { phase: "failed", message: why, locked: isLocked(why) })
    return out(copy(state, { phase: "failed", active: false, prompt: false, message: why, locked: isLocked(why), info: "" }))
  }
  case "error":
    if (done && !event.launching) return out(state)
    return out(copy(state, { phase: "failed", active: false, prompt: false, message: event.message || "greetd failed", locked: false, info: "" }))
  case "ready":
    if (state.phase !== "authenticating") return out(state)
    return out(copy(state, { phase: "success", prompt: false, message: "", locked: false, info: "" }), [{ type: "launch" }])
  }
  return out(state)
}
