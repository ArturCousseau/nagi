// The dock's folders, pure: the `folders` list of dock.json (pin / unpin / options), sort
// keys, .trashinfo, the freedesktop thumbnail path, file kinds, sizes and relative dates.
// Plain JS with no Qt globals (tests/dock/folders.test.mjs): the QML side passes in what
// needs Qt (the home folder, an md5, the current time).
//
// A folder in dock.json: { path, sort, view }
//   path  "~/Downloads", an absolute path, or "trash" (the freedesktop trash)
//   sort  name | kind | modified | size (default modified)
//   view  grid | list (default grid; the trash defaults to list)
// An item (a file in a folder): { name, path, isDir, size (bytes), modified (ms) }

const SORTS = ["name", "kind", "modified", "size"]
const VIEWS = ["grid", "list"]

// "~/x" → "<home>/x"; trailing slashes off; "trash" stays "trash"
function expand(path, home) {
  let p = path === null || path === undefined ? "" : String(path).trim()
  if (p === "") return ""
  if (p.toLowerCase() === "trash") return "trash"
  if (p === "~") p = home
  else if (p.startsWith("~/")) p = home + p.slice(1)
  while (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1)
  return p
}

// the form written to dock.json: under home → "~/…", else as given; "trash" as is
function contract(path, home) {
  const p = expand(path, home)
  if (p === "trash" || !home) return p
  if (p === home) return "~"
  return p.startsWith(home + "/") ? "~" + p.slice(home.length) : p
}

// the last part of a path ("/home/a/Downloads" → "Downloads"); "trash" → "Trash"
function baseName(path) {
  if (path === "trash") return "Trash"
  const p = String(path || "")
  const i = p.lastIndexOf("/")
  return i >= 0 && i < p.length - 1 ? p.slice(i + 1) : p
}

// a folder entry with its options checked: { path, sort, view }; null when there's no path
function normalize(folder) {
  const f = typeof folder === "string" ? { path: folder } : folder
  if (!f || typeof f !== "object" || typeof f.path !== "string" || f.path.trim() === "") return null
  const isTrash = f.path.trim().toLowerCase() === "trash"
  return {
    path: f.path.trim(),
    sort: SORTS.indexOf(f.sort) >= 0 ? f.sort : "modified",
    view: VIEWS.indexOf(f.view) >= 0 ? f.view : (isTrash ? "list" : "grid")
  }
}

// One `nagi dock pin-folder|unpin-folder` command on the folders list, paths compared after
// expand(). pin: a new folder at the end, or new sort/view for one already there (no
// option given and already there: an error). unpin: every entry naming that folder. move:
// to place opts.position (1 = first).
// → { folders, changed, error }
function apply(list, op, path, opts, home) {
  const cur = Array.isArray(list) ? list.slice() : []
  const fail = msg => ({ folders: cur, changed: false, error: msg })
  const want = expand(path, home)
  if (!want) return fail("no folder")
  const o = opts || {}
  if (o.sort !== undefined && o.sort !== "" && SORTS.indexOf(o.sort) < 0) return fail("sort must be " + SORTS.join(", "))
  if (o.view !== undefined && o.view !== "" && VIEWS.indexOf(o.view) < 0) return fail("view must be " + VIEWS.join(", "))
  const same = f => {
    const n = normalize(f)
    return n !== null && expand(n.path, home) === want
  }
  const at = cur.findIndex(same)
  let out
  if (op === "pin") {
    if (at < 0) {
      const f = { path: contract(want, home) }
      if (o.sort) f.sort = o.sort
      if (o.view) f.view = o.view
      out = cur.concat([f])
    } else {
      if (!o.sort && !o.view) return fail("'" + path + "' is already pinned")
      const f = Object.assign({}, typeof cur[at] === "string" ? { path: cur[at] } : cur[at])
      if (o.sort) f.sort = o.sort
      if (o.view) f.view = o.view
      out = cur.slice()
      out[at] = f
    }
  } else if (op === "move") {
    if (at < 0) return fail("'" + path + "' is not pinned")
    if (!/^[1-9][0-9]*$/.test(String(o.position || ""))) return fail("position must be 1, 2, 3…")
    out = cur.slice()
    const f = out.splice(at, 1)[0]
    out.splice(Math.min(Number(o.position) - 1, out.length), 0, f)
  } else if (op === "unpin") {
    if (at < 0) return fail("'" + path + "' is not pinned")
    out = cur.filter(f => !same(f))
  } else {
    return fail("unknown command '" + op + "' (pin, unpin, move)")
  }
  return { folders: out, changed: JSON.stringify(out) !== JSON.stringify(cur), error: "" }
}

// ---------------------------------------------------------------- kinds

// lower-case extension → [kind word, freedesktop icon name]
const KINDS = {
  image: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "tif", "tiff", "heic", "avif", "ico"],
  video: ["mp4", "mkv", "webm", "mov", "avi", "m4v"],
  audio: ["mp3", "flac", "ogg", "opus", "wav", "m4a", "aac"],
  pdf: ["pdf"],
  archive: ["zip", "tar", "gz", "tgz", "xz", "zst", "bz2", "7z", "rar"],
  package: ["deb", "rpm", "appimage", "flatpakref", "pkg"],
  document: ["doc", "docx", "odt", "rtf"],
  spreadsheet: ["xls", "xlsx", "ods", "csv"],
  presentation: ["ppt", "pptx", "odp"],
  code: ["js", "mjs", "ts", "py", "sh", "c", "h", "cpp", "rs", "go", "java", "qml", "lua", "json", "html", "css", "xml", "yaml", "yml", "toml"],
  text: ["txt", "md", "log", "ini", "conf"]
}
const ICONS = {
  folder: "folder", image: "image-x-generic", video: "video-x-generic", audio: "audio-x-generic",
  pdf: "application-pdf", archive: "package-x-generic", package: "package-x-generic",
  document: "x-office-document", spreadsheet: "x-office-spreadsheet",
  presentation: "x-office-presentation", code: "text-x-script", text: "text-x-generic",
  file: "text-x-generic"
}

function extension(name) {
  const n = String(name || "")
  const i = n.lastIndexOf(".")
  return i > 0 && i < n.length - 1 ? n.slice(i + 1).toLowerCase() : ""
}

// "folder", "image", … or "file"
function kindOf(item) {
  if (item && item.isDir) return "folder"
  const ext = extension(item ? item.name : "")
  for (const k of Object.keys(KINDS)) if (KINDS[k].indexOf(ext) >= 0) return k
  return "file"
}

function iconFor(item) {
  return ICONS[kindOf(item)]
}

// only these get a thumbnail looked up (the cache holds them for images, videos, PDFs)
function hasThumbnail(item) {
  const k = kindOf(item)
  return k === "image" || k === "video" || k === "pdf"
}

// ---------------------------------------------------------------- sorting

// names in natural order, case ignored: "document-2" before "document-10"
function compareNames(a, b) {
  const split = s => String(s).toLowerCase().match(/\d+|\D+/g) || []
  const x = split(a), y = split(b)
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue
    const nx = /^\d/.test(x[i]), ny = /^\d/.test(y[i])
    if (nx && ny && Number(x[i]) !== Number(y[i])) return Number(x[i]) - Number(y[i])
    return x[i] < y[i] ? -1 : 1
  }
  return x.length - y.length
}

function _byName(a, b) {
  return compareNames(a.name, b.name)
}

// a new array, sorted: folders first, then
//   name      a → z (case ignored, numbers in natural order)
//   kind      by kind word, then name
//   modified  newest first, then name
//   size      largest first, then name (folders by name)
function sortItems(items, sort) {
  const s = SORTS.indexOf(sort) >= 0 ? sort : "modified"
  const list = Array.isArray(items) ? items.filter(i => i) : []
  return list.sort((a, b) => {
    if (!!a.isDir !== !!b.isDir) return a.isDir ? -1 : 1
    let c = 0
    if (s === "kind") c = kindOf(a) < kindOf(b) ? -1 : kindOf(a) > kindOf(b) ? 1 : 0
    else if (s === "modified") c = (b.modified || 0) - (a.modified || 0)
    else if (s === "size" && !a.isDir) c = (b.size || 0) - (a.size || 0)
    return c !== 0 ? c : _byName(a, b)
  })
}

// ---------------------------------------------------------------- trash

// a .trashinfo file → { path, deleted (ms, local time; NaN if missing) } or null when it
// isn't one. Path is percent-encoded (freedesktop trash spec); DeletionDate is
// YYYY-MM-DDThh:mm:ss in local time.
function parseTrashInfo(text) {
  const lines = String(text || "").split(/\r?\n/)
  let inGroup = false, path = null, date = ""
  for (const raw of lines) {
    const l = raw.trim()
    if (l.startsWith("[")) {
      inGroup = l === "[Trash Info]"
      continue
    }
    if (!inGroup) continue
    const eq = l.indexOf("=")
    if (eq < 0) continue
    const k = l.slice(0, eq).trim(), v = l.slice(eq + 1).trim()
    if (k === "Path") {
      try {
        path = decodeURIComponent(v)
      } catch (e) {
        path = v
      }
    } else if (k === "DeletionDate") {
      date = v
    }
  }
  if (path === null || path === "") return null
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(date)
  const deleted = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : NaN
  return { path: path, deleted: deleted }
}

// ---------------------------------------------------------------- thumbnails

// file:// URI of a path, percent-encoded as the thumbnail spec hashes it
function fileUri(path) {
  return "file://" + String(path).split("/").map(s => encodeURIComponent(s)
    .replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase())).join("/")
}

// where the freedesktop cache keeps a file's thumbnail: <dir>/<size>/<md5 of its URI>.png.
// md5hex: the md5 of fileUri(path), computed by the caller (Qt.md5)
function thumbnailPath(cacheDir, size, md5hex) {
  return String(cacheDir) + "/" + (size || "normal") + "/" + String(md5hex).toLowerCase() + ".png"
}

// ---------------------------------------------------------------- text

// "1 item", "24 items"
function countLabel(n) {
  const c = Math.max(0, Math.floor(Number(n) || 0))
  return c + (c === 1 ? " item" : " items")
}

// bytes → "512 B", "1.4 kB", "23 MB", "1.2 GB" (SI, as GNOME shows them)
function sizeLabel(bytes) {
  let b = Math.max(0, Number(bytes) || 0)
  if (b < 1000) return Math.round(b) + " B"
  const units = ["kB", "MB", "GB", "TB"]
  let u = -1
  while (b >= 1000 && u < units.length - 1) {
    b /= 1000
    u++
  }
  return (b < 10 ? (Math.round(b * 10) / 10).toString() : Math.round(b).toString()) + " " + units[u]
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

// ms → "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", "12 nov", "12 nov 2025"
// (local time; days counted by calendar day)
function relativeTime(ms, now) {
  if (!isFinite(ms)) return ""
  const d = new Date(ms), n = new Date(now)
  const diff = now - ms
  if (diff < 60000) return "just now"
  if (diff < 3600000) return Math.floor(diff / 60000) + " min ago"
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((day(n) - day(d)) / 86400000)
  if (days === 0) return Math.floor(diff / 3600000) + " h ago"
  if (days === 1) return "yesterday"
  if (days < 7) return days + " days ago"
  const s = d.getDate() + " " + MONTHS[d.getMonth()]
  return d.getFullYear() === n.getFullYear() ? s : s + " " + d.getFullYear()
}

// the list row's second line: "1.4 MB · 3 days ago"; folders: the date alone
function detailLabel(item, now) {
  const when = relativeTime(item.modified, now)
  if (item.isDir) return when
  return sizeLabel(item.size) + (when ? " · " + when : "")
}
