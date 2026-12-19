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
import { request, say, REPO } from "../../lib/files.mjs"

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
  const base = { id: node.id, title: node.label, icon: node.icon || "apps", section: node.section || "",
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

function items() {
  const t = tree()
  const level = req.command === "nagi" || !t.byId[req.command] ? t.root : t.byId[req.command]
  const q = String(req.query || "").trim()
  const out = q === "" ? level.children.map(c => item(c, t.byId, "")) : search(level, q, t.byId)
  for (const w of warnings) console.error("nagi menu: " + w)
  return { items: out.filter(Boolean) }
}

if (import.meta.url === "file://" + process.argv[1]) {
  try {
    if (req.context === "action") say({ notice: "Nothing to do", close: false })
    else say(plain(items()))
  } catch (err) {
    console.error(String(err && err.stack || err))
    process.exit(1)
  }
}
