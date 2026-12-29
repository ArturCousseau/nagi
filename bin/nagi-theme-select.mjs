// `nagi theme list|get|set <id>|new|check|accent [--json]`: the shell's theme (themes/<id>/theme.json,
// and the user's own in <config>/themes/<id>/, nagi-theme-user.mjs).
// The choice is appearance.theme of <config>/settings.json; the shell watches that file and
// switches live (shell/Theme.qml); Hyprland is reloaded so look.lua takes the theme's colors.
// `accent`: the choice among a theme's own accents, kept for each theme in appearance.accents.
// Both refresh the toolkits' colors (`nagi theme apps`) where they were applied.
// An old id (nagi-dark) is accepted and converted in silence.
//   called by nagi-theme.mjs (`nagi theme list|get|set`)
// Env (tests): NAGI_PATH (the repo), NAGI_CONFIG_DIR.
import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { fail, print, readJson, writeFile } from "./nagi-theme-lib.mjs"
import { RENAMED, rules, userDir, isRepo, load, installed, settingsFile, activeTheme } from "./nagi-theme-user.mjs"
import { refreshApps } from "./nagi-theme-apps.mjs"

export const DEFAULT = rules.DEFAULT

const canon = id => RENAMED[id] || id

const current = activeTheme

// settings.json with `change` done to its `appearance`; one that isn't valid JSON is left alone
function saveAppearance(change) {
  const settings = readJson(settingsFile)
  if (fs.existsSync(settingsFile) && Object.keys(settings).length === 0 && fs.readFileSync(settingsFile, "utf8").trim() !== "{}")
    fail(settingsFile + " is not valid JSON: fix it first")
  settings.appearance = change({ ...(settings.appearance || {}) })
  writeFile(settingsFile, JSON.stringify(settings, null, 2) + "\n")
}

// Hyprland's borders, windows and background follow the theme (default/hypr/look.lua): reload only
// a Hyprland that loads Nagi's config (NAGI_HYPR) or the nested one, as `nagi settings`
function reloadHyprland() {
  if (process.env.NAGI_HYPR === "1" || process.env.NAGI_NESTED === "1") spawnSync("hyprctl", ["reload"], { stdio: "ignore" })
}

// every problem of the user's themes, and of the chosen one not being there (`nagi doctor`);
// `level` "warning": it works as written, but reads badly
function check() {
  const { themes, problems } = installed()
  const out = problems.map(p => ({ ...p, level: "error" }))
  for (const t of themes) {
    if (!t.user && t.value !== current()) continue
    const theme = load(t.value)
    for (const text of theme.problems) out.push({ id: t.value, text, level: "error" })
    if (t.user) for (const text of rules.warnings(theme.tokens)) out.push({ id: t.value, text, level: "warning" })
  }
  if (!themes.some(t => t.value === current())) out.push({ id: current(), text: "is the chosen theme and isn't installed: " + DEFAULT + " is used", level: "error" })
  return out
}

const warnings = list => { for (const p of list) console.error("nagi: theme: " + p.id + ": " + p.text) }

// `nagi theme accent list|get|set <id>`: the accents of the theme in use, when it offers any
function accent(words, json) {
  const id = current()
  const t = load(id) || load(DEFAULT)
  const [verb, want] = words
  if (verb === "list" && words.length === 1) {
    return print(json ? t.accents.map(a => ({ value: a.id, label: a.name, current: a.id === t.accent, color: a.active }))
                      : t.accents.map(a => a.id + (a.id === t.accent ? " *" : "")).join("\n"))
  }
  if (verb === "get" && words.length === 1) {
    warnings(t.problems.filter(p => p.startsWith("has no accent")).map(text => ({ id: t.id, text })))
    const a = t.accents.find(a => a.id === t.accent)
    return print(json ? { value: t.accent, label: a ? a.name : "" } : t.accent)
  }
  if (verb !== "set" || words.length !== 2) fail("usage: nagi theme accent list|get [--json] | set <id> [--json]")
  const a = t.accents.find(a => a.id === want)
  if (!a) fail(t.accents.length ? "no accent \"" + want + "\" in " + t.id + " (nagi theme accent list)" : t.id + " has one color only: it offers no accents")
  saveAppearance(now => ({ ...now, accents: { ...(rules.isObject(now.accents) ? now.accents : {}), [t.id]: a.id } }))
  if (a.id !== t.accent) reloadHyprland()
  refreshApps()
  print(json ? { value: a.id, label: a.name } : a.id)
}

// a new user theme: a folder with a short theme.json that works, its main colors to edit, and
// where its scheme, its fonts, its level bars and its windows are said
const MAIN = ["bg", "bgAlt", "surface", "border", "line", "fg", "fgMuted", "fgStrong", "item", "active"]
function create(name, from) {
  const id = name.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9._]+/g, "-").replace(/^[-._]+|[-._]+$/g, "")
  if (!rules.validId(id)) fail("new: \"" + name + "\" gives no folder name: use letters or digits")
  if (isRepo(id) || RENAMED[id]) fail("new: \"" + id + "\" is a theme of Nagi's: pick another name")
  const dir = path.join(userDir, id)
  if (fs.existsSync(dir)) fail("new: there is one already: " + dir)
  const source = load(canon(from))
  if (!source) fail("new: no theme \"" + from + "\" (nagi theme list)")
  const color = {}
  for (const k of MAIN) color[k] = source.tokens.color[k]
  const { scheme, accents, window, meter } = source.tokens
  // a font file stays in the source's folder: the new theme starts with the base's font there
  const font = {}
  for (const role of rules.ROLES) font[role] = (source.fonts?.[role]?.files ? load(source.base) : source).tokens.font[role]
  writeFile(path.join(dir, "theme.json"), JSON.stringify({ name: name.trim(), base: source.base, scheme, color, ...(accents ? { accents } : {}), font, meter: { style: meter.style }, window }, null, 2) + "\n")
  return { value: id, path: path.join(dir, "theme.json") }
}

function main(args) {
  const json = args.includes("--json")
  const words = args.filter(a => a !== "--json")
  const [verb, id] = words
  if (verb === "resolve" && words.length === 2) {
    // what a theme is once over its base (default/hypr/look.lua reads its colors here)
    const t = load(canon(id)) || load(DEFAULT)
    warnings(t.problems.map(text => ({ id: t.id, text })))
    return print(t.tokens)
  }
  if (verb === "accent") return accent(words.slice(1), json)
  if (verb === "check" && words.length === 1) {
    const out = check()
    return print(json ? out : out.map(p => p.id + ": " + (p.level === "warning" ? "warning: " : "") + p.text).join("\n"))
  }
  if (verb === "new") {
    const at = words.indexOf("--from")
    const from = at < 0 ? current() : words[at + 1]
    const rest = words.slice(1).filter((w, i) => at < 0 || (i + 1 !== at && i + 1 !== at + 1))
    if (rest.length !== 1 || !from) fail("usage: nagi theme new <name> [--from <theme>] [--json]")
    const made = create(rest[0], load(canon(from)) || at >= 0 ? from : DEFAULT)
    return print(json ? made : made.path + "\nUse it: nagi theme set " + made.value)
  }
  const { themes: list, problems } = installed()
  const now = current()
  if (verb === "list" && words.length === 1) {
    warnings(problems)
    print(json ? list.map(t => ({ value: t.value, label: t.label, current: t.value === now })) : list.map(t => t.value + (t.value === now ? " *" : "")).join("\n"))
  } else if (verb === "get" && words.length === 1) {
    const t = list.find(t => t.value === now)
    print(json ? { value: now, label: t ? t.label : now, installed: !!t } : now)
  } else if (verb === "set" && words.length === 2) {
    const want = canon(id)
    const t = list.find(t => t.value === want)
    if (!t) {
      warnings(problems.filter(p => p.id === want))
      fail("no theme \"" + id + "\" (nagi theme list)")
    }
    const theme = load(want)
    warnings(theme.problems.map(text => ({ id: want, text })))
    saveAppearance(a => ({ ...a, theme: want }))
    // one of the user's set again: its file may have changed since Hyprland and the apps read it
    if (want !== now || theme.user) reloadHyprland()
    refreshApps()
    print(json ? { value: want, label: t.label } : want)
    // the login screen has its own copy of the theme (44f: install/greeter.sh copies it), and
    // never reads the home folder: a theme of the user's shows as its base
    if (!json && want !== now)
      print(theme.user ? "The login screen can't read your themes: it takes the base (" + theme.base + ") when it is installed again: nagi greeter install"
                       : "The login screen keeps its theme until it is installed again: nagi greeter install")
  } else fail("usage: nagi theme list [--json] | get [--json] | set <id> [--json] | new <name> [--from <theme>] | accent list|get|set <id>")
}

export { main as select, current as activeTheme, RENAMED }
