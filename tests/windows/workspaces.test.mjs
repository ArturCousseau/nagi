// shell/windows/js/workspaces.js: labels, the overview's strip, typed targets
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const W = load("windows/js/workspaces.js")

test("label: kanji 1–10, names beyond, numbers on request", () => {
  assert.equal(W.label(1, "1", { style: "kanji" }), "一")
  assert.equal(W.label(10, "10", { style: "kanji" }), "十")
  assert.equal(W.label(11, "11", { style: "kanji" }), "11")
  assert.equal(W.label(-1337, "web", { style: "kanji" }), "web")
  assert.equal(W.label(3, "3", { style: "numbers" }), "3")
  assert.equal(W.label(-1337, "web", { style: "numbers" }), "web")
})

test("newId: after the highest; past ten, the lowest free kanji", () => {
  assert.equal(W.newId([]), 1)
  assert.equal(W.newId([1, 3]), 4)
  assert.equal(W.newId([1, 10]), 2)
  assert.equal(W.newId([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 11)
})

test("strip: numbered, named, no special, then new", () => {
  const ws = [{ id: 3, name: "3" }, { id: -98, name: "special:minimized" }, { id: -1337, name: "web" }, { id: 1, name: "1", monitor: "eDP-1" }]
  const wins = [{ address: "a", workspaceId: 1 }, { address: "b", workspaceId: -98, minimized: true }, { address: "c", workspaceId: -1337 }]
  const s = plain(W.strip(ws, wins, 3, { style: "kanji" }))
  assert.deepEqual(s.map(e => [e.target, e.label, e.windows.length, e.current, e.isNew]), [
    ["1", "一", 1, false, false], ["3", "三", 0, true, false], ["name:web", "web", 1, false, false], ["4", "四", 0, false, true]
  ])
})

test("parseTarget", () => {
  const t = a => plain(W.parseTarget(a, "2", 4))
  assert.deepEqual(t("3"), { target: "3", error: "" })
  assert.deepEqual(t("current"), { target: "2", error: "" })
  assert.deepEqual(t("new"), { target: "4", error: "" })
  assert.equal(t("name:web").target, "name:web")
  for (const bad of ["", "0", "x", "special:minimized", "1\"}) os.exit(", "-1"]) assert.notEqual(t(bad).error, "", bad)
})

test("custom labels: the id's own text, else its number", () => {
  const opts = { style: "custom", labels: { "1": " web ", "2": "", "3": "🎵" } }
  assert.equal(W.label(1, "1", opts), "web")
  assert.equal(W.label(2, "2", opts), "2")
  assert.equal(W.label(3, "3", opts), "🎵")
  assert.equal(W.label(4, "4", opts), "4")
  assert.equal(W.label(12, "12", opts), "12")
  assert.equal(W.label(-1337, "mail", opts), "mail")
  assert.equal(W.label(1, "1", { style: "custom" }), "1")
})

test("the list layout: 1 to shown, then the ones in use above, named last", () => {
  const ws = (id, windows = 0, active = false, name = String(id)) => ({ id, name, windows, active })
  const list = W.listed([ws(2, 1), ws(6), ws(7, 2), ws(9, 0, true), ws(-1337, 1, false, "mail"),
    ws(-98, 1, false, "special:minimized")], 5)
  assert.deepEqual(plain(list).map(w => w.id), [1, 2, 3, 4, 5, 7, 9, -1337])
  assert.deepEqual(plain(W.listed([ws(2), ws(3, 1)], 4, [1, 4, 5])).map(w => w.id), [1, 3, 4])   // 2 and 3 removed, 3 in use
  assert.deepEqual(plain(W.listed([], 2)), [{ id: 1, name: "1" }, { id: 2, name: "2" }])
})
