// shell/settings/js/applets.js: the Bar page's lists
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const A = load("settings/js/applets.js")
const a = (id, section, position, more = {}) => Object.assign(
  { id, name: id, section, position, defaultSection: "right", fixed: false, wip: false, collapsible: false, source: "repo", status: "loaded", detail: "", description: "" }, more)
const list = () => [
  a("audio", "right", 2), a("battery", "right", 3), a("bluetooth", "right", 4, { collapsible: true }),
  a("clock", "center", 1, { defaultSection: "center" }), a("docker", "right", 1, { wip: true, collapsible: true }), a("example", null, null),
  a("github", "right", 5, { wip: true, collapsible: true }), a("network", null, null, { status: "requires", detail: "missing: nmcli" }),
  a("system", "left", null, { fixed: true }), a("workspaces", "left", 1, { defaultSection: "left" })]
const ids = gs => plain(gs).map(g => [g.id, g.items.map(i => i.id)])

test("groups: the parts in the bar's order, off ones last, extras apart; no fixed one, no template", () => {
  assert.deepEqual(ids(A.groups(list())), [["left", ["workspaces"]], ["center", ["clock"]],
    ["right", ["bluetooth", "audio", "battery", "network"]], ["extras", ["docker", "github"]]])
  const right = plain(A.groups(list()))[2].items
  assert.deepEqual(right.map(i => [i.lo, i.hi]), [[0, 0], [1, 2], [1, 2], [3, 3]])
  assert.deepEqual(ids(A.groups([a("example", null, null, { source: "local" })])), [["right", ["example"]]])
})

test("a move says the place in bar.json, whatever sits between", () => {
  const [, , right, extras] = plain(A.groups(list()))
  assert.equal(A.positionFor(right.items, "audio", 2), 3)
  assert.equal(A.positionFor(right.items, "battery", 1), 2)
  assert.equal(A.positionFor(right.items, "audio", 0), 0)
  assert.equal(A.positionFor(right.items, "network", 2), 0)
  assert.equal(A.positionFor(extras.items, "docker", 1), 5)
  assert.equal(A.positionFor(extras.items, "github", 0), 1)
  const after = plain(A.moved(list(), "docker", 5))
  assert.deepEqual(after.filter(x => x.section === "right").sort((x, y) => x.position - y.position).map(x => x.id),
    ["audio", "battery", "bluetooth", "github", "docker"])
  assert.deepEqual(ids(A.groups(after))[3], ["extras", ["github", "docker"]])
})

test("switching one off and on", () => {
  const off = A.toggled(list(), "audio")
  assert.deepEqual(ids(A.groups(off))[2], ["right", ["bluetooth", "battery", "audio", "network"]])
  assert.equal(off.find(x => x.id === "battery").position, 2)
  const on = A.toggled(off, "audio")
  assert.equal(on.find(x => x.id === "audio").position, 5)
})

test("the line under a name", () => {
  const net = list().find(x => x.id === "network")
  assert.equal(A.detail(net), "missing: nmcli")
  assert.equal(A.detail(a("x", null, null, { wip: true, description: "Containers" })), "Containers · work in progress")
})
