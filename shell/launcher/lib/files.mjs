// Shared by the native file extensions (Downloads, Screenshots): listing a folder, the type of
// a file and its icon from the icon theme, the "ago" and day labels,
// the actions that touch the clipboard and the trash. Plain Node, no dependencies.
// Env (tests): NAGI_TRASH_DIR, NAGI_DOWNLOADS_DIR, NAGI_CAPTURES_DIR, XDG_DATA_HOME, XDG_CACHE_HOME, XDG_CONFIG_HOME, NAGI_THUMBNAIL_DIR,
// NAGI_ICON_THEME, NAGI_MIME_DIR, NAGI_NOW (epoch seconds).

import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync, cpSync } from "node:fs"
import { join, extname, basename, dirname } from "node:path"
import { homedir } from "node:os"
import * as paths from "./paths.mjs"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

const HOME = process.env.HOME || homedir()
export const REPO = join(dirname(fileURLToPath(import.meta.url)), "../../..")
export const NAGI = join(REPO, "bin/nagi")

export function request() {
  try {
    const r = JSON.parse(process.argv[2] || "{}")
    return r !== null && typeof r === "object" ? r : {}
  } catch {
    return {}
  }
}

export function say(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n")
}

export function now() {
  return process.env.NAGI_NOW ? Number(process.env.NAGI_NOW) * 1000 : Date.now()
}

// "~/x" and "$HOME/x" → absolute; "" stays ""
export function expand(p) {
  const s = String(p || "").trim()
  if (s === "") return ""
  if (s === "~") return HOME
  if (s.startsWith("~/")) return join(HOME, s.slice(2))
  return s.startsWith("/") ? s : ""
}

// NAGI_DOWNLOADS_DIR (tests, nested) wins; then the `folder` preference; then XDG
export function downloadsDir(pref) {
  if (expand(process.env.NAGI_DOWNLOADS_DIR) !== "") return expand(process.env.NAGI_DOWNLOADS_DIR)
  const own = expand(pref)
  if (own !== "") return own
  const r = spawnSync("xdg-user-dir", ["DOWNLOAD"], { encoding: "utf8" })
  const d = r.status === 0 ? r.stdout.trim() : ""
  return d !== "" && d !== HOME ? d : join(HOME, "Downloads")
}

// the folder Nagi's capture saves screenshots in (nagi capture config: never a path here)
export function capturesDir() {
  const r = spawnSync(NAGI, ["capture", "config", "get", "folder"], { encoding: "utf8" })
  return r.status === 0 && r.stdout.trim().startsWith("/") ? r.stdout.trim().split("\n").pop() : ""
}

// ---- the folder: regular files (and folders), newest first, never hidden ones
// → [{ name, path, size, mtime (ms), dir }]
export function listFolder(dir, keep) {
  let names
  try {
    names = readdirSync(dir)
  } catch {
    return null
  }
  const out = []
  for (const name of names) {
    if (name.startsWith(".") || /\.(part|crdownload|tmp)$/i.test(name)) continue
    if (keep && !keep(name)) continue
    const path = join(dir, name)
    try {
      const st = statSync(path)
      out.push({ name, path, size: st.size, mtime: st.mtimeMs, dir: st.isDirectory() })
    } catch {}
  }
  out.sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name))
  return out
}

// ---- mime types (shared-mime-info's globs2) and their names
const MIME = process.env.NAGI_MIME_DIR || "/usr/share/mime"
let globs = null
function loadGlobs() {
  if (globs) return globs
  globs = { ext: new Map(), multi: [] }
  let text = ""
  try {
    text = readFileSync(join(MIME, "globs2"), "utf8")
  } catch {}
  const weight = new Map()
  for (const line of text.split("\n")) {
    if (line === "" || line[0] === "#") continue
    const [w, type, glob] = line.split(":")
    if (!glob || !glob.startsWith("*.") || /[*?\[]/.test(glob.slice(1))) continue
    const e = glob.slice(1).toLowerCase()
    if (!weight.has(e) || Number(w) > weight.get(e)) {
      weight.set(e, Number(w))
      globs.ext.set(e, type)
    }
  }
  globs.multi = [...globs.ext.keys()].filter(e => e.indexOf(".", 1) > 0).sort((a, b) => b.length - a.length)
  return globs
}

export function mimeOf(file) {
  if (file.dir) return "inode/directory"
  const g = loadGlobs()
  const lower = file.name.toLowerCase()
  for (const e of g.multi) if (lower.endsWith(e)) return g.ext.get(e)
  return g.ext.get(extname(lower)) || (extname(lower) === "" ? "application/octet-stream" : "application/octet-stream")
}

const comments = new Map()
// "PDF document", from the mime database ("Folder" for a directory)
export function typeName(mime) {
  if (mime === "inode/directory") return "Folder"
  if (comments.has(mime)) return comments.get(mime)
  let name = ""
  try {
    const xml = readFileSync(join(MIME, mime + ".xml"), "utf8")
    const m = xml.match(/<comment>([^<]+)<\/comment>/)
    if (m) name = m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  } catch {}
  if (name === "") name = mime === "application/octet-stream" ? "Binary file" : mime
  comments.set(mime, name)
  return name
}

function genericIcon(mime) {
  try {
    const xml = readFileSync(join(MIME, mime + ".xml"), "utf8")
    const m = xml.match(/<generic-icon name="([^"]+)"/)
    if (m) return m[1]
  } catch {}
  const top = mime.split("/")[0]
  return ["image", "video", "audio", "text"].includes(top) ? top + "-x-generic" : "application-x-generic"
}

// the names of the mime icons the current icon theme (then Adwaita, hicolor) has, found once
// and kept in the cache next to the thumbnails
let iconNames = null
function themeIcons() {
  if (iconNames) return iconNames
  let theme = process.env.NAGI_ICON_THEME || ""
  if (theme === "") {
    const r = spawnSync("gsettings", ["get", "org.gnome.desktop.interface", "icon-theme"], { encoding: "utf8" })
    theme = r.status === 0 ? r.stdout.trim().replace(/^'|'$/g, "") : ""
  }
  const base = process.env.NAGI_ICON_DIR || "/usr/share/icons"
  const themes = [theme, "Adwaita", "hicolor"].filter(Boolean)
  const cacheFile = join(cacheDir(), "icons-" + theme.replace(/[^A-Za-z0-9._-]/g, "_") + ".json")
  try {
    const c = JSON.parse(readFileSync(cacheFile, "utf8"))
    if (Array.isArray(c)) return (iconNames = new Set(c))
  } catch {}
  const found = new Set()
  const walk = (dir, inMime, depth) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      let isDir = e.isDirectory()
      if (e.isSymbolicLink()) {
        try {
          isDir = statSync(join(dir, e.name)).isDirectory()
        } catch {}
      }
      if (isDir) {
        if (depth < 4) walk(join(dir, e.name), inMime || e.name === "mimetypes", depth + 1)
      } else if (inMime) found.add(e.name.replace(/\.(svg|png|xpm|svgz)$/, ""))
    }
  }
  for (const t of themes) walk(join(base, t), false, 0)
  iconNames = found
  try {
    mkdirSync(dirname(cacheFile), { recursive: true })
    writeFileSync(cacheFile, JSON.stringify([...found]))
  } catch {}
  return found
}

// "theme:application-pdf"; the specific mime icon if the theme has it, else its generic one
export function iconFor(mime) {
  if (mime === "inode/directory") return "theme:folder"
  const names = themeIcons()
  const specific = mime.replace("/", "-")
  if (names.has(specific)) return "theme:" + specific
  const generic = genericIcon(mime)
  if (names.has(generic)) return "theme:" + generic
  return names.has("text-x-generic") ? "theme:text-x-generic" : "theme:unknown"
}

// ---- sizes and dates
export function sizeText(bytes) {
  if (bytes < 1000) return bytes + " B"
  const units = ["kB", "MB", "GB", "TB"]
  let v = bytes
  let i = -1
  do {
    v /= 1000
    i++
  } while (v >= 1000 && i < units.length - 1)
  return (v >= 100 || i === 0 && v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + " " + units[i]
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

// the time as the bar writes it: settings.json clock.format, or the locale's (js/clock.js)
let clock = null
export function hhmm(ms) {
  if (!clock) {
    const C = vm.createContext({})
    vm.runInContext(readFileSync(new URL("../../js/clock.js", import.meta.url), "utf8"), C, { filename: "js/clock.js" })
    let format
    try { format = JSON.parse(readFileSync(join(process.env.NAGI_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(HOME, ".config"), "nagi"), "settings.json"), "utf8")).clock.format } catch { /* none: Automatic */ }
    const hour12 = C.hour12(format, C.localeName(process.env.LC_TIME, process.env.LANG))
    clock = date => C.timeText(date, hour12)
  }
  return clock(new Date(ms))
}

// 3 min ago · 2 h ago · yesterday · 4 days ago · 12 Nov · 12 Nov 2025
export function ago(ms, at = now()) {
  const s = Math.max(0, Math.floor((at - ms) / 1000))
  if (s < 45) return "just now"
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min ago"
  const d = new Date(ms)
  const today = startOfDay(new Date(at))
  if (ms >= today) return Math.round(s / 3600) + " h ago"
  const days = Math.round((today - startOfDay(d)) / 86400000)
  if (days === 1) return "yesterday"
  if (days < 7) return days + " days ago"
  return d.getDate() + " " + MONTHS[d.getMonth()] + (d.getFullYear() !== new Date(at).getFullYear() ? " " + d.getFullYear() : "")
}

// Today · This week · This month · Older (a list's sections)
export function bucket(ms, at = now()) {
  const today = startOfDay(new Date(at))
  if (ms >= today) return "Today"
  const days = Math.round((today - startOfDay(new Date(ms))) / 86400000)
  if (days < 7) return "This week"
  if (days < 31) return "This month"
  return "Older"
}

// Today 17:08 · Yesterday 22:10 · Thu 20:41 · 5 Dec 20:41 (a tile's label)
export function dayLabel(ms, at = now()) {
  const d = new Date(ms)
  const today = startOfDay(new Date(at))
  const days = Math.round((today - startOfDay(d)) / 86400000)
  const t = hhmm(ms)
  if (days <= 0) return "Today " + t
  if (days === 1) return "Yesterday " + t
  if (days < 7) return DAYS[d.getDay()] + " " + t
  return d.getDate() + " " + MONTHS[d.getMonth()] + (d.getFullYear() !== new Date(at).getFullYear() ? " " + d.getFullYear() : "") + " " + t
}

export function fullDate(ms, at = now()) {
  const d = new Date(ms)
  const days = Math.round((startOfDay(new Date(at)) - startOfDay(d)) / 86400000)
  if (days <= 0) return "Today, " + hhmm(ms)
  if (days === 1) return "Yesterday, " + hhmm(ms)
  return d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear() + ", " + hhmm(ms)
}

export function tilde(path) {
  return path === HOME ? "~" : path.startsWith(HOME + "/") ? "~" + path.slice(HOME.length) : path
}

// the detail panel of a file ({ name, path, size, mtime, dir }) listed from `where`
export function fileDetail(f, mime, where, at = now()) {
  return {
    image: mime.startsWith("image/") && !mime.includes("svg") ? f.path : "",
    metadata: [
      { label: "File", value: f.name },
      { label: "Size", value: f.dir ? "—" : sizeText(f.size) },
      { label: "Type", value: typeName(mime) },
      { label: "Modified", value: fullDate(f.mtime, at) },
      { label: "Where", value: tilde(where) }
    ]
  }
}

// ---- the cache (the thumbnails are thumbs.mjs's)
export function cacheDir() {
  return paths.cacheDir("launcher", "NAGI_THUMBNAIL_DIR")
}

// ---- actions shared by the file extensions
export function fileUri(path) {
  return "file://" + String(path).split("/").map(encodeURIComponent).join("/")
}

export function ensureInside(dir, path) {
  const d = dir.endsWith("/") ? dir : dir + "/"
  return typeof path === "string" && path.startsWith(d) && !path.includes("/../") && existsSync(path)
}

// wl-copy with its stdin from a file or a text
function wlCopy(type, input) {
  const r = spawnSync("wl-copy", ["--type", type], { input, stdio: ["pipe", "ignore", "ignore"] })
  return r.status === 0
}

export function copyFile(path) {
  return wlCopy("text/uri-list", fileUri(path) + "\r\n")
}

export function copyImage(path) {
  const type = /\.jpe?g$/i.test(path) ? "image/jpeg" : /\.webp$/i.test(path) ? "image/webp" : "image/png"
  return wlCopy(type, readFileSync(path))
}

// `nagi trash put` (gio trash; $NAGI_TRASH_DIR in tests and nested): never a delete.
// → "" or the error
export function trash(path) {
  const r = spawnSync(NAGI, ["trash", "put", path], { encoding: "utf8" })
  return r.status === 0 ? "" : (r.stderr || "could not move it to the trash").trim().replace(/^nagi: /, "").split("\n")[0]
}

// put back what `trash` moved: the newest entry of the home trash ($NAGI_TRASH_DIR, else
// $XDG_DATA_HOME/Trash, where gio puts it) that came from `path`, by its .trashinfo (the trash spec). Never
// overwrites: a file back at `path` already is an error.
export function restore(path) {
  const trashDir = process.env.NAGI_TRASH_DIR ? paths.safe(process.env.NAGI_TRASH_DIR) : join(paths.dataRoot(), "Trash")
  let infos = []
  try {
    infos = readdirSync(join(trashDir, "info")).filter(n => n.endsWith(".trashinfo"))
  } catch {
    return "the trash is empty"
  }
  let best = null
  for (const n of infos) {
    let text = ""
    try {
      text = readFileSync(join(trashDir, "info", n), "utf8")
    } catch {
      continue
    }
    const p = text.match(/^Path=(.*)$/m)
    const d = text.match(/^DeletionDate=(.*)$/m)
    if (!p) continue
    let orig
    try {
      orig = decodeURIComponent(p[1])
    } catch {
      continue
    }
    if (orig !== path) continue
    if (!best || (d ? d[1] : "") >= best.date) best = { name: n.slice(0, -".trashinfo".length), date: d ? d[1] : "", info: join(trashDir, "info", n) }
  }
  if (!best) return "it is not in the trash any more"
  if (existsSync(path)) return "there is a file in its place already"
  const from = join(trashDir, "files", best.name)
  try {
    try {
      renameSync(from, path)
    } catch (e) {
      // another disk (a test trash, an external drive): copy, then remove
      if (e.code !== "EXDEV") throw e
      cpSync(from, path, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true })
      rmSync(from, { recursive: true, force: true })
    }
    rmSync(best.info, { force: true })
  } catch (e) {
    return "could not restore it: " + e.code
  }
  return ""
}

export { basename }
