#!/usr/bin/env node
// Files (45f): files and folders by name. fd (.gitignore respected, hidden ones left out unless
// asked for), or plocate's index when chosen and installed. The request is the format's one
// JSON argument (docs/agents/launcher-extensions.md). The launcher cancels a run by stopping
// its process group, fd with it.
// Env (tests): NAGI_FILES_DIR (searched instead of the `include` folders and the home).
import { spawnSync } from "node:child_process"
import { statSync } from "node:fs"
import { basename, dirname, relative, sep } from "node:path"
import { request, say, expand, mimeOf, iconFor, fileDetail, tilde, copyFile, trash, restore, now } from "../../lib/files.mjs"
import { HOME, safe } from "../../lib/paths.mjs"

const req = request()
const prefs = req.preferences || {}
const list = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean)
const trim = p => p.length > 1 ? p.replace(/\/+$/, "") : p
const isDir = p => { try { return statSync(p).isDirectory() } catch { return false } }
const within = (path, dir) => path === dir || path.startsWith(dir === sep ? dir : dir + sep)
const INDEX_CAP = 20000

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

// → { paths } or { error }
function withFd(words, where, ex) {
  const paths = []
  for (const root of where) {
    const args = ["--color=never", "--ignore-case", "--fixed-strings", "--no-require-git", "-0",
                  "--max-results", String(INDEX_CAP)]
    if (prefs.hidden === true) args.push("--hidden", "--exclude", ".git")
    for (const n of ex.names) args.push("--exclude", n)
    for (const d of ex.dirs) if (d !== root && within(d, root)) args.push("--exclude", "/" + glob(relative(root, d)))
    for (const w of words.slice(1)) args.push("--and=" + w)
    args.push("--", words[0], root)
    const r = spawnSync("fd", args, { encoding: "utf8", maxBuffer: 1 << 26 })
    if (r.error && r.error.code === "ENOENT") return { error: "fd is not installed: sudo pacman -S --needed fd" }
    // a folder it can't read makes fd exit 1 with what it found
    if (r.status !== 0 && !r.stdout) return { error: String(r.stderr || "fd failed").trim().split("\n")[0] || "fd failed" }
    for (const p of r.stdout.split("\0")) if (p !== "") paths.push(trim(p))
  }
  return { paths }
}

// null: no plocate (fd then)
function withPlocate(words, where, ex) {
  const r = spawnSync("plocate", ["--ignore-case", "-0", "--limit", "100000", "--", ...words.map(glob)],
    { encoding: "utf8", maxBuffer: 1 << 27 })
  if (r.error || (r.status !== 0 && r.stderr)) return null
  const lower = words.map(w => w.toLowerCase())
  const paths = []
  for (const p of r.stdout.split("\0")) {
    if (p === "") continue
    const name = basename(p).toLowerCase()
    if (!lower.every(w => name.includes(w))) continue
    const root = where.find(d => p !== d && within(p, d))
    if (!root) continue
    const parts = relative(root, p).split(sep)
    if (prefs.hidden !== true && parts.some(x => x.startsWith("."))) continue
    if (parts.some(x => ex.names.includes(x)) || ex.dirs.some(d => d !== root && within(p, d))) continue
    paths.push(p)
    if (paths.length >= INDEX_CAP) break
  }
  return { paths }
}

// the name itself, its start, a word's start, anywhere; then the shallower, then by name
function order(paths, words) {
  const q = words.join(" ").toLowerCase()
  const scored = paths.map(path => {
    const name = basename(path).toLowerCase()
    const stem = name.replace(/\.[^.]+$/, "")
    const starts = words.every(w => name.split(/[^a-z0-9]+/).some(part => part.startsWith(w.toLowerCase())))
    const score = name === q || stem === q ? 0 : name.startsWith(words[0].toLowerCase()) ? 1 : starts ? 2 : 3
    return { path, score, depth: path.split(sep).length, name }
  })
  scored.sort((a, b) => a.score - b.score || a.depth - b.depth || a.name.localeCompare(b.name) || (a.path < b.path ? -1 : 1))
  return scored.map(s => s.path)
}

function item(path, at) {
  let st
  try {
    st = statSync(path)
  } catch {
    return null  // gone since it was indexed
  }
  const f = { name: basename(path), path, size: st.size, mtime: st.mtimeMs, dir: st.isDirectory() }
  const mime = mimeOf(f)
  return {
    id: path,
    title: f.name,
    subtitle: tilde(dirname(path)),
    icon: iconFor(mime),
    section: req.context === "root" ? "Files" : "",
    drag: { file: path },
    detail: req.context === "root" ? undefined : fileDetail(f, mime, dirname(path), at),
    actions: [
      { title: f.dir ? "Open Folder" : "Open File", type: "run", argv: ["nagi", "open", path] },
      { title: "Show in Folder", type: "run", argv: ["nagi", "open", "--folder", path], key: "ctrl return", icon: "folder" },
      { title: "Copy File", type: "backend", id: "copy-file", key: "ctrl c", icon: "copy" },
      { title: "Copy Path", type: "copy", text: path, key: "ctrl shift c", icon: "copy" },
      { title: "Move to Trash", type: "backend", id: "trash", key: "ctrl x", icon: "trash" }
    ]
  }
}

function items() {
  const words = String(req.query || "").split(/\s+/).filter(Boolean)
  if (words.length === 0) return { items: [] }
  const where = roots()
  if (where.length === 0) return { error: "none of the folders to search is there (Configure…)" }
  const ex = exclusions()
  const found = (prefs.engine === "plocate" && withPlocate(words, where, ex)) || withFd(words, where, ex)
  if (found.error) return { error: found.error }
  const limit = Number.isInteger(req.limit) ? req.limit : 200
  const at = now()
  const out = []
  const ordered = order(found.paths, words)
  for (const p of ordered) {
    if (out.length >= limit) break
    const it = item(p, at)
    if (it) out.push(it)
  }
  return { items: out, total: ordered.length }
}

// only what is inside a searched folder, never the folder itself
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
  if (!inside) return { notice: "That file is not in a searched folder", close: false }
  if (req.action === "copy-file") return { notice: copyFile(path) ? "File copied" : "Could not copy (is wl-copy installed?)", close: false }
  if (req.action === "trash") {
    const e = trash(path)
    return e === "" ? { notice: "Moved to trash · Undo", close: false, undo: { id: "restore", item: path } } : { notice: e, close: false }
  }
  return { notice: "Unknown action", close: false }
}

say(req.context === "action" ? action() : items())
