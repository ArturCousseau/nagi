// What nagi-system.mjs (default-app) and nagi-apps.mjs (nagi apps) share: the desktop entries of the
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
    mime: list(kv.MimeType), categories: list(kv.Categories), exec: kv.Exec || "", icon: kv.Icon || "" }
}

export const appList = root => JSON.parse(fs.readFileSync(path.join(root, "default/nagi/apps.json"), "utf8"))
