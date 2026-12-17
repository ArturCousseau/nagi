// The polkit request's reducer (shell/polkit/js/auth.js) against the pretend polkit (demo.js)
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const load = (name, expose) => new Function(readFileSync(new URL("../../shell/polkit/js/" + name, import.meta.url), "utf8")
  + "\nreturn {" + expose.join(",") + "}")()
const auth = load("auth.js", ["initial", "reduce", "canSubmit", "screenAt", "WRONG", "GAVE_UP"])
const demo = load("demo.js", ["start", "reply", "PASSWORD", "SCENARIOS"])

// the controller of Polkit.qml, synchronous
function polkit() {
  const p = { state: auth.initial(), effects: [] }
  p.send = (event, answer) => {
    const r = auth.reduce(p.state, event)
    p.state = r.state
    for (const e of r.effects) {
      p.effects.push(e.type)
      if (e.type === "respond") demo.reply(answer).forEach(x => p.send(x))
      if (e.type === "select") p.send({ type: "identity", selected: e.index })
    }
  }
  p.start = scenario => demo.start(scenario).forEach(x => p.send(x))
  p.submit = answer => p.send({ type: "submit", empty: answer === "" }, answer)
  return p
}

test("the right password closes; the answer never enters the state", () => {
  const p = polkit()
  p.start("one")
  assert.equal(p.state.phase, "input")
  assert.equal(p.state.details, false)
  p.submit(demo.PASSWORD)
  assert.equal(p.state.open, false)
  assert.equal(p.effects.filter(e => e === "respond").length, 1)
  assert.ok(!JSON.stringify(p.state).includes(demo.PASSWORD))
})

test("a wrong password: said, the field cleared, and another try works", () => {
  const p = polkit()
  p.start("one")
  p.effects = []
  p.submit("nagifail")
  assert.equal(p.state.phase, "wrong")
  assert.equal(p.state.error, auth.WRONG)
  assert.ok(p.effects.includes("clear"))
  assert.ok(auth.canSubmit(p.state))
  p.submit(demo.PASSWORD)
  assert.equal(p.state.open, false)
})

test("nothing sent: an empty answer, or no prompt yet, or while it is checked", () => {
  let s = auth.reduce(auth.initial(), demo.start("one")[0]).state
  const none = (state, empty) => assert.deepEqual(auth.reduce(state, { type: "submit", empty }).effects, [])
  none(s, false)
  s = auth.reduce(s, { type: "prompt", text: "Password: ", echo: false }).state
  none(s, true)
  s = auth.reduce(s, { type: "submit", empty: false }).state
  assert.equal(s.phase, "verifying")
  none(s, false)
  assert.deepEqual(auth.reduce(s, { type: "choose", index: 0 }).effects, [])
})

test("Esc / Cancel aborts; the program giving up only closes", () => {
  const p = polkit()
  p.start("one")
  p.effects = []
  p.send({ type: "dismiss" })
  assert.deepEqual([p.state.open, p.effects], [false, ["abort", "clear"]])
  p.start("cancel")
  p.effects = []
  p.send({ type: "cancelled" })
  assert.deepEqual([p.state.open, p.effects], [false, ["clear"]])
})

test("two identities: another one can be chosen, and is asked anew", () => {
  const p = polkit()
  p.start("two")
  assert.equal(p.state.identities.length, 2)
  p.submit("x")
  p.send({ type: "choose", index: 1 })
  assert.deepEqual([p.state.selected, p.state.error, p.state.phase], [1, "", "waiting"])
  p.send({ type: "prompt", text: "Password: ", echo: false })
  p.submit(demo.PASSWORD)
  assert.equal(p.state.open, false)
})

test("PAM's own error line stands instead of \"Wrong password\", as it came", () => {
  let s = polkit()
  s.start("one")
  const step = (state, e) => auth.reduce(state, e).state
  let x = step(s.state, { type: "submit", empty: false })
  x = step(x, { type: "note", text: "The account is locked", error: true })
  x = step(x, { type: "failure" })
  assert.deepEqual([x.error, x.note, x.noteError], ["", "The account is locked", true])
})

test("refusals with nothing asked: given up after three, no loop", () => {
  const p = polkit()
  p.start("one")
  p.effects = []
  for (let i = 0; i < 2; i++) p.send({ type: "failure" })
  assert.equal(p.state.phase, "input")
  p.send({ type: "failure" })
  assert.deepEqual([p.state.phase, p.state.error], ["stopped", auth.GAVE_UP])
  assert.ok(p.effects.includes("abort"))
  p.send({ type: "closed" })
  assert.equal(p.state.open, true)
  p.send({ type: "dismiss" })
  assert.equal(p.state.open, false)
})

test("the cursor's screen", () => {
  const screens = [{ name: "A", x: 0, y: 0, width: 1280, height: 720 }, { name: "B", x: 1280, y: 0, width: 2560, height: 1080 }]
  assert.equal(auth.screenAt(screens, "1300, 20\n"), "B")
  assert.equal(auth.screenAt(screens, "0, 0"), "A")
  assert.equal(auth.screenAt(screens, "-5, 0"), "")
  assert.equal(auth.screenAt(screens, ""), "")
})

test("demo scenarios: caps and long are one identity; long is past three lines' worth", () => {
  assert.deepEqual([...demo.SCENARIOS], ["one", "two", "cancel", "caps", "long"])
  for (const s of ["caps", "long"]) {
    const request = demo.start(s)[0]
    assert.equal(request.type, "request")
    assert.equal(request.identities.length, 1)
  }
  assert.ok(demo.start("long")[0].message.length > 3 * demo.start("one")[0].message.length)
})
