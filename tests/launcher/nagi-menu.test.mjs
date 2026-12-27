// The Nagi menu as an extension (45d), item by item against default/nagi/menu.json (the old
// menu's tree): same nodes, same order, same commands; the user's menu.json still merges
// over it; search; the hidden capture / toggle commands; Favorites in the root.
import "../env-guard.mjs"
import { test, after } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { load, plain } from "../dock/load.mjs"

const repo = fileURLToPath(new URL("../../", import.meta.url))
const Manifest = load("launcher/js/manifest.js")
const View = load("launcher/js/view.js")
const Search = load("launcher/js/search.js")
const Favorites = load("launcher/js/favorites.js")
const Command = load("js/command.js")
const temp = mkdtempSync(join(tmpdir(), "nagi-menu-test-"))
after(() => rmSync(temp, { recursive: true, force: true }))
const tree = JSON.parse(readFileSync(join(repo, "default/nagi/menu.json"), "utf8")).items

let n = 0
function ask(req, userMenu) {
  const w = join(temp, "w" + n++)
  mkdirSync(w)
  if (userMenu) writeFileSync(join(w, "menu.json"), JSON.stringify(userMenu))
  const r = spawnSync(join(repo, "shell/launcher/extensions/nagi/backend.mjs"), [JSON.stringify({ command: "nagi", context: "command", query: "", ...req })],
    { env: { ...process.env, HOME: join(temp, "home"), NAGI_CONFIG_DIR: w }, encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stderr, "")
  return req.whole ? JSON.parse(r.stdout) : JSON.parse(r.stdout).items
}

// every node of the old tree: the new item has its label, section, command (argv) or children, in the same order
function check(nodes, items, trail) {
  assert.deepEqual(items.map(i => i.title), nodes.map(x => x.label), trail + ": the same names in the same order")
  nodes.forEach((node, k) => {
    const it = items[k]
    const at = trail + " › " + node.label
    assert.equal(it.id, node.id, at)
    assert.equal(it.section, node.section || "", at + " section")
    if (node.source === "apps") {
      assert.deepEqual(it.actions[0], { title: "Open Applications", type: "command", command: "apps/apps" }, at)
    } else if (node.children) {
      assert.equal(it.actions[0].type, "push", at)
      assert.equal(it.actions[0].listTitle, node.label)
      check(node.children, it.actions[0].items, at)
    } else {
      assert.equal(it.actions[0].type, "run", at)
      assert.deepEqual(it.actions[0].argv, plain(Command.resolve(node.command, "nagi", process.env.HOME).argv).map((a, i) => i === 0 ? "nagi" : a), at)
      assert.equal(it.actions[1].text, node.command, at + " copy")
      assert.equal(it.accessories[0].text, node.detail || node.command, at + " right side")
    }
  })
}

test("every node of the old menu is there: names, order, sections, commands, copy", () => {
  check(tree, ask({}), "Nagi")
})

test("a search finds nested commands by name, keyword and hint, saying where they are", () => {
  // the backend gives the whole tree once; the launcher searches it, no process per key (47b2)
  const answer = ask({ whole: true })
  const find = q => plain(Search.deep(answer.all, q)).map(h => h.item)
  assert.deepEqual(find("inhibit").map(i => [i.title, i.subtitle]), [["Stay awake", "Toggles"]])
  assert.deepEqual(find("pacman").map(i => [i.title, i.subtitle]), [["Package", "Install"]])
  assert.equal(find("preferences")[0].title, "Settings")
  assert.equal(find("zzqq").length, 0)
  assert.ok(answer.until.some(p => p.endsWith("default/nagi/menu.json")))
})

test("capture and toggle are the same tree opened on that category", () => {
  const cap = ask({ command: "capture" })
  assert.equal(cap.length, tree.find(x => x.id === "capture").children.length)
  assert.equal(cap[0].title, "Open Capture Bar")
  assert.deepEqual(ask({ command: "toggle" }).map(i => i.title), tree.find(x => x.id === "toggle").children.map(x => x.label))
})

test("the user's menu.json still merges over it: hidden, after, a new node", () => {
  const items = ask({}, { items: [{ id: "capture", hidden: true }, { id: "update", after: "capture" },
    { id: "notes", label: "Notes", icon: "pencil", command: "nagi open ~/notes" }] })
  assert.deepEqual(items.map(i => i.title).slice(0, 3), ["Update", "Settings", "Install"])
  assert.ok(!items.some(i => i.title === "Capture"))
  assert.equal(items[items.length - 1].title, "Notes")
  assert.equal(items[items.length - 1].actions[0].argv[0], "nagi")
})

test("a command that is not a nagi command is left out, with a warning on stderr", () => {
  const w = join(temp, "bad")
  mkdirSync(w)
  writeFileSync(join(w, "menu.json"), JSON.stringify({ items: [{ id: "bad", label: "Bad", command: "rm -rf /" }] }))
  const r = spawnSync(join(repo, "shell/launcher/extensions/nagi/backend.mjs"), [JSON.stringify({ command: "nagi", context: "command", query: "" })],
    { env: { ...process.env, NAGI_CONFIG_DIR: w }, encoding: "utf8" })
  assert.equal(r.status, 0)
  assert.ok(!JSON.parse(r.stdout).items.some(i => i.title === "Bad"))
  assert.match(r.stderr, /nagi command/)
})

test("manifest: Nagi Menu is a root command, capture and toggle are hidden ones", () => {
  const dir = join(repo, "shell/launcher/extensions/nagi")
  const r = Manifest.parse({ id: "nagi", dir, source: "native", manifest: JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")), missing: [] })
  assert.equal(r.error || "", "")
  assert.equal((r.warnings || []).length, 0)
  assert.deepEqual([...r.ext.commands.map(c => c.id + ":" + c.hidden)], ["nagi:false", "capture:true", "toggle:true", "theme:false", "wallpaper:false", "lock:false", "suspend:false", "restart:false", "shutdown:false", "logout:false", "clear-recent:false", "about:false"])
})

test("the root shows Favorites first, in the chosen order, and not again below", () => {
  const mk = (key, title) => ({ key, title, actions: [{ title: "Open" }], accessories: [] })
  const cmds = [mk("command:a/a", "A"), mk("command:n/n", "Nagi Menu")]
  const apps = [mk("apps/apps/z", "Zed"), mk("apps/apps/f", "Foot")]
  const favs = Favorites.present(["apps/apps/z", "command:n/n"], cmds.concat(apps)).map(i => ({ item: i, ranges: [], subtitleRanges: [] }))
  const rows = plain(View.root(false, [], [], [{ item: cmds[0] }], [{ item: apps[1] }], favs))
  assert.deepEqual(rows.filter(r => r.type === "section").map(r => r.label), ["Favorites", "Commands", "Applications"])
  assert.deepEqual(rows.filter(r => r.type === "item").map(r => r.item.title), ["Zed", "Nagi Menu", "A", "Foot"])
  // none starred: no Favorites section
  assert.deepEqual(plain(View.root(false, [], [], [{ item: cmds[0] }], [], [])).filter(r => r.type === "section").map(r => r.label), ["Commands"])
})

test("the Hyprland binds: SUPER+SPACE is the launcher, nothing starts or binds Vicinae in the base", () => {
  const binds = readFileSync(join(repo, "default/hypr/bindings.lua"), "utf8")
  assert.match(binds, /"SUPER \+ SPACE", nagi_launcher\(""\)/)
  assert.match(binds, /"SUPER \+ SHIFT \+ SPACE", nagi_launcher\("nagi"\)/)
  assert.match(binds, /SUPER \+ CTRL \+ C", nagi_launcher\("nagi\/capture"\)/)
  const auto = readFileSync(join(repo, "default/hypr/autostart.lua"), "utf8")
  for (const text of [binds, auto.replace(/^--.*$/gm, "")]) assert.doesNotMatch(text.replace(/^--.*$/gm, ""), /vicinae/i)
  const sc = JSON.parse(readFileSync(join(repo, "default/nagi/launcher.json"), "utf8")).shortcuts
  assert.equal(sc["downloads/downloads"], "SUPER + D")
  assert.equal(sc["apps/apps"], "SUPER + A")
})

test("Capture is lean (45d2): the bar, recording, Screenshots, the folder, its Settings page; no copy of the bar's own modes", () => {
  const cap = ask({ command: "capture" })
  assert.deepEqual(cap.map(i => [i.title, i.actions[0].argv.join(" ")]), [
    ["Open Capture Bar", "nagi capture ui"],
    ["Record…", "nagi capture ui --record"],
    ["Screenshots", "nagi launcher open screenshots"],
    ["Recordings Folder", "nagi record folder"],
    ["Capture Settings", "nagi settings open capture"]
  ])
})
