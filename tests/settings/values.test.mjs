// shell/settings/js/values.js
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const V = load("settings/js/values.js")
const slider = { type: "slider", min: 1, max: 3, step: 0.05 }
const select = { type: "select", options: [{ value: "off", label: "Off" }, { value: 2, label: "Two" }] }

test("toggle, select, slider, text", () => {
  assert.equal(V.parseValue({ type: "toggle" }, "on").value, true)
  assert.equal(V.parseValue({ type: "toggle" }, "false").value, false)
  assert.match(V.parseValue({ type: "toggle" }, "yes").error, /not on or off/)
  assert.equal(V.parseValue(select, "2").value, 2)
  assert.match(V.parseValue(select, "x").error, /not one of off, 2/)
  assert.equal(V.parseValue(slider, "1.35").value, 1.35)
  assert.match(V.parseValue(slider, "4").error, /outside 1 to 3/)
  assert.match(V.parseValue(slider, "1.37").error, /not a step/)
  assert.match(V.parseValue(slider, " ").error, /not a number/)
  assert.match(V.parseValue({ type: "text" }, "").error, /empty/)
  assert.equal(V.parseValue({ type: "text", allowEmpty: true, pattern: "[a-z]+" }, "").value, "")
  assert.match(V.parseValue({ type: "text", pattern: "[a-z]+" }, "a1").error, /match/)
  assert.match(V.parseValue({ type: "text", maxLength: 2 }, "abc").error, /longer/)
  assert.match(V.parseValue({ type: "text" }, "a\nb").error, /control/)
  assert.match(V.parseValue({ type: "info" }, "a").error, /no value/)
})

test("set a path: the rest is kept, in order; the input isn't touched", () => {
  const o = { pinned: ["a"], osd: { capsLock: false, other: 1 }, z: null }
  const r = plain(V.setPath(o, ["osd", "capsLock"], true).object)
  assert.deepEqual(r, { pinned: ["a"], osd: { capsLock: true, other: 1 }, z: null })
  assert.deepEqual(Object.keys(r), ["pinned", "osd", "z"])
  assert.equal(o.osd.capsLock, false)
  assert.deepEqual(plain(V.setPath({}, ["a", "b", "c"], 1).object), { a: { b: { c: 1 } } })
  assert.match(V.setPath({ a: 3 }, ["a", "b"], 1).error, /not an object/)
})

test("unset a path: emptied objects go", () => {
  assert.deepEqual(plain(V.unsetPath({ a: { b: { c: 1 } }, d: 2 }, ["a", "b", "c"])), { object: { d: 2 }, changed: true })
  assert.deepEqual(plain(V.unsetPath({ a: { b: 1, c: 2 } }, ["a", "b"]).object), { a: { c: 2 } })
  assert.equal(V.unsetPath({ a: 1 }, ["b"]).changed, false)
  assert.equal(V.unsetPath({ a: 1 }, ["a", "b"]).changed, false)
})

test("hypr.json → settings.lua", () => {
  const lua = V.hyprLua({ input: { repeat_rate: 30, kb_layout: "us\",br\\\n", natural: true } })
  assert.match(lua, /hl\.config\(\{\n  \["input"\] = \{\n    \["repeat_rate"\] = 30,/)
  assert.ok(lua.includes('["kb_layout"] = "us\\",br\\\\\\010",'))
  assert.ok(!V.hyprLua({}).includes("hl.config"))
  assert.ok(!V.hyprLua({ input: {} }).includes("hl.config"))
})

test("hypr.json → settings.lua: acceleration \"Default\" (\"\") is left unset", () => {
  const lua = V.hyprLua({ input: { accel_profile: "", kb_variant: "" } })
  assert.ok(!lua.includes("accel_profile"), lua)
  assert.ok(lua.includes('["kb_variant"] = ""'), lua)
  assert.ok(!V.hyprLua({ input: { accel_profile: "" } }).includes("hl.config"))
  assert.ok(V.hyprLua({ input: { accel_profile: "flat" } }).includes('["accel_profile"] = "flat"'))
})

test("custom workspace labels become Hyprland default names, only in the custom style", () => {
  const ws = { style: "custom", labels: { "10": "z", "2": " web ", "3": "", "4": "a\"b", "x": "no", "1": "🎵" } }
  assert.equal(V.workspaceRules(ws), [
    'hl.workspace_rule({ workspace = "1", default_name = "🎵" })',
    'hl.workspace_rule({ workspace = "2", default_name = "web" })',
    'hl.workspace_rule({ workspace = "4", default_name = "a\\\"b" })',
    'hl.workspace_rule({ workspace = "10", default_name = "z" })', ""].join("\n"))
  assert.equal(V.workspaceRules({ ...ws, style: "kanji" }), "")
  assert.equal(V.workspaceRules(undefined), "")
  assert.match(V.hyprLua({}, ws), /default_name = "web"/)
  assert.doesNotMatch(V.hyprLua({}, ws), /No overrides|hl\.config/)
  assert.match(V.hyprLua({}, {}), /No overrides/)
})

// task 41b: the main display's rules in settings.lua
test("displays: one persistent rule per main workspace on the main display, none without one", () => {
  const lua = V.displayRules({ primary: "desc:Made Up Panel X0000", primaryWorkspaces: [1, 2, 6, 7] })
  assert.equal(lua, [
    'nagi_display = { primary = "desc:Made Up Panel X0000", workspaces = { 1, 2, 6, 7 }, second = { 3, 4, 5, 8, 9, 10 } }',
    'hl.workspace_rule({ workspace = "1", monitor = "desc:Made Up Panel X0000", persistent = true })',
    'hl.workspace_rule({ workspace = "2", monitor = "desc:Made Up Panel X0000", persistent = true })',
    'hl.workspace_rule({ workspace = "6", monitor = "desc:Made Up Panel X0000", persistent = true })',
    'hl.workspace_rule({ workspace = "7", monitor = "desc:Made Up Panel X0000", persistent = true })', ""].join("\n"))
  assert.equal(V.displayRules({ primary: "", primaryWorkspaces: [1] }), "")
  assert.equal(V.displayRules(undefined), "")
  // a quote can't break out of the string
  assert.ok(V.displayRules({ primary: 'desc:A "B"', primaryWorkspaces: [1] }).includes('"desc:A \\"B\\""'))
  // only whole ids 1–99, each once
  assert.deepEqual(plain(V.primaryWorkspaces({ primaryWorkspaces: [1, "2", 0, 3.5, 100, 4, 4, -1] })), [1, 4])
  assert.deepEqual(plain(V.primaryWorkspaces({})), [])
  // in settings.lua, after the labels; "No overrides." only when there is nothing at all
  const all = V.hyprLua({}, { style: "custom", labels: { 6: "Q" } }, { primary: "HEADLESS-2", primaryWorkspaces: [6] })
  assert.ok(all.indexOf('default_name = "Q"') < all.indexOf('monitor = "HEADLESS-2"'))
  assert.ok(!all.includes("No overrides"))
  assert.ok(V.hyprLua({}, {}, { primary: "", primaryWorkspaces: [1] }).includes("No overrides"))
})
