// shell/settings/js/pages.js, and the shipped pages
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { load, plain } from "../dock/load.mjs"

const P = load("settings/js/pages.js")
const V = load("settings/js/values.js")
const M = load("js/merge.js")

const dir = new URL("../../default/nagi/settings-pages/", import.meta.url)
const shipped = () => readdirSync(dir).map(n => JSON.parse(readFileSync(new URL(n, dir), "utf8")))
const build = (base, user = []) => {
  const warnings = []
  const pages = P.build(base, user, m => warnings.push(m))
  return { pages: plain(pages), warnings }
}
const page = rows => [{ id: "p", title: "P", sections: [{ id: "s", rows }] }]
const toggle = (id, extra = {}) => ({ id, type: "toggle", label: id, key: "dock." + id, ...extra })

test("the shipped pages: no warnings, in order, every key's default valid", () => {
  const { pages, warnings } = build(shipped())
  assert.deepEqual(warnings, [])
  assert.deepEqual(pages.map(p => p.id), ["network", "bluetooth", "sound", "displays", "appearance", "dock", "bar", "workspaces", "notifications",
    "capture", "input", "power", "language", "default-apps", "about"])
  for (const p of pages)
    for (const row of P.rowsOf(p)) {
      if (row.type === "link" && row.page) assert.ok(pages.some(q => q.id === row.page), row.page)
      const key = row.key && P.parseKey(row.key)
      // hypr keys have no repo default: Hyprland's own value shows (never a design value here)
      if (!key || row.optionsCommand || key.file === "hypr") continue
      const defaults = JSON.parse(readFileSync(new URL("../../default/nagi/" + key.file + ".json", import.meta.url), "utf8"))
      const v = V.getPath(M.deepMerge(defaults, {}), key.path)
      if (v !== undefined) assert.ok(!V.parseValue(row, V.formatValue(row, v)).error, row.key)
    }
})

test("keys name a known config file", () => {
  assert.deepEqual(plain(P.parseKey("settings.osd.capsLock")), { file: "settings", path: ["osd", "capsLock"] })
  for (const bad of ["dock", "bar.left", "dock..a", "dock.__proto__", "dock.constructor", "../x.y", 3])
    assert.equal(P.parseKey(bad), null, String(bad))
})

test("user pages merge by id: fields, rows anywhere, hidden, after, new ones", () => {
  const base = [
    { id: "a", title: "A", order: 1, sections: [{ id: "s", title: "S", rows: [toggle("x"), toggle("y")] }] },
    { id: "b", title: "B", order: 2, sections: [{ id: "s", rows: [toggle("z")] }] }
  ]
  const { pages, warnings } = build(base, [
    { id: "a", title: "Mine", sections: [{ id: "s", rows: [{ id: "x", label: "Ex", after: "y" }, toggle("w", { after: "" })] }] },
    { id: "b", hidden: true },
    { id: "c", title: "C", order: 0, view: "displays" }
  ])
  assert.deepEqual(warnings, [])
  assert.deepEqual(pages.map(p => p.title), ["C", "Mine"])
  assert.deepEqual(pages[1].sections[0].rows.map(r => r.id), ["w", "y", "x"])
  assert.equal(pages[1].sections[0].rows[2].label, "Ex")
  assert.equal(base[0].title, "A")
})

test("a user row can turn a key row into a command row", () => {
  const { pages, warnings } = build(page([toggle("x")]),
    [{ id: "p", sections: [{ id: "s", rows: [{ id: "x", get: "nagi a", set: "nagi a {value}" }] }] }])
  assert.deepEqual(warnings, [])
  assert.equal(pages[0].sections[0].rows[0].key, undefined)
})

test("bad rows are dropped with a warning", () => {
  const bad = [
    { id: "a", type: "knob", label: "a" },
    toggle("b", { key: "bar.x" }),
    { id: "c", type: "toggle", label: "c" },
    { id: "d", type: "toggle", label: "d", get: "nagi a", set: "nagi a" },
    { id: "e", type: "button", label: "e", command: "rm -rf /" },
    { id: "f", type: "select", label: "f", key: "dock.f", options: [] },
    { id: "g", type: "slider", label: "g", key: "dock.g", min: 2, max: 1, step: 1 },
    { id: "h", type: "link", label: "h" },
    { id: "i", type: "info", label: "i" },
    toggle("k", { detailCommand: "echo hi" }),
    { id: "j", type: "button", label: "j", command: "nagi a", confirm: true },
    toggle("ok"), toggle("ok", { label: "again" })
  ]
  const { pages, warnings } = build(page(bad))
  assert.deepEqual(pages[0].sections[0].rows.map(r => r.id), ["ok"])
  // the second "ok" is the same row (merged by id), not another one
  assert.equal(pages[0].sections[0].rows[0].label, "again")
  assert.equal(warnings.length, bad.length - 2)
})

test("a missing parent: top level, with a warning", () => {
  const { pages, warnings } = build([{ id: "p", title: "P", parent: "gone" }])
  assert.equal(pages[0].parent, undefined)
  assert.equal(warnings.length, 1)
})

test("findRow: by key, else page.row", () => {
  const { pages } = build(shipped())
  assert.equal(P.findRow(pages, "dock.autohide").row.id, "autohide")
  assert.equal(P.findRow(pages, "dock.restore-to").row.key, "dock.restoreTo")
  assert.equal(P.findRow(pages, "notifications.dnd").row.type, "toggle")
  assert.equal(P.findRow(pages, "dock.nothing"), null)
})

test("the shipped pages: section ids and row ids unique in each file (a twin would merge into the first)", () => {
  for (const p of shipped()) {
    const sections = (p.sections || []).map(s => s.id)
    assert.equal(new Set(sections).size, sections.length, p.id + ": " + sections)
    const rows = (p.sections || []).flatMap(s => s.rows.map(r => r.id))
    assert.equal(new Set(rows).size, rows.length, p.id + ": " + rows)
  }
})
