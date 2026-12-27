// shell/js/combo.js: the one rule for key combinations
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const C = load("js/combo.js")

test("read and write: HYPR, the order, names; a bad one is null", () => {
  assert.deepEqual(plain(C.parse("HYPR + a")), { mods: 76, key: "A", combo: "CTRL + ALT + SUPER + A" })
  assert.equal(C.parse("SHIFT + SUPER + comma").combo, "SUPER + SHIFT + comma")
  for (const bad of ["", "FOO + A", "SUPER + nope", "SUPER + mouse:272", "SUPER +"])
    assert.equal(C.parse(bad) === null || bad === "SUPER +" && C.parse(bad).key !== "", true, bad)
  assert.equal(C.read("ALT + code:49").key, "CODE:49")
})

test("caps: CTRL + ALT + SUPER is one key, HYPR, only for the hyper scheme", () => {
  assert.deepEqual(plain(C.capsFor("HYPR + SHIFT + SPACE", true)), ["HYPR", "Shift", "Space"])
  assert.deepEqual(plain(C.capsFor("HYPR + SHIFT + SPACE")), ["Super", "Shift", "Ctrl", "Alt", "Space"])
  assert.deepEqual(plain(C.capsFor("SUPER + A", true)), ["Super", "A"])
  assert.deepEqual(plain(C.capsFor("SUPER + CTRL + C")), ["Super", "Ctrl", "C"])
  assert.deepEqual(plain(C.capsFor("XF86AudioMute")), ["XF86AudioMute"])
})

test("without a modifier: F1–F24, Print and XF86 only; Shift alone is typing", () => {
  for (const ok of ["F1", "F24", "PRINT", "XF86AudioPlay", "SHIFT + F5", "SUPER + A"]) assert.equal(C.problem(C.parse(ok)), "", ok)
  for (const no of ["A", "1", "SPACE", "comma", "SHIFT + A", "RETURN"]) assert.match(C.problem(C.parse(no)), /needs Ctrl, Alt or Super/, no)
})

test("conflicts: by modifiers and key, whatever the case; code:49 is the key left of 1", () => {
  const taken = [{ mods: 64, key: "Q", name: "Close window" }, { mods: 8, key: "CODE:49", name: "Next window" }]
  assert.equal(C.holder(C.parse("SUPER + q"), taken).name, "Close window")
  assert.equal(C.holder(C.parse("ALT + grave"), taken).name, "Next window")
  assert.equal(C.holder(C.parse("SUPER + SHIFT + Q"), taken), null)
})

test("the recorder: keys held, Esc, Backspace, modifiers alone", () => {
  assert.equal(C.record(true, true, true, true, 0x44).combo, "CTRL + ALT + SUPER + SHIFT + D")
  assert.equal(C.record(false, false, false, false, 0x01000009).combo, "PRINT")
  assert.equal(C.record(false, false, false, false, 0x01000072).combo, "XF86AudioRaiseVolume")
  assert.equal(C.record(false, false, false, false, 0x01000034).combo, "F5")
  assert.match(C.record(false, false, false, false, 0x44).error, /^Hold Ctrl, Alt or Super too$/)
  assert.match(C.record(false, false, false, true, 0x44).error, /^Hold Ctrl, Alt or Super too$/)
  assert.equal(C.record(false, false, false, false, 0x01000000).cancel, true)
  assert.equal(C.record(false, false, false, false, 0x01000003).remove, true)
  assert.equal(C.record(false, false, true, false, 0x01000022).wait, true)
})
