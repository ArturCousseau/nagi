// The themes installed: Nagi's (<repo>/themes) and the user's (<config>/themes/<id>), the
// second over their base by the rule of shell/js/themes.js, the shell's own (task 47c).
// Env (tests): NAGI_PATH (the repo), NAGI_CONFIG_DIR.
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { root, configDir, read, readJson } from "./nagi-theme-lib.mjs"

export const rules = vm.createContext({})
vm.runInContext(fs.readFileSync(path.join(root, "shell/js/themes.js"), "utf8"), rules, { filename: "themes.js" })

export const RENAMED = { "nagi-dark": rules.DEFAULT }
export const userDir = path.join(configDir, "themes")
const repoDir = path.join(root, "themes")

const parse = file => {
  try {
    const v = JSON.parse(fs.readFileSync(file, "utf8"))
    return rules.isObject(v) || (v && typeof v === "object" && !Array.isArray(v)) ? v : null
  } catch (e) { return null }
}
const listDir = dir => {
  try { return fs.readdirSync(dir).sort() } catch (e) { return [] }
}

export const isRepo = id => rules.validId(id) && fs.existsSync(path.join(repoDir, id, "theme.json"))
export const repoTheme = id => parse(path.join(repoDir, id, "theme.json"))

// a user theme's folder: one with a theme.json that reads
export const isUser = id => rules.validId(id) && !isRepo(id) && !RENAMED[id] && read(path.join(userDir, id, "theme.json")) !== null

export const settingsFile = path.join(configDir, "settings.json")
const appearance = () => readJson(settingsFile).appearance || {}

// the theme in use: appearance.theme (an old id converted), else the default
export function activeTheme() {
  const id = appearance().theme
  return typeof id === "string" && id ? RENAMED[id] || id : rules.DEFAULT
}

// id → { id, user, base, tokens, problems, accents, accent }, or null when no theme has that
// name. The tokens have the colors of the accent chosen for that theme (none: its default)
export function load(id) {
  const t = plain(id)
  if (!t) return null
  const made = rules.accented(t.tokens, rules.choiceOf(appearance(), id))
  return { ...t, tokens: made.tokens, accents: made.list, accent: made.id, problems: made.problem ? [...t.problems, made.problem] : t.problems }
}

function plain(id) {
  if (isRepo(id)) {
    const tokens = repoTheme(id)
    return tokens && { id, user: false, base: id, tokens, problems: [] }
  }
  if (!isUser(id)) return null
  const dir = path.join(userDir, id)
  const own = rules.readUser(read(path.join(dir, "theme.json")), isRepo)
  const base = repoTheme(own.base) || repoTheme(rules.DEFAULT)
  const made = rules.combine(base, own.theme, id, dir)
  const tokens = made.tokens
  const problems = [...own.problems, ...made.problems]
  if (made.image) {
    if (fs.existsSync(made.image)) tokens.wallpaper = made.image
    else problems.push("wallpaper: no such file in the theme's folder: " + path.relative(dir, made.image))
  }
  return { id, user: true, base: own.base, tokens, problems: [...problems] }
}

// Nagi's first, then the user's: [{ value, label, user }]; and what is wrong with the folders
export function installed() {
  const themes = [], problems = []
  for (const id of listDir(repoDir)) {
    const t = !id.startsWith("_") && repoTheme(id)
    if (t) themes.push({ value: id, label: typeof t.name === "string" && t.name ? t.name : id, user: false })
  }
  for (const id of listDir(userDir)) {
    if (read(path.join(userDir, id, "theme.json")) === null) continue
    if (isRepo(id) || RENAMED[id]) problems.push({ id, text: "has the name of a theme of Nagi's: Nagi's is used" })
    else if (!rules.validId(id)) problems.push({ id, text: "not a usable folder name (letters, digits, . _ -)" })
    else themes.push({ value: id, label: String(load(id).tokens.name), user: true })
  }
  return { themes, problems }
}
