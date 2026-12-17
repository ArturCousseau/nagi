// The pretend polkit (DemoPolkit): the events a real request gives (js/auth.js).
// Password nagitest; anything else is refused, nagifail among them. Scenarios: one (one
// identity), two (two of them), cancel (the program gives up after a moment), caps (one,
// Caps Lock shown as on: the LEDs can't be lit from a test), long (a message past
// polkit.messageLines, to see it scroll).

var PASSWORD = "nagitest"
var SCENARIOS = ["one", "two", "cancel", "caps", "long"]

var PEOPLE = [{ label: "Nagi Demo", group: false }, { label: "Demo Admin", group: false }]

var PROMPT = { type: "prompt", text: "Password: ", echo: false }

var MESSAGE = "Authentication is needed to run `/usr/bin/true' as the super user"
var LONG = "Authentication is required to change the system's configuration. An application "
  + "is attempting to perform an action that requires privileges: it wants to install, "
  + "update and remove software packages, change the boot loader's settings and restart "
  + "system services. Only someone who can administer this machine may do this."

function start(scenario) {
  return [{ type: "request",
            message: scenario === "long" ? LONG : MESSAGE,
            actionId: "org.freedesktop.policykit.exec",
            identities: scenario === "two" ? PEOPLE : PEOPLE.slice(0, 1),
            selected: 0 }, PROMPT]
}

function reply(answer) {
  if (answer === PASSWORD) return [{ type: "done" }]
  return [{ type: "failure" }, PROMPT]
}
