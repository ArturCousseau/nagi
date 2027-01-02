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
  // an extra that is done (67a, GitHub) and off: last in Right
  const done = A.groups([a("audio", "right", 1), a("docker", null, null, { wip: true }), a("github", null, null, { collapsible: true, description: "Reviews" })])
  assert.deepEqual(ids(done), [["right", ["audio", "github"]], ["extras", ["docker"]]])
  assert.equal(A.detail(plain(done)[0].items[1]), "Reviews")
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
  const after = plain(A.moved(list(), "docker", "right", 5))
  assert.deepEqual(after.filter(x => x.section === "right").sort((x, y) => x.position - y.position).map(x => x.id),
    ["audio", "battery", "bluetooth", "github", "docker"])
  assert.deepEqual(ids(A.groups(after))[3], ["extras", ["github", "docker"]])
})

// the page's order after a move, as `nagi applet move` would leave it
const after = (l, id, to) => {
  const m = plain(A.lines(l)).find(e => e.id === id).moves[to]
  return plain(A.lines(A.moved(l, id, m.section, m.position))).map(e => e.id)
}

test("the page's list: heads, applets, a line in an empty part; an applet lands on every place it names (47a)", () => {
  const l = list()
  const lines = plain(A.lines(l))
  assert.deepEqual(lines.map(e => e.id), ["#left", "workspaces", "#center", "clock", "#right", "bluetooth", "audio", "battery", "network", "#extras", "docker", "github"])
  const of = id => lines.find(e => e.id === id)
  // a plain one: Left, Center, and right of the ‹; a collapsible one: left of it
  assert.deepEqual(of("clock").places, [1, 2, 3, 5, 6, 7])
  assert.deepEqual(of("bluetooth").places, [1, 2, 3, 4, 5])
  assert.deepEqual(of("network").places, [8])
  assert.deepEqual(of("docker").places, [10, 11])
  for (const id of ["#left", "#right"]) assert.equal(of(id).places.length, 1)
  for (const e of lines) if (e.section) for (const to of e.places) assert.equal(after(l, e.id, to).filter(x => !/empty/.test(x)).indexOf(e.id) >= 0, true)
  // exactly there, whenever no part is left empty
  for (const id of ["audio", "battery"]) for (const to of of(id).places) assert.equal(after(l, id, to)[to], id, id + " to " + to)
  assert.deepEqual(of("audio").moves[4], { section: "center", position: 2 })
})

test("an empty part: a place to go, and the first one there", () => {
  const l = A.moved(list(), "clock", "left", 1)
  const lines = plain(A.lines(l))
  assert.deepEqual(lines.slice(0, 6).map(e => e.id), ["#left", "clock", "workspaces", "#center", "#center-empty", "#right"])
  assert.deepEqual(lines[1].moves[3], { section: "center", position: 1 })
  assert.deepEqual(after(l, "clock", 3).slice(0, 5), ["#left", "workspaces", "#center", "clock", "#right"])
  // nothing at all on the left of the ‹: the end of the part, whatever is there
  const none = [a("audio", "right", 1), a("tray", "left", 1, { collapsible: true })]
  assert.deepEqual(plain(A.lines(none)).find(e => e.id === "tray").moves[4], { section: "right", position: 2 })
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
