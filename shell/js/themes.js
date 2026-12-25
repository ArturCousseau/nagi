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

// Colors a user theme leaves out follow the ones it sets (47d), so a file with only the main
// colors is legible: [name, follows, how much of `toward`]. One whose relative isn't set either
// keeps the base's.
var FOLLOWS = [
  ["bgAlt", "bg"], ["surface", "bgAlt", 0.06, "fg"], ["surfaceAlt", "surface", 0.08, "fg"], ["raised", "surface"],
  ["border", "surface", 0.2, "fg"], ["line", "border"], ["barLine", "line"],
  ["fgMuted", "fg", 0.15, "bgAlt"], ["fgSubtle", "fgMuted", 0.12, "bgAlt"], ["off", "fgMuted", 0.3, "bgAlt"],
  ["offMuted", "off", 0.3, "bgAlt"], ["offDim", "off", 0.5, "bgAlt"], ["fieldLine", "off"],
  ["fgStrong", "fg"], ["item", "fg"], ["label", "fg"],
  ["valueTop", "fgStrong"], ["valueBottom", "fg"], ["valueBigTop", "fgStrong"], ["valueBigBottom", "fg"],
  ["valueMutedTop", "off"], ["valueMutedBottom", "offMuted"], ["keyTop", "surfaceAlt"], ["keyBottom", "surface"],
  ["activeText", "active"], ["activeFg", "bg"]
]

function mix(a, b, part) {
  var out = "#"
  for (var i = 5; i >= 1; i -= 2) {
    var x = parseInt(a.substr(a.length - 1 - i, 2), 16), y = parseInt(b.substr(b.length - 1 - i, 2), 16)
    out += ("0" + Math.round(x + (y - x) * part).toString(16)).slice(-2)
  }
  return out
}

function follow(colors, own, base) {
  var set = {}
  for (var k in own) if (typeof own[k] === "string" && HEX.test(own[k])) set[k] = true
  for (var i = 0; i < FOLLOWS.length; i++) {
    var f = FOLLOWS[i]
    if (set[f[0]] || !set[f[1]]) continue
    colors[f[0]] = f[2] ? mix(colors[f[1]], colors[f[3]], f[2]) : colors[f[1]]
    set[f[0]] = true
  }
  // the capture's frame: the stamp's color where it is so in the base, else the strong text's
  var lead = base.selection === base.active ? "active" : "fgStrong"
  if (!set.selection && set[lead]) colors.selection = colors[lead]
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
  if (user && isObject(user.color) && isObject(tokens.color)) follow(tokens.color, user.color, base.color)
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
