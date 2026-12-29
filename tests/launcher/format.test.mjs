// The launcher's plain JS (shell/launcher/js): the manifest, actions, items, search, nav
// and view, as the shell and bin/nagi-launcher.mjs use them.
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load, plain } from "../dock/load.mjs"

const M = load("launcher/js/manifest.js")
const A = load("launcher/js/actions.js")
const I = load("launcher/js/items.js")
const S = load("launcher/js/search.js")
const N = load("launcher/js/nav.js")
const V = load("launcher/js/view.js")

const entry = (manifest, more = {}) => Object.assign({ id: "demo", source: "user", dir: "/x/demo", manifest, missing: [], error: "", overrides: "" }, more)
const ok = (manifest, more) => {
  const p = M.parse(entry(manifest, more))
  assert.ok(p.ext, p.error)
  return p
}

test("a manifest with defaults", () => {
  const { ext, warnings } = ok({ name: "Demo", commands: [{ id: "list", name: "Demo List" }] })
  assert.equal(ext.backend, "/x/demo/backend.sh")
  assert.equal(ext.version, "0.0.0")
  const c = ext.commands[0]
  assert.deepEqual(plain({ key: c.key, mode: c.mode, search: c.search, minQuery: c.minQuery, detail: c.detail, root: c.root, subtitle: c.subtitle }),
    { key: "demo/list", mode: "list", search: "local", minQuery: 0, detail: false, root: false, subtitle: "Demo" })
  assert.equal(warnings.length, 0)
})

test("bad manifests and commands", () => {
  assert.match(M.parse(entry({ commands: [{ id: "a", name: "A" }] })).error, /no name/)
  assert.match(M.parse(entry({ name: "X", commands: [] })).error, /no usable command/)
  assert.match(M.parse(entry({ name: "X", id: "other", commands: [{ id: "a", name: "A" }] })).error, /folder's name/)
  assert.match(M.parse(entry({ name: "X", commands: [{ id: "a", name: "A" }] }, { missing: ["jq"] })).error, /requires jq/)
  assert.match(M.parse(entry(null, { error: "manifest.json is missing" })).error, /missing/)
  const p = ok({ name: "X", commands: [{ id: "a", name: "A", mode: "carousel" }, { id: "b", name: "B" }, { id: "b", name: "B2" }, { id: "Bad", name: "C" }] })
  assert.deepEqual(plain(p.ext.commands.map(c => c.id)), ["b"])
  assert.equal(p.warnings.length, 3)
})

test("builtin backends are the shell's own only", () => {
  const m = { name: "Apps", backend: "builtin:apps", commands: [{ id: "apps", name: "Apps", root: true }] }
  assert.match(M.parse(entry(m)).error, /builtin/)
  assert.match(M.parse(entry(Object.assign({}, m, { backend: "builtin:nope" }), { source: "native" })).error, /builtin/)
  const { ext } = ok(m, { source: "native" })
  assert.equal(ext.builtin, "apps")
  assert.equal(ext.commands[0].root, true)
})

test("detail only for lists, root only for lists and grids", () => {
  const { ext } = ok({ name: "X", commands: [
    { id: "a", name: "A", mode: "grid", detail: true, root: true },
    { id: "b", name: "B", mode: "action", root: true },
    { id: "c", name: "C", detail: true, search: "backend" }
  ] })
  assert.deepEqual(plain(ext.commands.map(c => [c.detail, c.root, c.minQuery])), [[false, true, 0], [false, false, 0], [true, false, 1]])
})

test("preferences: defaults, the user's valid values, select options", () => {
  const { ext } = ok({ name: "X", commands: [{ id: "a", name: "A" }], preferences: [
    { id: "size", title: "Size", type: "number", default: 3 },
    { id: "mode", title: "Mode", type: "select", options: [{ value: "a" }, { value: "b", title: "B" }] },
    { id: "on", title: "On", type: "toggle" },
    { id: "bad", title: "Bad", type: "colour" }
  ] })
  assert.equal(ext.preferences.length, 3)
  assert.deepEqual(plain(M.preferences(ext, { size: "big", mode: "b", on: true, extra: 1 })), { size: 3, mode: "b", on: true })
  assert.deepEqual(plain(M.preferences(ext, null)), { size: 3, mode: "a", on: false })
})

test("secrets: the variable and the runner in the argv, never a value", () => {
  const { ext } = ok({ name: "X", commands: [{ id: "a", name: "A", timeoutMs: 1500 }], secrets: [{ id: "api-token", title: "Token" }] })
  assert.equal(ext.secrets[0].env, "NAGI_SECRET_API_TOKEN")
  const req = M.request(ext.commands[0], { context: "command", query: "q", preferences: { p: 1 } })
  assert.deepEqual(JSON.parse(req), { command: "a", context: "command", query: "q", filter: "", place: "", limit: 200, preferences: { p: 1 } })
  assert.deepEqual(plain(M.argv(ext, ext.commands[0], req, "/r")), ["/r", "demo", "api-token", "--", "timeout", "--kill-after=1", "1.500", "/x/demo/backend.sh", req])
  const plainExt = ok({ name: "Y", commands: [{ id: "a", name: "A" }] }).ext
  assert.equal(M.argv(plainExt, plainExt.commands[0], "{}", "/r")[0], "timeout")
  const act = JSON.parse(M.request(ext.commands[0], { context: "action", action: "go", item: "i1" }))
  assert.equal(act.action, "go")
  assert.equal(act.item, "i1")
})

test("a run's answer", () => {
  const cmd = { timeoutMs: 300 }
  assert.equal(M.interpret(cmd, 124, "", "").kind, "timeout")
  assert.deepEqual(plain(M.interpret(cmd, 3, "", "boom\nmore")), { error: "exited with 3: boom", kind: "failed" })
  assert.deepEqual(plain(M.interpret(cmd, 3, "", "nagi-launcher-run: secret 'x' is not set")), { error: "secret 'x' is not set", kind: "secret" })
  assert.equal(M.interpret(cmd, 4, "", "nagi-launcher-run: no Secret Service (x)").kind, "no-secret-service")
  assert.equal(M.interpret(cmd, 0, "nope", "").kind, "invalid")
  assert.equal(M.interpret(cmd, 0, "[1]", "").kind, "invalid")
  assert.equal(M.interpret(cmd, 0, '{"items": 3}', "").kind, "invalid")
  assert.deepEqual(plain(M.interpret(cmd, 0, "", "")), { value: {} })
  const many = JSON.stringify({ items: Array.from({ length: 300 }, (_, i) => ({ id: "" + i })) })
  assert.equal(M.interpret(cmd, 0, many, "").value.items.length, 200)
})

test("find a command by ext/cmd or ext", () => {
  const exts = [ok({ name: "X", commands: [{ id: "a", name: "A" }, { id: "b", name: "B" }] }).ext]
  assert.equal(M.find(exts, "demo").cmd.id, "a")
  assert.equal(M.find(exts, "demo/b").cmd.id, "b")
  assert.equal(M.find(exts, "demo/c"), null)
  assert.equal(M.find(exts, "demo/a/x"), null)
  assert.equal(M.find(exts, "nope"), null)
})

test("action keys and caps", () => {
  assert.deepEqual(plain(A.keyCaps("ctrl shift f")), ["Ctrl", "Shift", "F"])
  assert.deepEqual(plain(A.keyCaps("ctrl return")), ["Ctrl", "↵"])
  assert.deepEqual(plain(A.keyCaps("shift f")), [])
  const list = A.list([
    { title: "Open", type: "run", argv: ["nagi", "x"] },
    { title: "Copy", type: "copy", text: "t", key: "ctrl c" },
    { title: "Again", type: "copy", text: "u", key: "ctrl c" },
    { title: "Panel", type: "copy", text: "v", key: "ctrl k" },
    { title: "Go", type: "command", command: "apps/apps", key: "ctrl return" },
    { title: "Bad Go", type: "command", command: "Apps!" },
    { title: "Back", type: "backend", id: "do", key: "alt 1" },
    { title: "No Id", type: "backend" },
    { title: "In", type: "push", items: [] },
    { title: "Nope", type: "launch" }
  ], () => {})
  assert.deepEqual(plain(list.map(a => [a.type, a.key])),
    [["run", ""], ["copy", "ctrl c"], ["copy", ""], ["copy", ""], ["command", "ctrl return"], ["backend", "alt 1"], ["push", ""]])
  assert.equal(A.find(list, true, false, false, "return"), 4)
  assert.equal(A.find(list, false, false, true, "1"), 5)
  assert.deepEqual(plain(A.plan(list[0], "/n")), { type: "run", argv: ["/n", "x"], line: "nagi x" })
  assert.deepEqual(plain(A.plan(list[4], "/n")), { type: "command", command: "apps/apps" })
  assert.deepEqual(plain(A.plan(list[5], "/n")), { type: "backend", id: "do" })
})

test("items from a backend: icon, accessories, drag, detail", () => {
  const warn = []
  const items = I.fromRaws("e/c", [
    { id: "a", title: "A", icon: "theme:firefox", accessories: ["Text", { text: "2 GB", mono: true }, { keys: ["Ctrl", "V"] }, "4th"],
      drag: { file: "/tmp/a b.txt" }, detail: { text: "x", metadata: [{ label: "L", value: "v" }, { value: "no label" }] },
      actions: [{ title: "Copy", type: "copy", text: "a" }] },
    { id: "b", title: "B", icon: "/p.png", drag: { image: "/p.png" }, image: "/p.png", actions: [{ title: "C", type: "copy", text: "b" }] },
    { id: "c", title: "C", icon: "Bad Name", drag: { text: "hi" }, actions: [{ title: "C", type: "copy", text: "c" }] },
    { id: "a", title: "dup", actions: [{ title: "C", type: "copy", text: "c" }] },
    { id: "d", title: "D", actions: [] },
    { title: "no id" }
  ], A.list, m => warn.push(m))
  assert.deepEqual(plain(items.map(i => [i.key, i.icon.kind, i.drag && i.drag.kind])), [["e/c/a", "theme", "file"], ["e/c/b", "path", "image"], ["e/c/c", "glyph", "text"]])
  assert.equal(items[0].accessories.length, 3)
  assert.deepEqual(plain(items[0].detail.metadata), [{ label: "L", value: "v" }])
  assert.equal(items[2].icon.name, "apps")
  assert.equal(warn.length, 2)
  assert.deepEqual(plain(I.mime(items[0].drag, null)), { "text/uri-list": "file:///tmp/a%20b.txt\r\n", "x-special/gnome-copied-files": "copy\nfile:///tmp/a%20b.txt", "application/x-kde-cutselection": "0", "text/plain": "/tmp/a b.txt" })
  assert.deepEqual(plain(I.mime(items[2].drag, null)), { "text/plain": "hi" })
  assert.deepEqual(Object.keys(I.mime(items[1].drag, new ArrayBuffer(4))), ["image/png", "text/uri-list", "x-special/gnome-copied-files"])
  assert.deepEqual(Object.keys(I.mime(items[1].drag, null)), ["text/uri-list", "x-special/gnome-copied-files", "application/x-kde-cutselection", "text/plain"])
})

test("commands and apps as items", () => {
  const { ext } = ok({ name: "Clip", commands: [{ id: "history", name: "Clipboard History" }, { id: "clear", name: "Clear", mode: "action" }] })
  const h = I.fromCommand(ext, ext.commands[0], ["HYPR", "V"])
  assert.equal(h.subtitle, "Clip")
  assert.deepEqual(plain(h.accessories[0]), { text: "Command", mono: false, keys: ["HYPR", "V"], icon: "" })
  assert.deepEqual(plain(h.actions.map(a => [a.type, a.command || a.id])), [["command", "demo/history"], ["copy", "copy"]])
  assert.equal(I.fromCommand(ext, ext.commands[1], []).actions[0].type, "backend")
  const app = I.fromApp({ id: "foot", name: "Foot", genericName: "Terminal", keywords: ["shell"], icon: "foot" }, "/usr/share/applications/foot.desktop")
  assert.deepEqual(plain(app.actions.map(a => a.id)), ["open", "folder", "pin", "copy-path", "uninstall"])
  const gone = app.actions.at(-1)
  assert.deepEqual(plain([gone.argv, gone.key, gone.confirm]), [["nagi", "remove", "app", "foot", "--terminal"], "ctrl shift u", null])
  // the last row of the ctrl K panel, under the launcher's own, with its own index
  const rows = V.panel(app, "", [{ id: "forget", title: "Remove from Recent", key: "ctrl shift x", icon: "history" }])
  assert.deepEqual(plain(rows.map(r => [r.id, r.index, r.group])), [["open", 0, 0], ["folder", 1, 1], ["pin", 2, 1], ["copy-path", 3, 1], ["forget", 5, 2], ["uninstall", 4, 3]])
  assert.equal(V.withoutTaken([{ id: "forget", key: "ctrl shift x" }], app.actions)[0].key, "ctrl shift x")
  assert.deepEqual(plain(app.actions[0].argv), ["nagi", "app", "launch", "foot"])
  assert.deepEqual(plain(app.keywords), ["Terminal", "shell"])
  assert.equal(I.fromApp({ id: "x", name: "X" }, "").actions.length, 3)
  // floating or tiling (services/AppModes): after Pin to Dock, only when it is offered
  const mode = I.fromApp({ id: "x", name: "X" }, "", { target: "float", title: "Always Float", notice: "Opens floating", icon: "float" })
  assert.deepEqual(Array.from(mode.actions, a => a.title), ["Open Application", "Pin to Dock", "Always Float", "Uninstall…"])
  assert.equal(mode.actions[2].key, "ctrl t")
  const seen = I.visibleApps([{ id: "a", name: "A" }, { id: "b", noDisplay: true }, { id: "c", hidden: true }, { id: "a", name: "Second A" }, {}])
  assert.deepEqual(plain(seen.map(e => e.name || e.id)), ["A"])
})

test("search: the root ranks by match, then by name; lists keep their order", () => {
  const it = (title, extra = {}) => Object.assign({ title, subtitle: "", keywords: [] }, extra)
  const items = [it("Zed"), it("Zen Browser"), it("Size: Interface", { subtitle: "Nagi Settings" }), it("Lazy"), it("Files", { keywords: ["zebra"] })]
  assert.deepEqual(plain(S.rank(items, "ze").map(h => h.item.title)), ["Zed", "Zen Browser", "Size: Interface", "Files"])
  assert.deepEqual(plain(S.rank(items, "nagi").map(h => h.item.title)), ["Size: Interface"])
  assert.deepEqual(plain(S.rank(items, "zed")[0].ranges), [[0, 3]])
  assert.deepEqual(plain(S.alphabetical(items).map(h => h.item.title)), ["Files", "Lazy", "Size: Interface", "Zed", "Zen Browser"])
  assert.equal(S.filter(items, "zzz", true).length, 0)
  assert.equal(S.filter(items, "zzz", false).length, 5)
  assert.equal(S.rank([it("Café")], "cafe").length, 1)
})

test("nav: levels, Esc back then close, filters, grid steps", () => {
  let s = N.start("demo/list")
  assert.equal(N.depth(s), 1)
  s = N.setQuery(s, "ab")
  s = N.select(s, 2)
  s = N.pushList(s, "Inside", [])
  assert.equal(N.top(s).kind, "list")
  s = N.back(s)
  assert.deepEqual(plain([N.top(s).query, N.top(s).selected]), ["ab", 2])
  s = N.setFilter(s, "text")
  assert.deepEqual(plain([N.top(s).filter, N.top(s).selected]), ["text", 0])
  let r = N.escape(s)
  assert.equal(r.close, false)
  assert.equal(N.top(r.state).kind, "root")
  assert.equal(N.escape(r.state).close, true)
  assert.equal(N.step(0, -1, 3), 2)
  assert.equal(N.gridStep(1, 4, 6), 5)
  assert.equal(N.gridStep(1, -4, 6), 0)
})

test("view: root sections, list sections, the panel", () => {
  const h = (title, section = "") => ({ item: { title, section, actions: [{ title: "Go", key: "" }, { title: "Copy It", key: "ctrl c" }] }, ranges: [], subtitleRanges: [] })
  const root = V.root(false, [], [], [h("Cmd")], [h("App1"), h("App2")])
  assert.deepEqual(plain(root.map(r => r.type === "section" ? "#" + r.label : r.item.title + r.at)), ["#Commands", "Cmd0", "#Applications", "App11", "App22"])
  const search = V.root(true, [h("A")], [{ label: "Files", hits: [h("F")] }, { label: "Empty", hits: [] }], [], [])
  assert.deepEqual(plain(search.filter(r => r.type === "section").map(r => r.label)), ["Results", "Files"])
  const list = V.list([h("a", "Today"), h("b", "Today"), h("c", "Earlier"), h("d")])
  assert.deepEqual(plain(list.map(r => r.type === "section" ? "#" + r.label : r.item.title)), ["#Today", "a", "b", "#Earlier", "c", "d"])
  assert.equal(V.rowOfItem(list, 2), 4)
  assert.equal(V.primaryLabel(list[1].item), "Go")
  assert.deepEqual(plain(V.panel(list[1].item, "cop").map(p => p.index)), [1])
})

test("tint: the item's, else its command's, else its extension's; an unknown one is ignored", () => {
  const { ext, warnings } = ok({ name: "X", tint: "blue", commands: [{ id: "a", name: "A" }, { id: "b", name: "B", tint: "green" }, { id: "c", name: "C", tint: "red" }] })
  assert.deepEqual(plain(ext.commands.map(c => c.tint)), ["blue", "green", "blue"])
  assert.equal(warnings.length, 1)
  assert.equal(ok({ name: "X", commands: [{ id: "a", name: "A" }] }).ext.commands[0].tint, "neutral")
  assert.equal(I.fromCommand(ext, ext.commands[1], []).icon.tint, "green")
  const actions = [{ title: "C", type: "copy", text: "c" }]
  const warn = []
  const items = I.fromRaws("x/b", [{ id: "1", title: "1", actions }, { id: "2", title: "2", tint: "purple", actions }, { id: "3", title: "3", tint: "red", actions }],
    A.list, m => warn.push(m), "green")
  assert.deepEqual(plain(items.map(i => i.icon.tint)), ["green", "purple", "green"])
  assert.equal(warn.length, 1)
})

test("a place (47b): an item's enter, the level it pushes, the request that carries it", () => {
  const it = I.fromRaw("t/a", { id: "/x", title: "x", enter: "/x", actions: [{ title: "Open", type: "run", argv: ["true"] }] }, A.list)
  assert.equal(it.enter, "/x")
  assert.equal(I.fromRaw("t/a", { id: "y", title: "y", enter: 1, actions: [{ title: "Open", type: "run", argv: ["true"] }] }, A.list).enter, "")
  let s = N.setQuery(N.start("t/a"), "nagi/docs")
  s = N.pushPlace(s, "t/a", it.enter, it.title)
  assert.deepEqual([N.top(s).kind, N.top(s).key, N.top(s).place.id, N.top(s).place.title, N.top(s).query], ["command", "t/a", "/x", "x", ""])
  s = N.back(s)
  assert.deepEqual([N.top(s).place, N.top(s).query], [undefined, "nagi/docs"])
  assert.equal(JSON.parse(M.request({ id: "a" }, { context: "command", place: "/x" })).place, "/x")
  assert.equal(A.keyCaps("tab").join(), "Tab")
})

test("a path's pieces are underlined, its order is the backend's", () => {
  const item = (title, subtitle) => ({ key: title + subtitle, title, subtitle })
  const list = [item("docs", "~/nagi"), item("docs-old", "~/nagi/docs")]
  const hits = S.rankStable(list, "nagi/docs", {}, { [list[1].key]: 9 }, 0)
  assert.equal(hits.map(h => h.item.title).join(), "docs,docs-old")
  assert.equal(JSON.stringify([hits[0].ranges, hits[0].subtitleRanges]), "[[[0,4]],[[2,6]]]")
  assert.equal(S.filter(list, "nagi/docs", true).length, 1)
})

test("a grid's columns, tileRatio and fit (47b), and the tile's pixels in the request", () => {
  const made = c => {
    const r = M.parse({ id: "g", source: "user", dir: "/g", manifest: { name: "G", commands: [Object.assign({ id: "g", name: "G", mode: "grid" }, c)] } })
    return { cmd: r.ext.commands[0], warnings: r.warnings }
  }
  const plain = made({}).cmd
  assert.deepEqual([plain.columns, plain.tileRatio, plain.fit], [0, 0, "cover"])
  const own = made({ columns: 3, tileRatio: "16:10", fit: "contain" })
  assert.deepEqual([own.cmd.columns, own.cmd.tileRatio, own.cmd.fit, own.warnings.length], [3, 1.6, "contain", 0])
  assert.equal(made({ tileRatio: "wide", fit: "crop" }).warnings.length, 2)
  assert.equal(made({ mode: "list", columns: 3 }).cmd.columns, 0)
  assert.equal(JSON.stringify(JSON.parse(M.request(own.cmd, { context: "command", tile: { width: 341, height: 213 } })).tile), '{"width":341,"height":213,"store":""}')
  const thumbs = made({ thumbnails: true })
  assert.equal(thumbs.warnings.length, 0)
  assert.equal(JSON.parse(M.request(thumbs.cmd, { context: "command", tile: { width: 9, height: 9 } })).tile.store, "g-g")
  assert.equal("tile" in JSON.parse(M.request(plain, { context: "command" })), false)
})
