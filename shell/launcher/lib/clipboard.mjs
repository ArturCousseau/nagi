// The clipboard history (45c): cliphist keeps the entries, `wl-paste --watch nagi clipboard
// store` feeds it, this file is what both sides share: where the history lives, what is
// never stored (a password, a password manager's copy, an image when images are off), the
// sidecar that remembers when and from which app an entry was copied (cliphist keeps
// neither), and reading, copying, deleting. Plain Node, no dependencies.
// Env (tests): NAGI_CLIPBOARD_DIR (the history's folder), NAGI_CONFIG_DIR, XDG_STATE_HOME,
// XDG_CACHE_HOME, NAGI_THUMBNAIL_DIR's sibling NAGI_CLIPBOARD_CACHE, NAGI_NOW.

import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync, chmodSync, renameSync, rmSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { homedir } from "node:os"
import { spawnSync, spawn } from "node:child_process"

const HOME = process.env.HOME || homedir()

export const DEFAULT_KEEP = 500
export const MAX_BYTES = 16 * 1024 * 1024

// apps whose copies are never kept (the window class, lower case, contains one of these)
export const PASSWORD_APPS = ["keepassxc", "keepass", "bitwarden", "1password", "enpass", "proton pass",
  "protonpass", "seahorse", "gnome-keyring", "lastpass", "dashlane", "nordpass", "keeper", "authenticator", "yubico"]

export function dbDir() {
  if (process.env.NAGI_CLIPBOARD_DIR) return process.env.NAGI_CLIPBOARD_DIR
  return join(process.env.XDG_STATE_HOME || join(HOME, ".local/state"), "nagi/clipboard")
}

export function cacheDir() {
  if (process.env.NAGI_CLIPBOARD_CACHE) return process.env.NAGI_CLIPBOARD_CACHE
  return join(process.env.XDG_CACHE_HOME || join(HOME, ".cache"), "nagi/launcher/clipboard")
}

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  try { chmodSync(dir, 0o700) } catch { /* not ours */ }
}

// ---- preferences: launcher.json extensions.clipboard.preferences (Configure…)
export function configDir() {
  return process.env.NAGI_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(HOME, ".config"), "nagi")
}

export function preferences() {
  const out = { keep: DEFAULT_KEEP, images: true, closeOnPaste: true }
  try {
    const p = JSON.parse(readFileSync(join(configDir(), "launcher.json"), "utf8")).extensions.clipboard.preferences
    if (Number.isFinite(p.keep) && p.keep >= 1) out.keep = Math.min(5000, Math.floor(p.keep))
    if (typeof p.images === "boolean") out.images = p.images
    if (typeof p["close-on-paste"] === "boolean") out.closeOnPaste = p["close-on-paste"]
  } catch { /* none set: the defaults */ }
  return out
}

// ---- cliphist
function run(args, input, opts = {}) {
  const r = spawnSync("cliphist", ["-db-path", join(dbDir(), "db"), ...args],
    { input, maxBuffer: 64 * 1024 * 1024, ...opts })
  return r
}

export function available() {
  return spawnSync("cliphist", ["version"], { stdio: "ignore" }).error === undefined
}

export function store(data, keep) {
  ensureDir(dbDir())
  return run(["-max-items", String(keep), "-max-dedupe-search", "100", "store"], data, { stdio: ["pipe", "ignore", "pipe"] })
}

// → [{ id, preview }], newest first
export function list(width = 120) {
  const r = run(["-preview-width", String(width), "list"])
  if (r.status !== 0) return []
  const out = []
  for (const line of r.stdout.toString("utf8").split("\n")) {
    const m = /^(\d+)\t(.*)$/.exec(line)
    if (m) out.push({ id: m[1], preview: m[2] })
  }
  return out
}

export function decode(id) {
  const r = run(["decode", String(id)])
  return r.status === 0 ? r.stdout : null
}

export function remove(id) {
  return run(["delete"], id + "\t\n").status === 0
}

export function wipe() {
  const ok = run(["wipe"]).status === 0
  rmSync(join(dbDir(), "meta.tsv"), { force: true })
  rmSync(cacheDir(), { recursive: true, force: true })
  return ok
}

// ---- what is never stored
export function imageType(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png"
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg"
  if (buf.length > 12 && buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return "webp"
  if (buf.length > 6 && buf.toString("latin1", 0, 3) === "GIF") return "gif"
  if (buf.length > 2 && buf[0] === 0x42 && buf[1] === 0x4d) return "bmp"
  return ""
}

// why `data` isn't kept ("" it is). env: { state: CLIPBOARD_STATE, types: [mime], hint: the
// x-kde-passwordManagerHint's value, app: the focused window's class }
export function refusal(data, prefs, env) {
  if (env.state === "sensitive") return "marked sensitive"
  if (env.state === "clear" || env.state === "nil") return "nothing copied"
  if ((env.types || []).includes("x-kde-passwordManagerHint") && String(env.hint || "").trim() === "secret") return "marked as a password"
  const app = String(env.app || "").toLowerCase()
  if (app !== "" && PASSWORD_APPS.some(a => app.includes(a))) return "copied in a password manager"
  if (data.length === 0) return "empty"
  if (data.length > MAX_BYTES) return "too big"
  if (imageType(data) !== "") return prefs.images ? "" : "images are off"
  if (data.toString("utf8").trim() === "") return "blank"
  return ""
}

// ---- the sidecar: id, epoch ms, window class, one line each (ids only grow)
const metaFile = () => join(dbDir(), "meta.tsv")

export function remember(id, at, app) {
  ensureDir(dbDir())
  appendFileSync(metaFile(), id + "\t" + at + "\t" + String(app || "").replace(/[\t\n]/g, " ") + "\n", { mode: 0o600 })
}

export function readMeta() {
  const out = new Map()
  try {
    for (const line of readFileSync(metaFile(), "utf8").split("\n")) {
      const [id, at, app] = line.split("\t")
      if (id && at) out.set(id, { at: Number(at), app: app || "" })
    }
  } catch { /* none yet */ }
  return out
}

// the sidecar keeps only what the history still has
export function pruneMeta(ids) {
  const meta = readMeta()
  const keep = new Set(ids)
  if (![...meta.keys()].some(k => !keep.has(k))) return
  const lines = [...meta].filter(([id]) => keep.has(id)).map(([id, m]) => id + "\t" + m.at + "\t" + m.app)
  const tmp = metaFile() + ".tmp"
  writeFileSync(tmp, lines.join("\n") + (lines.length ? "\n" : ""), { mode: 0o600 })
  renameSync(tmp, metaFile())
}

// the picture cache keeps only what the history still has; an undo copy lives a minute
export function pruneCache(ids, at = Date.now()) {
  const keep = new Set(ids)
  let names = []
  try { names = readdirSync(cacheDir()) } catch { return }
  for (const n of names) {
    const file = join(cacheDir(), n)
    if (n.startsWith("undo-")) {
      try { if (at - statSync(file).mtimeMs > 60000) rmSync(file, { force: true }) } catch { /* gone */ }
    } else if (!keep.has(n.split(".")[0])) rmSync(file, { force: true })
  }
}

// ---- what an entry is
const BINARY = /^\[\[ binary data ([\d.,]+ \S+) (\w+) (\d+)x(\d+) \]\]$/

// preview + decoded bytes → { kind: text | link | files | image, ... }
export function classify(preview, bytes) {
  const b = BINARY.exec(preview)
  if (b || (bytes && imageType(bytes) !== "")) {
    const type = bytes ? imageType(bytes) : (b ? b[2].toLowerCase() : "png")
    return { kind: "image", type: type === "jpg" ? "jpeg" : type, width: b ? Number(b[3]) : 0, height: b ? Number(b[4]) : 0,
             size: bytes ? bytes.length : 0 }
  }
  const text = bytes ? bytes.toString("utf8") : preview
  const lines = text.split(/\r?\n/).filter(l => l.trim() !== "")
  if (lines.length > 0 && lines.every(l => /^file:\/\/\S+$/.test(l.trim()))) {
    return { kind: "files", paths: lines.map(l => fileUriPath(l.trim())), text }
  }
  if (lines.length === 1 && /^https?:\/\/\S+$/.test(lines[0].trim())) return { kind: "link", text }
  return { kind: "text", text }
}

export function fileUriPath(uri) {
  try { return decodeURIComponent(uri.replace(/^file:\/\/[^/]*/, "")) } catch { return uri.replace(/^file:\/\//, "") }
}

export function fileUri(path) {
  return "file://" + String(path).split("/").map(encodeURIComponent).join("/")
}

// ---- a PNG the detail panel and a drag can read, made once per entry
export function imageFile(id, bytes) {
  const type = imageType(bytes) || "png"
  const file = join(cacheDir(), id + "." + (type === "jpeg" ? "jpg" : type))
  if (!existsSync(file)) {
    ensureDir(cacheDir())
    writeFileSync(file, bytes, { mode: 0o600 })
  }
  return file
}

// ---- putting an entry back on the clipboard
function wlCopy(type, input) {
  return spawnSync("wl-copy", ["--type", type], { input, stdio: ["pipe", "ignore", "ignore"] }).status === 0
}

// bytes: the entry's content. A file entry goes out as text/uri-list (Dolphin, Thunar,
// Strata: it falls back to it when no GNOME list is offered)
export function copyEntry(info, bytes) {
  if (info.kind === "image") return wlCopy("image/" + info.type, bytes)
  if (info.kind === "files") return wlCopy("text/uri-list", info.paths.map(fileUri).join("\r\n") + "\r\n")
  return wlCopy("text/plain;charset=utf-8", bytes)
}

// Ctrl+V (Ctrl+Shift+V: terminals) into the focused window a moment from now, from a
// process of its own: the launcher has closed by then and its keyboard is the window's again
export function pasteSoon(terminal, delayMs = 150) {
  const key = terminal ? "CTRL SHIFT" : "CTRL"
  const lua = `hl.dsp.send_shortcut({ mods = "${key}", key = "V", window = "activewindow" })`
  const child = spawn("sh", ["-c", `sleep ${(delayMs / 1000).toFixed(2)}; exec hyprctl dispatch "$1"`, "sh", lua],
    { detached: true, stdio: "ignore" })
  child.unref()
}
