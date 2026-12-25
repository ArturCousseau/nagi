// A theme of the user's over a theme of Nagi's (task 47c, docs/agents/theme.md): the one rule
// for everything that reads theme.json. The shell (Theme.qml, ThemeMini) imports this; node
// (`nagi theme`, doctor, Hyprland's look.lua through `nagi theme resolve`) runs it too.
// Pure: no Qt globals, no imports.

var DEFAULT = "nagi-shizuka"
var IMAGE = /\.(png|jpe?g|webp)$/i
var HEX = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

// a theme's folder name: nothing that leaves the themes folder; "_" is Nagi's (_fallback)
function validId(id) {
  return typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)
}

// a user's theme.json → { theme: object | null, base: id, problems: [text] }. `isBase(id)`: a
// theme of Nagi's. A file that isn't valid JSON still says its base, when that line reads
function readUser(text, isBase) {
  var theme = null
  var problems = []
  var base = ""
  try {
    var v = JSON.parse(text)
    if (isObject(v)) theme = v
    else problems.push("theme.json is not an object")
  } catch (e) {
    problems.push("theme.json is not valid JSON (" + e.message + ")")
  }
  if (theme) {
    if (typeof theme.base === "string") base = theme.base
    else if (theme.base !== undefined) problems.push("base is not a theme's name")
  } else {
    var m = /"base"\s*:\s*"([^"]*)"/.exec(String(text || ""))
    if (m) base = m[1]
  }
  if (base === "nagi-dark") base = DEFAULT
  if (base !== "" && !isBase(base)) {
    problems.push("base \"" + base + "\" is not a theme of Nagi's")
    base = ""
  }
  return { theme: theme, base: base || DEFAULT, problems: problems }
}

function kind(v) {
  return Array.isArray(v) ? "list" : v === null ? "null" : typeof v
}

// `over` on `base`, key by key: what is not of the base's kind (a text where a number goes, a
// color that isn't #rrggbb or #aarrggbb) keeps the base's value
function overlay(base, over, path, problems) {
  var out = {}
  for (var k in base) out[k] = base[k]
  for (var key in over) {
    var at = path ? path + "." + key : key
    var was = base[key]
    var now = over[key]
    var isColor = path === "color" || (typeof was === "string" && HEX.test(was))
    if (isColor && (typeof now !== "string" || !HEX.test(now))) problems.push(at + " is not a color (#rrggbb)")
    else if (was === undefined) out[key] = now
    else if (kind(was) !== kind(now)) problems.push(at + " is a " + kind(now) + ", not a " + kind(was))
    else if (isObject(was)) out[key] = overlay(was, now, at, problems)
    else out[key] = now
  }
  return out
}

// base: the parsed theme.json of Nagi's; user: the user's (or null: broken); dir: the user
// theme's folder → { tokens, image, problems }. `name` is the user's (none: the id).
// `wallpaper`: a name of Nagi's, or a picture inside the folder (`image`: its full path, which
// the caller checks exists; missing: the base's)
function combine(base, user, id, dir) {
  var problems = []
  var over = {}
  for (var k in user || {}) if (k !== "base" && k !== "name" && k !== "wallpaper") over[k] = user[k]
  var tokens = overlay(base, over, "", problems)
  tokens.name = user && typeof user.name === "string" && user.name ? user.name : id
  var image = ""
  var w = user ? user.wallpaper : undefined
  if (w !== undefined) {
    if (typeof w === "string" && IMAGE.test(w) && w.charAt(0) !== "/" && w.split("/").indexOf("..") < 0) image = dir + "/" + w
    else if (typeof w === "string" && /^[A-Za-z0-9_-]*$/.test(w)) tokens.wallpaper = w
    else problems.push("wallpaper is not a name of Nagi's or a picture inside the theme's folder")
  }
  return { tokens: tokens, image: image, problems: problems }
}
