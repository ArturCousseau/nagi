// The themes installed: Nagi's (<repo>/themes) and the user's (<config>/themes/<id>), the
// second over their base by the rule of shell/js/themes.js, the shell's own (task 47c).
// Env (tests): NAGI_PATH (the repo), NAGI_CONFIG_DIR.
import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
import vm from "node:vm"
import { root, configDir, fail, read, readJson, writeFile } from "./nagi-theme-lib.mjs"

export const rules = vm.createContext({})
vm.runInContext(fs.readFileSync(path.join(root, "shell/js/themes.js"), "utf8"), rules, { filename: "themes.js" })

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
export const isUser = id => rules.validId(id) && !isRepo(id) && read(path.join(userDir, id, "theme.json")) !== null

export const settingsFile = path.join(configDir, "settings.json")
const appearance = () => readJson(settingsFile).appearance || {}

// settings.json with `change` done to its `appearance`; one that isn't valid JSON is left alone
export function saveAppearance(change) {
  const settings = readJson(settingsFile)
  if (fs.existsSync(settingsFile) && Object.keys(settings).length === 0 && fs.readFileSync(settingsFile, "utf8").trim() !== "{}")
    fail(settingsFile + " is not valid JSON: fix it first")
  settings.appearance = change({ ...(settings.appearance || {}) })
  writeFile(settingsFile, JSON.stringify(settings, null, 2) + "\n")
}

// Hyprland's borders, windows and background follow the theme (default/hypr/look.lua): reload only
// a Hyprland that loads Nagi's config (NAGI_HYPR) or the nested one, as `nagi settings`
export function reloadHyprland() {
  if (process.env.NAGI_HYPR === "1" || process.env.NAGI_NESTED === "1") spawnSync("hyprctl", ["reload"], { stdio: "ignore" })
}

// the theme in use: appearance.theme else the default
export function activeTheme() {
  const id = appearance().theme
  return typeof id === "string" && id ? id : rules.DEFAULT
}

// id → { id, user, base, tokens, problems, accents, accent }, or null when no theme has that
// name (a theme of the user's: `fonts` too, as its file asks for them). The tokens have the colors of the accent chosen for that theme (none: its default)
export function load(id) {
  const t = plain(id)
  if (!t) return t
  const made = withAccent(t), problem = glance(id).problem
  return problem ? { ...made, problems: [...made.problems, problem] } : made
}

// a theme's name, scheme and pair alone, without its fonts and pictures looked for:
// { id, label, scheme, pair, problem }, or null. `pair`: the id, "" with none or one that can't be used
export function glance(id) {
  const t = glimpse(id)
  if (!t) return null
  const other = rules.validId(t.pair) ? glimpse(t.pair) : null
  const problem = rules.pairProblem(id, t.scheme, t.pair, other ? other.scheme : "")
  return { id, label: t.label, scheme: t.scheme, pair: t.pair && !problem ? t.pair : "", problem }
}

function glimpse(id) {
  const name = t => typeof t.name === "string" && t.name ? t.name : id
  const nagis = isRepo(id) && repoTheme(id)
  if (nagis) return { label: name(nagis), scheme: nagis.scheme || "dark", pair: nagis.pair }
  if (!isUser(id)) return null
  const own = rules.readUser(read(path.join(userDir, id, "theme.json")), isRepo)
  const t = own.theme || {}, base = repoTheme(own.base) || {}
  return { label: name(t), scheme: rules.SCHEMES.includes(t.scheme) ? t.scheme : base.scheme || "dark", pair: t.pair }
}

// the tokens with the colors of the accent chosen for that theme's id (none: its default)
export function withAccent(t) {
  const made = rules.accented(t.tokens, rules.choiceOf(appearance(), t.id))
  return { ...t, tokens: made.tokens, accents: made.list, accent: made.id, problems: made.problem ? [...t.problems, made.problem] : t.problems }
}

// one of Nagi's pictures (`kind`: "" the desktop's, "lock")
const picture = (kind, name) => fs.existsSync(path.join(root, "default/wallpapers", kind, name, "1920x1080.png"))

// fontconfig's own words on a font: null when it isn't there to ask
const fontconfig = (...args) => {
  const r = spawnSync(args[0], args.slice(1), { encoding: "utf8" })
  return r.error ? null : r.stdout
}
let families = null
function isInstalled(name) {
  if (families === null) families = (fontconfig("fc-list", ":", "family") ?? "\0").toLowerCase().replaceAll("\\", "").split(/[,\n]/)
  return families[0] === "\0" || families.includes(name.toLowerCase())
}

// the family of a role's font ({ family } | { files }), as the shell comes to it (Theme.qml
// _familyOf); "" when it can't be had: the base's, and why goes to `problems`
function fontFamily(asked, dir, at, problems) {
  if (asked.family) {
    const own = rules.BUNDLED.find(f => f.toLowerCase() === asked.family.toLowerCase())
    if (own || isInstalled(asked.family)) return own || asked.family
    problems.push(at + ": \"" + asked.family + "\" is not installed")
    return ""
  }
  let family = ""
  const home = fs.realpathSync(dir)
  for (const f of asked.files) {
    let real = ""
    try { real = fs.realpathSync(path.join(dir, f)) } catch (e) { /* not there */ }
    if (!real) problems.push(at + ": no such file in the theme's folder: " + f)
    else if (!real.startsWith(home + path.sep)) problems.push(at + ": " + f + " is a link that leads out of the theme's folder")
    else {
      const found = fs.statSync(real).isFile() ? fontconfig("fc-scan", "--format", "%{family[0]}\n", real) : ""
      const name = found === null ? path.basename(f) : found.split("\n")[0]
      if (!name) problems.push(at + ": " + f + " is not a font that opens")
      else if (!family) family = name
      else if (family !== name) problems.push(at + ": " + f + " is of another family (" + name + ", not " + family + ")")
    }
  }
  return family
}

function plain(id) {
  if (isRepo(id)) {
    const tokens = repoTheme(id)
    return tokens && { id, user: false, base: id, tokens, problems: [] }
  }
  if (!isUser(id)) return null
  const dir = path.join(userDir, id)
  return fromFile(id, dir, path.join(dir, "theme.json"))
}

// a theme of the user's from any folder over its base: the one in <config>/themes, or a draft
// elsewhere (`nagi theme preview`). `broken`: the file gave no theme at all (the base alone)
export function fromFile(id, dir, file) {
  const own = rules.readUser(read(file), isRepo)
  const base = repoTheme(own.base) || repoTheme(rules.DEFAULT)
  const made = rules.combine(base, own.theme, id, dir)
  const tokens = made.tokens
  const problems = [...own.problems, ...made.problems]
  if (made.image) {
    if (fs.existsSync(made.image)) tokens.wallpaper = made.image
    else problems.push("wallpaper: no such file in the theme's folder: " + path.relative(dir, made.image))
  } else if (tokens.wallpaper !== base.wallpaper && tokens.wallpaper && !picture("", tokens.wallpaper)) {
    problems.push("wallpaper: Nagi has none called " + tokens.wallpaper)
    tokens.wallpaper = base.wallpaper
  }
  const lock = tokens.lock || {}, was = base.lock || {}
  if (made.lockImage) {
    if (fs.existsSync(made.lockImage)) lock.wallpaper = made.lockImage
    else problems.push("lock.wallpaper: no such file in the theme's folder: " + path.relative(dir, made.lockImage))
  } else if (lock.wallpaper !== was.wallpaper && lock.wallpaper && !picture("lock", lock.wallpaper)) {
    problems.push("lock.wallpaper: Nagi has none called " + lock.wallpaper)
    lock.wallpaper = was.wallpaper
  }
  for (const role of rules.ROLES) if (made.fonts[role]) {
    const family = fontFamily(made.fonts[role], dir, "font." + role, problems)
    if (family) tokens.font[role] = family
  }
  return { id, user: true, base: own.base, tokens, fonts: made.fonts, dir, broken: !own.theme, problems: [...problems] }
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
    if (isRepo(id)) problems.push({ id, text: "has the name of a theme of Nagi's: Nagi's is used" })
    else if (!rules.validId(id)) problems.push({ id, text: "not a usable folder name (letters, digits, . _ -)" })
    else themes.push({ value: id, label: String(load(id).tokens.name), user: true })
  }
  return { themes, problems }
}
