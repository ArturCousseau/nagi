// shell/settings/js/shortcuts.js: the Shortcuts table's rows and cursor
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const T = load("settings/js/shortcuts.js")
const row = (o) => Object.assign({ name: "x", category: "Apps", keys: "SUPER + X", caps: ["Super", "X"], alias: "", editable: true,
  origin: "nagi", changed: false }, o)

test("filter: every word, in name, category, caps and alias; the category", () => {
  const rows = [row({ name: "Terminal" }), row({ name: "Lock the screen", category: "Nagi" }), row({ name: "Emoji", alias: "em", origin: "launcher" })]
  assert.deepEqual(plain(T.filter(rows, "lock screen", "")).map(r => r.name), ["Lock the screen"])
  assert.deepEqual(plain(T.filter(rows, "em", "")).map(r => r.name), ["Emoji"])
  assert.deepEqual(plain(T.filter(rows, "", "Nagi")).map(r => r.name), ["Lock the screen"])
  assert.deepEqual(plain(T.categories(rows)).map(c => c.value), ["", "Apps", "Nagi"])
})

test("cells: alias for launcher commands, ↺ when changed, none on a read only row", () => {
  assert.deepEqual(plain(T.cells(row({}))), ["keys", "check"])
  assert.deepEqual(plain(T.cells(row({ origin: "launcher", changed: true }))), ["alias", "revert", "keys", "check"])
  assert.deepEqual(plain(T.cells(row({ keys: "" }))), ["keys"])
  assert.deepEqual(plain(T.cells(row({ editable: false }))), [])
  assert.equal(T.cellFor(row({}), "alias"), "keys")
  assert.equal(T.stepCell(row({}), "keys", 5), "check")
})
