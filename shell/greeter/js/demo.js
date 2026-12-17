// A pretend greetd: what it answers to each request, as the events auth.js takes
// (docs/agents/greeter.md). Nothing is authenticated or launched, nothing is kept.

var PASSWORD = "nagitest"
var FAILING_USER = "nagifail"
var LOCKED_USER = "nagilocked"
// greetd's description of a refusal, and what pam_faillock says on a locked account
var REFUSED = "pam_authenticate: AUTH_ERR"
var LOCKED_LINES = ["The account is locked due to 10 failed logins.", "(9 minutes left to unlock)"]

function info(text) { return { type: "message", text: text, error: false, required: false, echo: true } }

// request: {type: "create", user} | {type: "respond", user, text} | {type: "cancel"} | {type: "launch"}
function reply(request) {
  var refused = { type: "failure", message: REFUSED }
  switch (request.type) {
  case "create":
    return [{ type: "message", text: "Password:", error: false, required: true, echo: false }]
  case "respond":
    if (request.user === LOCKED_USER) return LOCKED_LINES.map(info).concat([refused])
    if (request.user === FAILING_USER) return [refused]
    return request.text === PASSWORD ? [{ type: "ready" }] : [refused]
  case "launch":
    return [{ type: "launched" }]
  }
  return []
}
