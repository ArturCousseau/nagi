// The greeter's conversation (shell/greeter/js/auth.js) against the pretend greetd (demo.js)
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const load = (name, expose) => new Function(readFileSync(new URL("../../shell/greeter/js/" + name, import.meta.url), "utf8")
  + "\nreturn {" + expose.join(",") + "}")()
const auth = load("auth.js", ["initial", "reduce"])
const demo = load("demo.js", ["reply", "PASSWORD", "FAILING_USER", "LOCKED_USER", "LOCKED_LINES"])

// the controller of Greeter.qml, synchronous: effects go to the demo, its events come back
function greeter(reply = demo.reply) {
  const g = { state: auth.initial(), effects: [], phases: ["idle"] }
  const queue = []
  const apply = event => {
    const r = auth.reduce(g.state, event)
    if (r.state.phase !== g.state.phase) g.phases.push(r.state.phase)
    g.state = r.state
    for (const e of r.effects) {
      g.effects.push(e.type)
      if (e.type === "cancel") queue.length = 0
      queue.push(...reply({ ...e, user: g.state.user }))
    }
  }
  g.send = event => { apply(event); g.run() }
  g.run = () => { while (queue.length) apply(queue.shift()) }
  g.begin = event => apply(event)
  return g
}

test("idle → askingPassword → authenticating → success, then the launch", () => {
  const g = greeter()
  g.send({ type: "select", user: "nagi" })
  assert.equal(g.state.phase, "askingPassword")
  assert.equal(g.state.secret, true)
  g.send({ type: "submit", text: demo.PASSWORD })
  assert.deepEqual(g.phases, ["idle", "askingPassword", "authenticating", "success"])
  assert.deepEqual(g.effects, ["create", "respond", "launch"])
  assert.ok(!JSON.stringify(g.state).includes('"' + demo.PASSWORD), "the answer isn't kept")
  // nothing moves a success
  g.send({ type: "select", user: "guest" })
  g.send({ type: "failure" })
  assert.equal(g.state.user, "nagi")
  assert.equal(g.state.phase, "success")
})

test("a wrong password: \"Wrong password\" until the next answer, with a new session", () => {
  const g = greeter()
  g.send({ type: "select", user: "nagi" })
  g.send({ type: "submit", text: "no" })
  assert.equal(g.state.phase, "failed")
  assert.equal(g.state.message, "Wrong password")
  assert.equal(g.state.locked, false)
  assert.equal(g.state.prompt, true)
  assert.deepEqual(g.effects, ["create", "respond", "create"])
  g.send({ type: "edited" })
  assert.equal(g.state.phase, "askingPassword")
  assert.equal(g.state.message, "Wrong password", "typing doesn't take it away")
  g.begin({ type: "submit", text: demo.PASSWORD })
  assert.equal(g.state.message, "")
  g.run()
  assert.equal(g.state.phase, "success")
})

test("the locked account: PAM's own lines, as they came, not \"Wrong password\"", () => {
  const g = greeter()
  g.send({ type: "select", user: demo.LOCKED_USER })
  g.send({ type: "submit", text: demo.PASSWORD })
  assert.equal(g.state.phase, "failed")
  assert.equal(g.state.message, demo.LOCKED_LINES.join("\n"))
  assert.equal(g.state.locked, true)
  g.send({ type: "select", user: "nagi" })
  assert.deepEqual([g.state.message, g.state.locked], ["", false])
})

test("what a refusal says: PAM's lines, else greetd's words, else Wrong password", () => {
  const after = (before, description) => {
    const g = greeter(r => r.type === "create" ? [...before.map(text => ({ type: "message", text, required: false })),
      { type: "message", text: "Password:", required: true }] : r.type === "respond" ? [{ type: "failure", message: description }] : [])
    g.send({ type: "select", user: "nagi" })
    g.send({ type: "submit", text: "x" })
    return [g.state.message, g.state.locked]
  }
  for (const plain of ["", "pam_authenticate: AUTH_ERR", "AUTH_ERR", "Authentication failure"])
    assert.deepEqual(after([], plain), ["Wrong password", false], plain)
  assert.deepEqual(after([], "pam_acct_mgmt: ACCT_EXPIRED"), ["pam_acct_mgmt: ACCT_EXPIRED", false])
  // said before the prompt (faillock's preauth)
  assert.deepEqual(after(["Account locked, 5 minutes left to unlock"], "pam_authenticate: AUTH_ERR"),
    ["Account locked, 5 minutes left to unlock", true])
})

test("the account that always fails stays failing", () => {
  const g = greeter()
  g.send({ type: "select", user: demo.FAILING_USER })
  g.begin({ type: "submit", text: demo.PASSWORD })
  assert.equal(g.state.phase, "authenticating")
  g.run()
  g.send({ type: "submit", text: demo.PASSWORD })
  assert.equal(g.state.phase, "failed")
  assert.equal(g.state.message, "Wrong password")
})

test("an empty answer or one before the prompt is not sent", () => {
  const g = greeter()
  g.send({ type: "submit", text: "x" })
  g.send({ type: "select", user: "nagi" })
  g.send({ type: "submit", text: "" })
  assert.deepEqual(g.effects, ["create"])
})

test("changing user cancels the open session; so does leaving a check", () => {
  const g = greeter()
  g.send({ type: "select", user: "nagi" })
  g.send({ type: "select", user: "guest" })
  assert.deepEqual(g.effects, ["create", "cancel", "create"])
  g.begin({ type: "submit", text: "x" })
  g.send({ type: "cancel" })
  assert.equal(g.state.phase, "askingPassword")
  assert.deepEqual(g.effects.slice(-3), ["respond", "cancel", "create"])
})

test("refused before any answer, or a greetd error: no retry loop, Enter opens again", () => {
  const g = greeter(r => r.type === "create" ? [{ type: "failure", message: "account locked" }] : [])
  g.send({ type: "select", user: "nagi" })
  assert.equal(g.state.phase, "failed")
  assert.equal(g.state.message, "account locked")
  assert.deepEqual(g.effects, ["create"])
  g.send({ type: "submit", text: "x" })
  assert.deepEqual(g.effects, ["create", "create"])

  const e = greeter()
  e.send({ type: "select", user: "nagi" })
  e.send({ type: "error", message: "greetd is not available" })
  assert.equal(e.state.phase, "failed")
  assert.equal(e.state.active, false)
  // a launch that fails after the success is shown
  const l = greeter(r => r.type === "launch" ? [{ type: "error", launching: true, message: "no session" }] : demo.reply(r))
  l.send({ type: "select", user: "nagi" })
  l.send({ type: "submit", text: demo.PASSWORD })
  assert.equal(l.state.phase, "failed")
  assert.equal(l.state.message, "no session")
})

test("a ready nobody asked for (a cancel's late reply) is ignored", () => {
  const g = greeter()
  g.send({ type: "select", user: "nagi" })
  g.send({ type: "ready" })
  assert.equal(g.state.phase, "askingPassword")
})
