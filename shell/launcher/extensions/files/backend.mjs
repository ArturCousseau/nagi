#!/usr/bin/env node
// Files (45f, 47b): files and folders by name or by path (search.mjs), a folder's contents, and
// with no search the home's folders and the files opened or changed lately. fd (.gitignore
// respected, hidden ones left out unless asked for), or plocate's index when chosen and
// installed. The request is the format's one JSON argument (docs/agents/launcher-extensions.md);
// `place` is the folder that was entered. The launcher cancels a run by stopping its process
// group, fd with it.
// Env (tests): NAGI_FILES_DIR (searched instead of the `include` folders and the home).
import { spawnSync } from "node:child_process"
import { readFileSync, readdirSync, realpathSync, statSync } from "node:fs"
import { basename, dirname, join, relative, sep } from "node:path"
import { request, say, expand, mimeOf, iconFor, fileDetail, tilde, copyFile, trash, restore, now } from "../../lib/files.mjs"
import { HOME, dataRoot, safe } from "../../lib/paths.mjs"
import { parse, match, compare, fold, patterns } from "./search.mjs"

const req = request()
const prefs = req.preferences || {}
const list = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean)
const trim = p => p.length > 1 ? p.replace(/\/+$/, "") : p
const isDir = p => { try { return statSync(p).isDirectory() } catch { return false } }
const within = (path, dir) => path === dir || path.startsWith(dir === sep ? dir : dir + sep)
const INDEX_CAP = 20000
const RECENT_DAYS = [1, 7, 30]
const PER_FOLDER = 3
const hidden = prefs.hidden === true

function roots() {
  const env = expand(process.env.NAGI_FILES_DIR)
  const given = env !== "" ? [env] : list(prefs.include).map(expand).filter(Boolean)
  const all = (given.length ? given : [HOME]).map(trim).map(safe).filter(isDir)
  // one inside another is searched once
  return all.filter((r, i) => !all.some((o, j) => j !== i && within(r, o) && (o !== r || j < i)))
}

// `exclude`: folders (~/x, /x) and plain names
function exclusions() {
  const dirs = []
  const names = []
  for (const e of list(prefs.exclude)) {
    const full = expand(e)
    if (full !== "") dirs.push(trim(full))
    else names.push(trim(e))
  }
  return { dirs, names }
}

const glob = s => s.replace(/[*?[\]{}\\]/g, "\\$&")

function excluded(path, root, ex) {
  return ex.names.includes(basename(path)) || ex.dirs.some(d => d !== root && within(path, d))
}

// the entries of one folder, .gitignore or not → [{ path, name, dir }]
function entries(dir, showHidden) {
  let list
  try {
    list = readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
  return list.filter(e => showHidden || !e.name.startsWith(".")).map(e => {
    const path = join(dir, e.name)
    return { path, name: e.name, dir: e.isDirectory() || (e.isSymbolicLink() && isDir(path)), link: e.isSymbolicLink() }
  })
}

// fd doesn't follow links: a folder right inside a searched one that is a link to somewhere
// else (~/Documents on another disk) is searched too
function linked(root, where, ex) {
  const real = p => { try { return realpathSync(p) } catch { return p } }
  const all = where.map(real)
  return entries(root, hidden).filter(e => e.link && e.dir && !excluded(e.path, root, ex)
    && !all.some(r => within(real(e.path), r) || within(r, real(e.path)))).map(e => e.path)
}

// every search needs at least one word → { found: [{ path, dir }] } or { error }
function withFd(query, root, where, ex) {
  const found = []
  for (const from of [root, ...linked(root, where, ex)]) {
    const args = ["--color=never", "--ignore-case", "--full-path", "--no-require-git", "-0",
                  "--max-results", String(INDEX_CAP)]
    if (hidden) args.push("--hidden", "--exclude", ".git")
    for (const n of ex.names) args.push("--exclude", n)
    for (const d of ex.dirs) if (d !== from && within(d, from)) args.push("--exclude", "/" + glob(relative(from, d)))
    const [first, ...others] = patterns(query, dirname(root))
    for (const p of others) args.push("--and=" + p)
    args.push("--", first, from)
    const r = spawnSync("fd", args, { encoding: "utf8", maxBuffer: 1 << 26 })
    if (r.error && r.error.code === "ENOENT") return { error: "fd is not installed: sudo pacman -S --needed fd" }
    // a folder it can't read makes fd exit 1 with what it found
    if (r.status !== 0 && !r.stdout) return { error: String(r.stderr || "fd failed").trim().split("\n")[0] || "fd failed" }
    // a folder ends in "/"
    for (const p of r.stdout.split("\0")) if (p !== "") found.push({ path: trim(p), dir: p.endsWith("/") })
  }
  return { found }
}

// null: no plocate (fd then)
function withPlocate(query, root, ex) {
  const r = spawnSync("plocate", ["--ignore-case", "-0", "--limit", "100000", "--", ...query.tokens.flat().map(glob)],
    { encoding: "utf8", maxBuffer: 1 << 27 })
  if (r.error || (r.status !== 0 && r.stderr)) return null
  const found = []
  for (const p of r.stdout.split("\0")) {
    if (p === "" || p === root || !within(p, root)) continue
    const parts = relative(root, p).split(sep)
    if (!hidden && parts.some(x => x.startsWith("."))) continue
    if (parts.some(x => ex.names.includes(x)) || ex.dirs.some(d => d !== root && within(p, d))) continue
    if (!match(names(root, p), query, true)) continue
    found.push({ path: p, dir: isDir(p) })
    if (found.length >= INDEX_CAP) break
  }
  return { found }
}

// the folded names a query is matched with: the searched folder's own, then down to the file
function names(root, path) {
  return [fold(basename(root)), ...fold(relative(root, path)).split(sep)]
}

// `query` below `root` → { found: [sortable] } or { error }. deep: false looks only at what is
// right inside it (a folder nobody asked to search)
function search(query, root, where, deep, showHidden) {
  const ex = exclusions()
  const seen = new Map()
  // what is right inside is found even when a .gitignore there names it
  for (const e of entries(root, showHidden)) if (!excluded(e.path, root, ex)) seen.set(e.path, e.dir)
  if (deep) {
    const r = (prefs.engine === "plocate" && where.includes(root) && withPlocate(query, root, ex)) || withFd(query, root, where, ex)
    if (r.error) return r
    for (const f of r.found) if (!seen.has(f.path)) seen.set(f.path, f.dir)
  }
  const found = []
  for (const [path, dir] of seen) {
    const m = match(names(root, path), query, dir)
    if (m) found.push(Object.assign(m, { path }))
  }
  return { found }
}

// ------------------------------------------------------------ a typed path (~/Dev, /etc/fst)
// → { base: the last folder that is there, rest: what is left to search in it }
function typed(text) {
  const home = text === "~" || text.startsWith("~/")
  if (!home && !text.startsWith("/")) return null
  let base = home ? trim(expand(process.env.NAGI_FILES_DIR) || HOME) : "/"
  if (text === "~") return { base, rest: "" }
  const parts = text.slice(home ? 2 : 1).split("/")
  // a part counts as a folder once a "/" follows it; case may differ
  while (parts.length > 1) {
    const part = parts[0]
    if (part !== "" && part !== ".") {
      let next = join(base, part)
      if (!isDir(next)) {
        const e = entries(base, true).find(x => x.dir && fold(x.name) === fold(part))
        if (!e) break
        next = e.path
      }
      base = next
    }
    parts.shift()
  }
  safe(base)
  return { base, rest: parts.join("/") }
}

const byName = (a, b) => (a.dir ? 0 : 1) - (b.dir ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })

// ------------------------------------------------------------ nothing typed
// what other apps opened (the desktop's own list) → [{ path, at }]
function opened() {
  let text = ""
  try {
    text = readFileSync(join(dataRoot(), "recently-used.xbel"), "utf8")
  } catch {
    return []
  }
  const out = []
  for (const m of text.matchAll(/<bookmark\s([^>]*)>/g)) {
    const attr = n => (m[1].match(new RegExp("\\b" + n + '="([^"]*)"')) || [])[1] || ""
    const href = attr("href").replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    if (!href.startsWith("file:///")) continue
    try {
      out.push({ path: decodeURIComponent(href.slice(7)), at: Math.max(Date.parse(attr("visited")) || 0, Date.parse(attr("modified")) || 0) })
    } catch {}
  }
  return out
}

// the files opened or changed lately, the last first; at most PER_FOLDER changed ones of a
// folder, so a build or a clone doesn't fill the list
function recent(where, count) {
  const ex = exclusions()
  const at = new Map()
  for (const o of opened()) {
    const root = where.find(r => within(o.path, r))
    if (!root) continue
    const parts = relative(root, o.path).split(sep)
    if ((!hidden && parts.some(p => p.startsWith("."))) || parts.some(p => ex.names.includes(p)) || ex.dirs.some(d => d !== root && within(o.path, d))) continue
    try {
      if (statSync(o.path).isFile()) at.set(o.path, Math.max(o.at, at.get(o.path) || 0))
    } catch {}
  }
  const list = [...at].map(([path, t]) => ({ path, at: t }))
  let changed = []
  for (const days of RECENT_DAYS) {
    changed = []
    for (const root of where) {
      const args = ["--color=never", "--no-require-git", "-0", "--type", "f", "--changed-within", days + "d"]
      if (hidden) args.push("--hidden", "--exclude", ".git")
      for (const n of ex.names) args.push("--exclude", n)
      for (const d of ex.dirs) if (d !== root && within(d, root)) args.push("--exclude", "/" + glob(relative(root, d)))
      const r = spawnSync("fd", args.concat(["--", ".", root]), { encoding: "utf8", maxBuffer: 1 << 26 })
      for (const path of (r.stdout || "").split("\0")) {
        if (path === "" || at.has(path)) continue
        try {
          changed.push({ path, at: statSync(path).mtimeMs })
        } catch {}
      }
    }
    if (new Set(changed.map(c => dirname(c.path))).size >= count) break
  }
  changed.sort((a, b) => b.at - a.at)
  const per = new Map()
  for (const c of changed) {
    const dir = dirname(c.path)
    const n = per.get(dir) || 0
    if (n >= PER_FOLDER) continue
    per.set(dir, n + 1)
    list.push(c)
  }
  return list.sort((a, b) => b.at - a.at || (a.path < b.path ? -1 : 1)).slice(0, count).map(c => c.path)
}

function item(path, at, section, where) {
  let st
  try {
    st = statSync(path)
  } catch {
    return null  // gone since it was indexed
  }
  const f = { name: basename(path), path, size: st.size, mtime: st.mtimeMs, dir: st.isDirectory() }
  const mime = mimeOf(f)
  const ours = where.some(r => path !== r && within(path, r))
  return {
    id: path,
    title: f.name,
    // inside a folder, what is right there doesn't repeat it
    subtitle: req.place && dirname(path) === trim(expand(req.place)) ? "" : tilde(dirname(path)),
    icon: iconFor(mime),
    section: req.context === "root" ? "Files" : section || "",
    // Tab or → goes in (the format's `enter`)
    enter: f.dir ? path : undefined,
    accessories: f.dir && req.context !== "root" ? [{ icon: "chevron-right" }] : undefined,
    drag: { file: path },
    detail: req.context === "root" ? undefined : fileDetail(f, mime, dirname(path), at),
    actions: [
      { title: f.dir ? "Open Folder" : "Open File", type: "run", argv: ["nagi", "open", path] },
      { title: "Show in Folder", type: "run", argv: ["nagi", "open", "--folder", path], key: "ctrl return", icon: "folder" },
      { title: "Copy File", type: "backend", id: "copy-file", key: "ctrl c", icon: "copy" },
      { title: "Copy Path", type: "copy", text: path, key: "ctrl shift c", icon: "copy" },
      ...(ours ? [{ title: "Move to Trash", type: "backend", id: "trash", key: "ctrl x", icon: "trash" }] : [])
    ]
  }
}

// `list` of { path, section? } as the answer: up to the limit, the ones that are gone left out
function answer(list, extra) {
  const limit = Number.isInteger(req.limit) ? req.limit : 200
  const at = now()
  const where = roots()
  const out = []
  for (const e of list) {
    if (out.length >= limit) break
    const it = item(e.path, at, e.section, where)
    if (it) out.push(it)
  }
  return Object.assign({ items: out, total: list.length }, extra)
}

function items() {
  const where = roots()
  if (where.length === 0) return { error: "none of the folders to search is there (Configure…)" }
  const text = String(req.query || "").trim()
  const place = expand(req.place)
  const path = typed(text)
  if (place !== "" && !isDir(safe(place))) return { error: "that folder is gone" }
  const base = path ? path.base : place === "" ? "" : trim(place)
  const rest = path ? path.rest : text
  const query = parse(rest)

  if (query.tokens.length === 0) {
    if (base !== "") return answer(entries(base, hidden).sort(byName), { watch: base })
    const count = Number.isInteger(prefs.recent) ? Math.max(0, Math.min(50, prefs.recent)) : 20
    const ex = exclusions()
    const folders = where.length > 1 ? where.map(p => ({ path: p }))
      : entries(where[0], hidden).filter(e => e.dir && !excluded(e.path, where[0], ex)).sort(byName)
    return answer(folders.map(f => ({ path: f.path, section: "Folders" }))
      .concat((count > 0 ? recent(where, count) : []).map(p => ({ path: p, section: "Recent files" }))))
  }

  let found = []
  for (const root of base !== "" ? [base] : where) {
    // outside the searched folders only a folder that was entered is searched whole
    const deep = root !== sep && (!path || where.some(r => within(root, r)))
    const r = search(query, root, where, deep, hidden || (path !== null && rest.startsWith(".")))
    if (r.error) return r
    found = found.concat(r.found)
  }
  // completing a path: what is right there and starts so comes first
  if (path) for (const f of found) f.first = dirname(f.path) === base && f.name.startsWith(fold(rest)) ? 0 : 1
  return answer(found.sort(compare))
}

// the trash: only what is inside a searched folder, never the folder itself
function action() {
  const path = String(req.item || "")
  const inside = !path.split(sep).includes("..") && roots().some(r => path !== r && within(path, r))
  if (req.action === "restore") {
    const e = inside ? restore(path) : "not in a searched folder"
    return { notice: e === "" ? "Restored" : e, close: false }
  }
  try {
    statSync(path)
  } catch {
    return { notice: "That file is gone", close: false }
  }
  if (req.action === "copy-file") return { notice: copyFile(path) ? "File copied" : "Could not copy (is wl-copy installed?)", close: false }
  if (!inside) return { notice: "That file is not in a searched folder", close: false }
  if (req.action === "trash") {
    const e = trash(path)
    return e === "" ? { notice: "Moved to trash · Undo", close: false, undo: { id: "restore", item: path } } : { notice: e, close: false }
  }
  return { notice: "Unknown action", close: false }
}

say(req.context === "action" ? action() : items())
