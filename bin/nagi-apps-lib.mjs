// What nagi-system.mjs (default-app), nagi-apps.mjs (nagi apps) and nagi-shortcuts.mjs share: the desktop entries of the
// machine and the list of apps Nagi offers (default/nagi/apps.json).
import fs from "node:fs"
import path from "node:path"

// the data folders, in order: XDG_DATA_HOME, then XDG_DATA_DIRS
export function dataDirs() {
  const home = process.env.HOME || ""
  return [process.env.XDG_DATA_HOME || path.join(home, ".local/share")]
    .concat((process.env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(":")).filter(Boolean)
}

// every application desktop entry, the first of each id
export function desktopEntries() {
  // NAGI_APP_DIRS (tests, nested --fake-system): only these data folders
  const dirs = (process.env.NAGI_APP_DIRS ? process.env.NAGI_APP_DIRS.split(":").filter(Boolean) : dataDirs())
    .map(d => path.join(d, "applications"))
  const seen = new Map()
  const walk = (base, rel) => {
    let names = []
    try { names = fs.readdirSync(path.join(base, rel), { withFileTypes: true }) } catch (e) { return }
    for (const e of names) {
      const r = rel ? rel + "/" + e.name : e.name
      if (e.isDirectory()) walk(base, r)
      else if (e.name.endsWith(".desktop")) {
        const id = r.replace(/\//g, "-")
        if (!seen.has(id)) seen.set(id, parseDesktop(path.join(base, r), id))
      }
    }
  }
  for (const d of dirs) walk(d, "")
  return [...seen.values()].filter(e => e && e.type === "Application" && !e.hidden)
}

function parseDesktop(file, id) {
  let text
  try { text = fs.readFileSync(file, "utf8") } catch (e) { return null }
  const kv = {}
  let inMain = false
  for (const line of text.split("\n")) {
    const t = line.trim()
    if (t.startsWith("[")) { inMain = t === "[Desktop Entry]"; continue }
    const m = inMain && /^([A-Za-z0-9-]+)\s*=\s*(.*)$/.exec(t)
    if (m && !(m[1] in kv)) kv[m[1]] = m[2]
  }
  const list = s => (s || "").split(";").map(x => x.trim()).filter(Boolean)
  return { id, name: kv.Name || id.replace(/\.desktop$/, ""), type: kv.Type, hidden: kv.Hidden === "true",
    mime: list(kv.MimeType), categories: list(kv.Categories), exec: kv.Exec || "", icon: kv.Icon || "", comment: kv.Comment || "",
    file, terminal: kv.Terminal === "true" }
}

export const appList = root => JSON.parse(fs.readFileSync(path.join(root, "default/nagi/apps.json"), "utf8"))

// each role's MIME types, the first is the one asked for and always set; the others are
// set only when the app lists them, or is one of Nagi's list for that role (default/nagi/apps.json:
// Zed lists only text/plain and opens them all, VS Code not even that). browser: xdg-settings; terminal: settings.json
export const ROLES = {
  browser: ["x-scheme-handler/http", "x-scheme-handler/https", "text/html"],
  files: ["inode/directory"],
  editor: ["text/plain", "text/markdown", "text/x-log", "application/json", "application/x-shellscript", "text/x-python",
    "text/x-csrc", "text/x-chdr", "text/x-c++src", "application/xml", "text/css", "text/javascript", "application/toml", "application/yaml"],
  image: ["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp", "image/svg+xml", "image/tiff", "image/avif", "image/heic"],
  video: ["video/mp4", "video/x-matroska", "video/webm", "video/quicktime", "video/x-msvideo", "video/mpeg", "video/ogg"],
  audio: ["audio/mpeg", "audio/flac", "audio/ogg", "audio/x-wav", "audio/wav", "audio/mp4", "audio/aac", "audio/opus", "audio/x-vorbis+ogg"],
  pdf: ["application/pdf"],
  mail: ["x-scheme-handler/mailto"],
  terminal: [],
}

// the installed apps that can take a role, by name: what `nagi default-app list` and the setup offer.
// apps: Nagi's list, whose apps fit their roles whatever their entries say
export function handlersOf(role, entries, apps) {
  const known = new Set(apps.filter(a => a.roles.includes(role)).map(a => a.desktop))
  const fits = role === "terminal" ? e => e.categories.includes("TerminalEmulator")
    : role === "browser" ? e => e.mime.includes("x-scheme-handler/http") || e.mime.includes("x-scheme-handler/https")
    : e => e.mime.includes(ROLES[role][0])
  return entries.filter(e => known.has(e.id) || fits(e))
    .map(e => ({ value: e.id, label: e.name, mime: e.mime, exec: e.exec, icon: e.icon, comment: e.comment, known: known.has(e.id) }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.value.localeCompare(b.value))
}

// a browser based on Chromium, by its id or program: it runs web apps
export const CHROMIUM = /(^|[^a-z])(chromium|google-chrome|chrome|brave|microsoft-edge|msedge|vivaldi|opera|helium|thorium|cromite)/i
