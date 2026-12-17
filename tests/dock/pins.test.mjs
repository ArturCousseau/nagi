// shell/dock/js/pins.js, with model.js's identity.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "./load.mjs"

const M = load("dock/js/model.js")
const P = load("dock/js/pins.js")
const match = (pin, id) => M.isAppMatch(pin, id)

test("has: the id as written, with or without .desktop, any case", () => {
  assert.equal(P.has(["foot", "Gmail"], "foot", match), true)
  assert.equal(P.has(["foot", "Gmail"], "Gmail.desktop", match), true)
  assert.equal(P.has(["foot"], "com.mitchellh.ghostty", match), false)
  assert.equal(P.has([], "foot", match), false)
  assert.equal(P.has(undefined, "foot", match), false)
  assert.equal(P.has(["foot"], "", match), false)
})

test("has reads a Qt list, not only a JS array", () => {
  const qtList = { length: 2, 0: "foot", 1: "Gmail" }
  assert.equal(P.has(qtList, "Gmail", match), true)
  assert.equal(P.has(qtList, "Discord", match), false)
})

test("has matches a reverse-DNS pin by its last part", () => {
  assert.equal(P.has(["org.mozilla.firefox"], "firefox", match), true)
})

test("add appends the cleaned id, or inserts at an index; never twice", () => {
  assert.deepEqual(plain(P.add(["foot"], "Discord.desktop", match)), ["foot", "Discord"])
  assert.deepEqual(plain(P.add(["a", "b"], "c", match, 0)), ["c", "a", "b"])
  assert.deepEqual(plain(P.add(["a", "b"], "c", match, 99)), ["a", "b", "c"])
  assert.deepEqual(plain(P.add(["foot"], "Foot", match)), ["foot"])
  assert.deepEqual(plain(P.add(["foot"], "  ", match)), ["foot"])
})

test("remove drops every spelling of one app in one pass", () => {
  assert.deepEqual(plain(P.remove(["foot", "firefox", "Gmail", "org.mozilla.firefox"], "firefox", match)), ["foot", "Gmail"])
  assert.deepEqual(plain(P.remove(["foot"], "", match)), ["foot"])
})

test("removing one JetBrains IDE leaves the others pinned", () => {
  const pins = ["obsidian", "jetbrains-idea", "jetbrains-goland-4d5a0b99", "jetbrains-rustrover"]
  assert.deepEqual(plain(P.remove(pins, "jetbrains-idea", match)), ["obsidian", "jetbrains-goland-4d5a0b99", "jetbrains-rustrover"])
})

test("move puts a pin at an index, clamped; unknown ids change nothing", () => {
  assert.deepEqual(plain(P.move(["a", "b", "c"], "c", match, 0)), ["c", "a", "b"])
  assert.deepEqual(plain(P.move(["a", "b", "c"], "a", match, 99)), ["b", "c", "a"])
  assert.deepEqual(plain(P.move(["a", "b", "c"], "b", match, 1)), ["a", "b", "c"])
  assert.deepEqual(plain(P.move(["a", "b", "c"], "a", match, -4)), ["a", "b", "c"])
  assert.deepEqual(plain(P.move(["a", "b"], "zz", match, 0)), ["a", "b"])
})

test("no function changes its input", () => {
  const input = ["foot", "b", "c"]
  const copy = input.slice()
  P.add(input, "x", match)
  P.remove(input, "foot", match)
  P.move(input, "c", match, 0)
  assert.deepEqual(input, copy)
})

// apply: the `nagi dock pin|unpin|move` rules (positions from 1, as the CLI takes them)

const apply = (list, op, id, pos) => plain(P.apply(list, op, id, pos, match))

test("apply move: position 1 is the first, past the end is the last", () => {
  assert.deepEqual(apply(["a", "b", "c"], "move", "c", 1), { pinned: ["c", "a", "b"], changed: true, error: "" })
  assert.deepEqual(apply(["a", "b", "c"], "move", "a", "3").pinned, ["b", "c", "a"])
  assert.deepEqual(apply(["a", "b", "c"], "move", "a", 99).pinned, ["b", "c", "a"])
  assert.deepEqual(apply(["a", "b", "c"], "move", "b", 2), { pinned: ["a", "b", "c"], changed: false, error: "" })
})

test("apply move finds the pin under another spelling and keeps the pin as written", () => {
  assert.deepEqual(apply(["foot", "org.mozilla.firefox"], "move", "firefox", 1).pinned, ["org.mozilla.firefox", "foot"])
  assert.deepEqual(apply(["foot", "Gmail"], "move", "gmail.desktop", 1).pinned, ["Gmail", "foot"])
})

test("apply move refuses a bad position, no position, or an app that isn't pinned", () => {
  for (const pos of [0, -1, "x", "1.5", " 2a"]) {
    const r = apply(["a", "b"], "move", "a", pos)
    assert.equal(r.changed, false, String(pos))
    assert.match(r.error, /position must be/, String(pos))
    assert.deepEqual(r.pinned, ["a", "b"])
  }
  assert.match(apply(["a", "b"], "move", "a", "").error, /needs a position/)
  assert.match(apply(["a", "b"], "move", "zz", 1).error, /not pinned/)
})

test("apply move never mixes up two JetBrains IDEs", () => {
  const pins = ["jetbrains-idea", "jetbrains-goland", "foot"]
  assert.deepEqual(apply(pins, "move", "jetbrains-goland", 3).pinned, ["jetbrains-idea", "foot", "jetbrains-goland"])
})

test("apply pin: at the end, or at a position; never twice", () => {
  assert.deepEqual(apply(["a", "b"], "pin", "c.desktop"), { pinned: ["a", "b", "c"], changed: true, error: "" })
  assert.deepEqual(apply(["a", "b"], "pin", "c", 1).pinned, ["c", "a", "b"])
  assert.deepEqual(apply(["a", "b"], "pin", "c", 9).pinned, ["a", "b", "c"])
  const again = apply(["org.mozilla.firefox"], "pin", "firefox")
  assert.equal(again.changed, false)
  assert.match(again.error, /already pinned.*nagi dock move/)
})

test("apply unpin drops every spelling; an app not pinned is an error", () => {
  assert.deepEqual(apply(["firefox", "foot", "org.mozilla.firefox"], "unpin", "firefox").pinned, ["foot"])
  assert.match(apply(["foot"], "unpin", "firefox").error, /not pinned/)
})

test("apply: no id, an unknown command, and the input left as it was", () => {
  assert.match(apply(["a"], "pin", "  ").error, /no app id/)
  assert.match(apply(["a"], "swap", "a", 1).error, /unknown command/)
  const input = ["a", "b", "c"]
  P.apply(input, "move", "c", 1, match)
  P.apply(input, "unpin", "a", "", match)
  assert.deepEqual(input, ["a", "b", "c"])
})
