// shell/settings/js/shortcuts.js: the Shortcuts page's groups, lines, search, boxes and cells
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { cpSync } from "node:fs"
import { join } from "node:path"
import { load, plain } from "../dock/load.mjs"
import { repo, world, live, install } from "../keys/world.mjs"

const T = load("settings/js/shortcuts.js")
const row = (o) => Object.assign({ id: "x", name: "x", category: "Apps", keys: "SUPER + X", caps: ["Super", "X"], alias: "", editable: true,
  enabled: true, origin: "nagi", changed: false, missing: false, reason: "" }, o)
const line = o => ({ kind: "row", id: (o || {}).id || "x", row: row(o) })
const placed = groups => groups.flatMap(t => t.groups.flatMap(g => g.rows.map(r => [r.id, t.id, g.id])))

test("every shortcut of `nagi keys list` is in one group, once, and none in Other", () => {
  const w = world(live([[64, "F12", "Mine"]]))
  install(w)
  cpSync(join(repo, "tests/fake-apps/applications"), join(w.h, "data/applications"), { recursive: true })
  const rows = JSON.parse(w.nagi("list", "--json").stdout)
  const got = placed(plain(T.tree(rows, {})))
  w.done()
  assert.ok(rows.length > 60)
  assert.deepEqual(got.map(g => g[0]).sort(), rows.map(r => r.id).sort())
  assert.deepEqual(got.filter(g => g[2] === "other"), [])
  assert.equal(got.find(g => /mine/i.test(g[0]) || g[1] === "user")[1], "user")
  assert.ok(got.some(g => g[2].startsWith("launcher-commands:")), "an extension of the user's has a group of its own")
})

test("a bind no group names goes to Other; an empty group isn't there", () => {
  const groups = plain(T.tree([row({ id: "new-one" })], {}))
  assert.deepEqual(groups.map(t => [t.id, t.groups.map(g => g.id)]), [["system", ["other"]]])
})

test("Apps: one list, the last group, open at first; the default apps first and marked, then every installed one by name", () => {
  const rows = T.withApps([row({ id: "terminal", name: "Terminal" }), row({ id: "browser", name: "Browser" }),
    row({ id: "app/b", name: "Beta", origin: "app", icon: "b", enabled: false }), row({ id: "window.close", name: "Close" })],
    [{ id: "z", name: "Zed", icon: "z" }, { id: "g", name: "Ghostty", icon: "gt" }, { id: "b", name: "Beta", icon: "b" }, { id: "a", name: "Alpha", icon: "a" }])
  const using = { terminal: { id: "g.desktop", name: "Ghostty", icon: "gt" } }
  const l = plain(T.lines(T.tree(rows, using), T.openAtFirst(), ""))
  assert.deepEqual(l.map(x => x.key), ["top:tiling", "top:apps", "row:terminal", "row:browser", "row:app/a", "row:app/b", "row:app/z"])
  assert.deepEqual([l[2].row.name, l[2].row.uses, l[2].row.appIcon], ["Ghostty", "Default terminal", "gt"])
  assert.deepEqual([l[3].row.name, l[3].row.uses], ["Browser", ""], "nothing in use: the role's own name")
  assert.equal(l[1].off, 1, "an app with no key isn't off")
  assert.deepEqual(plain(T.cells(l[4])), ["keys"])
  assert.equal(new Set(l.map(x => x.key)).size, l.length)
  // a default app with a key of its own too has both rows
  const both = T.tree(T.withApps([row({ id: "terminal" }), row({ id: "app/g", name: "Ghostty", origin: "app", icon: "gt" })], []), using)
  assert.deepEqual(placed(plain(both)).map(x => x[0]), ["terminal", "app/g"])
})

test("search: name, app, group and key; what it finds is open; nothing found", () => {
  const rows = [row({ id: "terminal", name: "Terminal", keys: "SUPER + RETURN", caps: ["Super", "↵"] }),
    row({ id: "browser", name: "Browser", keys: "SUPER + SHIFT + RETURN", caps: ["Super", "Shift", "↵"] }),
    row({ id: "window.close", name: "Close window", keys: "SUPER + W", caps: ["Super", "W"] }),
    row({ id: "lock", name: "Lock", keys: "CTRL + ALT + SUPER + L", caps: ["HYPR", "L"] })]
  const groups = T.tree(rows, { terminal: { id: "g", name: "Ghostty", icon: "" } })
  const find = q => plain(T.lines(groups, {}, q)).filter(l => l.kind === "row").map(l => l.id)
  assert.deepEqual(find("ghost"), ["terminal"])
  assert.deepEqual(find("tiling"), ["window.close"])
  assert.deepEqual(find("super shift"), ["browser"])
  assert.deepEqual(find("super + w"), ["window.close"])
  assert.deepEqual(find("hypr"), ["lock"])
  assert.deepEqual(find("super enter"), ["terminal", "browser"])
  assert.deepEqual(find("zzz"), [])
  assert.deepEqual(plain(T.lines(groups, {}, "zzz")), [])
  assert.ok(plain(T.lines(groups, {}, "ghost")).every(l => l.kind === "row" || l.open))
})

test("a small group's box: three states; on turns all off, the others turn on what is off", () => {
  const on = row({ id: "a" }), off = row({ id: "b", enabled: false }), none = row({ id: "c", keys: "" }), fixed = row({ id: "d", editable: false })
  assert.equal(T.stateOf([on, none, fixed]), "on")
  assert.equal(T.stateOf([on, off]), "some")
  assert.equal(T.stateOf([off]), "off")
  assert.equal(T.stateOf([none, fixed]), "")
  assert.deepEqual(plain(T.turnGroup([on, none, fixed])), { verb: "off", ids: ["a"] })
  assert.deepEqual(plain(T.turnGroup([on, off])), { verb: "on", ids: ["b"] })
  assert.equal(T.leftOff([{ id: "b", name: "Files", reason: "SUPER + W is used by Close window" }]), "Left off: Files (SUPER + W is used by Close window)")
})

test("cells, as on screen: ↺ when changed, key, box; none on a fixed row; remove on an app that is gone", () => {
  assert.deepEqual(plain(T.cells(line({}))), ["keys", "check"])
  assert.deepEqual(plain(T.cells(line({ changed: true }))), ["revert", "keys", "check"])
  assert.deepEqual(plain(T.cells(line({ changed: true, origin: "app" }))), ["keys", "check"])
  assert.deepEqual(plain(T.cells(line({ keys: "" }))), ["keys"])
  assert.deepEqual(plain(T.cells(line({ editable: false }))), [])
  assert.deepEqual(plain(T.cells(line({ missing: true }))), ["remove"])
  assert.equal(T.cellFor(line({}), "revert"), "keys")
  assert.equal(T.stepCell(line({}), "keys", 5), "check")
})

test("the header's command; an odd id is quoted", () => {
  assert.equal(T.hint(line({ id: "terminal" }), "keys"), "nagi keys set terminal 'SUPER + X'")
  assert.equal(T.hint(line({ id: "terminal" }), "check"), "nagi keys off terminal")
  assert.equal(T.hint(line({ id: "app/it's $(x)" }), "revert"), "nagi keys reset 'app/it'\\''s $(x)'")
  assert.equal(T.hint({ kind: "group", state: "on", rows: ["a", "b", "c"].map(id => row({ id })) }, "keys"), "nagi keys off a b …")
})
