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
  assert.deepEqual(pages.map(p => p.id), ["general", "appearance", "shortcuts", "input", "displays", "network", "bluetooth", "sound", "power",
    "datetime", "default-apps", "notifications", "bar", "workspaces", "dock", "capture", "advanced", "about"])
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
    { id: "l", type: "button", label: "l", command: "nagi a", confirm: { title: "T", button: "B", destructive: "no" } },
    toggle("m", { themeValue: "dock.magnifyScale" }),
    toggle("n", { automaticCommand: "echo hi" }),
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

test("groups: a user page without one ends System, whatever its order; a sub-page follows its parent", () => {
  const { pages, warnings } = build(shipped(), [
    { id: "mine", title: "Mine", order: 1 },
    { id: "tools", title: "Tools", group: "shell", order: 1 },
    { id: "sub", title: "Sub", parent: "dock" },
    { id: "odd", title: "Odd", group: "nope" },
    { id: "old", title: "Old", parent: "language" }
  ])
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /'odd': group is one of system, shell, nagi/)
  const ids = pages.filter(p => !p.parent).map(p => p.id)
  assert.deepEqual(ids.slice(ids.indexOf("notifications"), ids.indexOf("workspaces")), ["notifications", "mine", "odd", "tools", "bar"])
  const by = id => pages.find(p => p.id === id)
  assert.equal(by("mine").group, "system")
  assert.equal(by("sub").group, "shell")
  assert.equal(by("sub").parent, "dock")
  assert.equal(by("old").parent, "general")
})

test("bad tint and keywords are dropped; style only on a select; keys need a command", () => {
  const { pages, warnings } = build([{ id: "p", title: "P", tint: "red", keywords: "x", sections: [{ id: "s", rows: [
    toggle("a", { style: "themes" }), { id: "k", type: "keys", label: "k" }, { id: "ok", type: "keys", label: "k", command: "nagi keys --caps X" }] }] }])
  assert.equal(warnings.length, 4)
  assert.equal(pages[0].tint, undefined)
  assert.deepEqual(pages[0].sections[0].rows.map(r => r.id), ["ok"])
})

test("the old id `language`: its rows are found on General and Date & time", () => {
  const { pages } = build(shipped())
  assert.equal(P.resolveId("language"), "general")
  assert.equal(P.resolveId("dock"), "dock")
  const at = name => { const f = P.findRow(pages, name); return f && f.page.id + "." + f.row.id }
  assert.equal(at("language.timezone"), "datetime.timezone")
  assert.equal(at("language.language"), "general.language")
  assert.equal(at("language.clock"), "datetime.clock")
  assert.equal(at("language.nope"), null)
  assert.equal(at("language"), null)
  assert.deepEqual(plain(P.rowsOf(P.findPage(pages, "language")).map(r => r.id)), ["language", "timezone", "clock", "weekStart"])
  assert.equal(P.findPage(pages, "nope"), null)
})

test("a user page with the id `language` still changes its rows, where they are now", () => {
  const { pages, warnings } = build(shipped(), [{ id: "language", title: "Idioma", sections: [
    { id: "region", rows: [{ id: "clock", label: "Relógio", after: "" }, { id: "weekStart", hidden: true }, toggle("x"), { id: "language", label: "Idioma" }] },
    { id: "mine", title: "Mine", rows: [toggle("y")] }] }])
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /its title \(ignored\)/)
  assert.ok(!pages.some(p => p.id === "language"))
  const by = id => pages.find(p => p.id === id)
  assert.deepEqual(by("datetime").sections[0].rows.map(r => r.id), ["clock", "timezone", "x"])
  assert.equal(by("datetime").sections[0].rows[0].label, "Relógio")
  assert.equal(by("general").title, "General")
  assert.equal(by("general").sections.find(s => s.id === "language").rows[0].label, "Idioma")
  assert.equal(by("general").sections.find(s => s.id === "mine").rows[0].id, "y")
  const gone = build(shipped(), [{ id: "language", hidden: true }])
  assert.deepEqual(gone.warnings, [])
  assert.ok(!gone.pages.some(p => p.id === "datetime"))
  assert.deepEqual(gone.pages[0].sections.map(s => s.id), ["hotkeys", "session"])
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

test("when, optional, prompt and detached are checked", () => {
  const button = extra => ({ id: "b", type: "button", label: "b", command: "nagi x {value}", ...extra })
  const bad = [
    toggle("a", { when: "b" }), toggle("a", { when: { row: "b", is: [] } }), toggle("a", { optional: true }),
    button({ prompt: {} }), button({ prompt: { placeholder: "Text" }, command: "nagi x" }), button({ detached: "yes" })
  ]
  for (const row of bad) {
    const { pages, warnings } = build(page([row]))
    assert.equal(warnings.length, 1, JSON.stringify(row))
    assert.equal(P.rowsOf(pages[0]).length, 0)
  }
  const good = [toggle("a", { when: { row: "b", is: ["on"] } }), button({ prompt: { placeholder: "Text" }, detached: true, requires: ["sh"], optional: true })]
  assert.deepEqual(build(page(good)).warnings, [])
})

test("every `when` of the shipped pages names a row of its page and values it can have", () => {
  for (const p of build(shipped()).pages)
    for (const item of [...p.sections, ...P.rowsOf(p)].filter(x => x.when)) {
      const by = P.rowsOf(p).find(r => r.id === item.when.row)
      assert.ok(by, p.id + ": " + item.when.row)
      const can = by.type === "toggle" ? ["on", "off"] : by.options.map(o => String(o.value ?? o))
      for (const v of item.when.is) assert.ok(can.includes(String(v)), p.id + "." + item.id + ": " + v)
    }
})
