// shell/services/js/appmodes.js: whose window it is and what an app's key does (AppKeys.qml)
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const A = load("services/js/appmodes.js")
const app = o => Object.assign({ id: "obsidian", startupClass: "", exec: "obsidian %U", terminal: false }, o)

test("a window is the app's by its id, StartupWMClass, a learned class or the entries' lookup; whole", () => {
  assert.ok(A.owns(app(), "Obsidian", [], "", []))
  assert.ok(A.owns(app({ startupClass: "obs" }), "obs", [], "", []))
  assert.ok(A.owns(app(), "electron-9", ["electron-9"], "", []))
  assert.ok(A.owns(app(), "md.obsidian", [], "obsidian", []))
  assert.ok(!A.owns(app(), "obsidian-helper", [], "", []))
  assert.ok(!A.owns(app({ terminal: true }), "obsidian", [], "obsidian", []))
})

test("a web app never takes its browser's window; its own class is worked out", () => {
  const web = app({ id: "wa", exec: "/usr/bin/chromium --app=https://x.example/a/b" })
  assert.equal(A.webClass(web.exec), "chrome-x.example__a_b-Default")
  assert.ok(A.owns(web, "chrome-x.example__a_b-Default", [], "", ["chromium"]))
  assert.ok(!A.owns(web, "chromium", ["chromium"], "", ["chromium"]))
  assert.ok(!A.owns(app({ id: "chromium", exec: "chromium" }), "chrome-x.example__a_b-Default", [], "", []))
})

test("none: open; not focused: the last used; focused: the next, round; the only one: stay", () => {
  const w = [{ address: "a", focusedAt: 1 }, { address: "b", focusedAt: 9 }, { address: "c", focusedAt: 3 }]
  const t = (l, active) => plain(A.keyTarget(l, active))
  assert.equal(t([], "x").action, "open")
  assert.equal(t(w, "x").address, "b")
  assert.equal(t(w, "b").address, "c")
  assert.equal(t(w, "c").address, "a")
  assert.equal(t([w[0]], "a").action, "stay")
})

test("the event: only its own; keys.json's apps", () => {
  assert.equal(A.keyEvent("nagi-app,org.x%20y"), "org.x y")
  for (const e of ["nagi-app,", "nagi-app,%zz", "nagi-app,a b", "other,a"]) assert.equal(A.keyEvent(e), "")
  assert.deepEqual(plain(A.keyedApps('{"app/b":{},"app/a":{},"apps/apps":{},"lock":{}}')), ["a", "b"])
  assert.deepEqual(plain(A.keyedApps("{{")), [])
})
