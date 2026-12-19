// `nagi theme list|get|set <id> [--json]`: the shell's theme (themes/<id>/theme.json).
// The choice is appearance.theme of <config>/settings.json; the shell watches that file and
// switches live (shell/Theme.qml); Hyprland is reloaded so look.lua takes the theme's colors.
// An old id (nagi-dark) is accepted and converted in silence.
//   called by nagi-theme.mjs (`nagi theme list|get|set`)
// Env (tests): NAGI_PATH (the repo), NAGI_CONFIG_DIR.
import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { root, configDir, fail, print, readJson, writeFile } from "./nagi-theme-lib.mjs"

export const DEFAULT = "nagi-shizuka"
export const RENAMED = { "nagi-dark": "nagi-shizuka" }
const settingsFile = path.join(configDir, "settings.json")

const canon = id => RENAMED[id] || id

// the installed themes: a folder of themes/ (not _fallback) with a theme.json that parses
function installed() {
  const dir = path.join(root, "themes")
  const found = []
  for (const id of fs.readdirSync(dir).sort()) {
    if (id.startsWith("_")) continue
    try {
      const t = JSON.parse(fs.readFileSync(path.join(dir, id, "theme.json"), "utf8"))
      found.push({ value: id, label: typeof t.name === "string" && t.name ? t.name : id })
    } catch (e) { /* not a theme */ }
  }
  return found
}

function current() {
  const id = (readJson(settingsFile).appearance || {}).theme
  return typeof id === "string" && id ? canon(id) : DEFAULT
}

function main(args) {
  const json = args.includes("--json")
  const words = args.filter(a => a !== "--json")
  const [verb, id] = words
  const list = installed()
  const now = current()
  if (verb === "list" && words.length === 1)
    print(json ? list.map(t => ({ ...t, current: t.value === now })) : list.map(t => t.value + (t.value === now ? " *" : "")).join("\n"))
  else if (verb === "get" && words.length === 1) {
    const t = list.find(t => t.value === now)
    print(json ? { value: now, label: t ? t.label : now, installed: !!t } : now)
  } else if (verb === "set" && words.length === 2) {
    const want = canon(id)
    const t = list.find(t => t.value === want)
    if (!t) fail("no theme \"" + id + "\" (nagi theme list)")
    const settings = readJson(settingsFile)
    if (fs.existsSync(settingsFile) && Object.keys(settings).length === 0 && fs.readFileSync(settingsFile, "utf8").trim() !== "{}")
      fail(settingsFile + " is not valid JSON: fix it first")
    settings.appearance = { ...(settings.appearance || {}), theme: want }
    writeFile(settingsFile, JSON.stringify(settings, null, 2) + "\n")
    // Hyprland's borders and background follow the theme (default/hypr/look.lua): reload only
    // a Hyprland that loads Nagi's config (NAGI_HYPR) or the nested one, as `nagi settings`
    if (want !== now && (process.env.NAGI_HYPR === "1" || process.env.NAGI_NESTED === "1"))
      spawnSync("hyprctl", ["reload"], { stdio: "ignore" })
    print(json ? { value: want, label: t.label } : want)
    // the login screen has its own copy of the theme (44f: install/greeter.sh copies appearance.theme)
    if (!json && want !== now) print("The login screen keeps its theme until it is installed again: nagi greeter install")
  } else fail("usage: nagi theme list [--json] | get [--json] | set <id> [--json]")
}

export { main as select, current as activeTheme }
