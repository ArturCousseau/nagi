#!/usr/bin/env node
// The Nagi menu as a launcher extension (45d): the tree of default/nagi/menu.json with the
// user's <config>/menu.json merged over it by id (js/merge.js: hidden, after, new nodes), as
// lists that open one inside the other. Empty search: the level (a category opens its list,
// a command runs); a search: every command of the tree whose name, hint or path matches, the
// way the old menu's global search did. The commands `capture` and `toggle` are the same tree
// opened on that category (hidden: `nagi launcher open nagi/capture`).
// Apps are not here: the "Apps" node opens the launcher's own Applications command.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { homedir } from "node:os"
import vm from "node:vm"
import { fileURLToPath } from "node:url"
import { dirname } from "node:path"
import { spawnSync } from "node:child_process"
import { request, say, REPO, NAGI } from "../../lib/files.mjs"

const here = dirname(fileURLToPath(import.meta.url))
const req = request()

function pure(rel, base = here) {
  const ctx = vm.createContext({ console })
  vm.runInContext(readFileSync(join(base, rel), "utf8"), ctx, { filename: rel })
  return ctx
}
const Merge = pure("js/merge.js")
const Tree = pure("js/tree.js")
const Command = pure("js/command.js", join(REPO, "shell"))

const HOME = process.env.HOME || homedir()
const CONFIG = process.env.NAGI_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(HOME, ".config"), "nagi")

function readJson(file) {
  try { return JSON.parse(readFileSync(file, "utf8")) } catch { return undefined }
}

const warnings = []
const warn = m => warnings.push(m)

// the merged tree → { root, byId }
export function tree() {
  const base = readJson(process.env.NAGI_MENU_DEFAULT || join(REPO, "default/nagi/menu.json"))
  const user = readJson(join(CONFIG, "menu.json"))
  const items = Merge.mergeTree(base ? base.items : [], user ? user.items : undefined, warn)
  return Tree.build(items, [], warn, [])
}

const COPY = { title: "Copy Command", type: "copy", key: "ctrl c" }
const plain = v => JSON.parse(JSON.stringify(v))

// a node → an item. Categories open a list (a push); the apps node opens Applications
// `where`: a search result says in which categories it is ("Configure › Display"); in its own list it doesn't
function item(node, byId, where) {
  const base = { id: node.id, title: node.label, icon: node.icon || "apps", tint: node.tint || undefined, section: node.section || "",
                 keywords: node.keywords || [] }
  if (node.source === "apps")
    return { ...base, subtitle: node.hint, accessories: [{ icon: "chevron-right" }],
             actions: [{ title: "Open Applications", type: "command", command: "apps/apps" }] }
  if (node.kind === "category")
    return { ...base, subtitle: node.hint || "", accessories: [{ icon: "chevron-right" }],
             actions: [{ title: "Open", type: "push", listTitle: node.label, items: node.children.map(c => item(c, byId, "")) },
                       { title: "Copy Command", type: "copy", text: "nagi launcher open nagi/" + (node.id === "capture" || node.id === "toggle" ? node.id : "nagi"), key: "ctrl c" }] }
  const r = Command.resolve(node.command, "nagi", HOME)
  if (r.error) return null
  return { ...base, subtitle: where,
           accessories: [{ text: node.detail || node.command, mono: true }],
           actions: [{ title: "Run Command", type: "run", argv: r.argv },
                     { ...COPY, text: node.command }] }
}

const fold = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

// the old menu's global search: every word of the query in the name, the keywords, the hint or the path
function search(root, q, byId) {
  const words = fold(q).split(/\s+/).filter(Boolean)
  const out = []
  const walk = (node, path) => {
    for (const c of node.children) {
      if (c.source === "apps") continue
      const trail = path.concat(c.label)
      const hay = fold([c.label, (c.keywords || []).join(" "), c.hint || "", path.join(" ")].join(" "))
      const own = fold(c.label)
      if (words.every(w => hay.includes(w))) {
        const it = item(c, byId, path.join(" › "))
        if (it) out.push({ it, s: words.every(w => own.includes(w)) ? (own.startsWith(words[0]) ? 0 : 1) : 2, at: out.length })
      }
      if (c.kind === "category") walk(c, trail)
    }
  }
  walk(root, [])
  out.sort((a, b) => a.s - b.s || a.at - b.at)
  return out.map(x => x.it)
}

// The root commands (45d2): not in the tree, they are searched from the root by name.
// Power ones run what the power menu runs: Lock and Suspend at once, the rest through the shell's confirmation dialog.
export const ACTIONS = {
  lock: ["system", "lock"],
  suspend: ["system", "suspend"],
  restart: ["power", "confirm", "reboot"],
  shutdown: ["power", "confirm", "poweroff"],
  logout: ["power", "confirm", "logout"],
  "clear-recent": ["launcher", "recent", "clear"],
  about: ["about"]
}

const CURRENT = { text: "■" }  // the square of what is in use

function nagi(...args) {
  const r = spawnSync(NAGI, args, { encoding: "utf8", timeout: 3000 })
  return { ok: r.status === 0, out: String(r.stdout || ""), err: String(r.stderr || "").trim() }
}

function failure(r, what) {
  return { error: what + ": " + (r.err || "nothing came back") }
}

// Switch Theme: `nagi theme list --json`; ↵ applies with `nagi theme set`
export function themes() {
  const r = nagi("theme", "list", "--json")
  let list
  try { list = JSON.parse(r.out) } catch { list = null }
  if (!r.ok || !Array.isArray(list)) return failure(r, "nagi theme list")
  return { items: list.map(t => ({
    id: t.value, title: t.label || t.value, icon: "pencil", keywords: [t.value],
    accessories: t.current ? [CURRENT] : [],
    actions: [{ title: "Apply Theme", type: "run", argv: ["nagi", "theme", "set", t.value] }] })) }
}

// Change Wallpaper: Nagi's own pictures (and the ones the user added), and the theme's own
export function wallpapers() {
  const r = nagi("theme", "wallpaper", "--list", "--json")
  let list
  try { list = JSON.parse(r.out) } catch { list = null }
  if (!r.ok || !Array.isArray(list)) return failure(r, "nagi theme wallpaper --list")
  const shown = list.filter(w => w && w.origin !== "reference" && !w.missing)
  const own = shown.find(w => w.default)
  const out = [{ id: "default", title: "Use Theme Default", icon: "pencil", keywords: ["wallpaper", "reset", "theme"],
    accessories: own && own.current ? [CURRENT] : [],
    actions: [{ title: "Use Theme Default", type: "run", argv: ["nagi", "theme", "wallpaper", "default"] }] }]
  for (const w of shown)
    out.push({ id: w.path, title: w.name, icon: "image", subtitle: w.origin === "custom" ? "Yours" : "",
      accessories: w.current ? [CURRENT] : [],
      actions: [{ title: "Set Wallpaper", type: "run", argv: ["nagi", "theme", "wallpaper", w.path] }] })
  return { items: out }
}

function runAction(command) {
  const r = nagi(...ACTIONS[command])
  return r.ok ? {} : { notice: (r.err || "failed").split("\n")[0], close: false }
}

function items() {
  if (req.command === "theme") return themes()
  if (req.command === "wallpaper") return wallpapers()
  const t = tree()
  const level = req.command === "nagi" || !t.byId[req.command] ? t.root : t.byId[req.command]
  const q = String(req.query || "").trim()
  const out = q === "" ? level.children.map(c => item(c, t.byId, "")) : search(level, q, t.byId)
  for (const w of warnings) console.error("nagi menu: " + w)
  return { items: out.filter(Boolean) }
}

if (import.meta.url === "file://" + process.argv[1]) {
  try {
    if (req.context === "action") say(Object.hasOwn(ACTIONS, req.command) ? runAction(req.command) : { notice: "Nothing to do", close: false })
    else say(plain(items()))
  } catch (err) {
    console.error(String(err && err.stack || err))
    process.exit(1)
  }
}
