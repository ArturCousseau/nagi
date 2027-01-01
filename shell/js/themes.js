// A theme of the user's over a theme of Nagi's (task 47c, docs/agents/theme.md): the one rule
// for everything that reads theme.json. The shell (Theme.qml, ThemeMini) imports this; node
// (`nagi theme`, doctor, Hyprland's look.lua through `nagi theme resolve`) runs it too.
// Pure: no Qt globals, no imports.

var DEFAULT = "nagi-shizuka"
var IMAGE = /\.(png|jpe?g|webp)$/i
var HEX = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/
var SCHEMES = ["dark", "light"]

// The `window` group (Hyprland's windows, default/hypr/look.lua): [least, most, whole number].
// Below 0.5 / 0.3 a window is hard to find; the rest is where Hyprland still looks right
var WINDOW = {
  border: [0, 10, true], radius: [0, 30, true], gapsIn: [0, 50, true], gapsOut: [0, 100, true],
  opacity: [0.5, 1, false], inactiveOpacity: [0.3, 1, false], blur: [0, 10, true]
}

// The `meter` group (components/BlockMeter, 53b): the look of a level's bar, and the sizes of the
// smooth ones: px, whole
var METERS = ["blocks", "bar", "slider"]
var METER = { height: [1, 24, true], radius: [0, 12, true], knob: [4, 32, true], knobRadius: [0, 16, true], hit: [16, 48, true] }

// The four roles of `font`, their weights, and the families that come with Nagi (shell/fonts)
var ROLES = ["display", "text", "mono", "monoSmall"]
var WEIGHTS = { displayWeight: [100, 900, true], displayBoldWeight: [100, 900, true], textWeight: [100, 900, true], textMediumWeight: [100, 900, true] }
var BUNDLED = ["Shippori Mincho", "Zen Kaku Gothic New", "Departure Mono", "JetBrains Mono"]
var FONT = /\.(ttf|otf)$/i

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
  ["activeText", "active"], ["activeFg", "bg"], ["dangerText", "danger"], ["dangerFg", "bg"],
  ["backdrop", "scrim"]
]

function mix(a, b, part) {
  var out = "#"
  for (var i = 5; i >= 1; i -= 2) {
    var x = parseInt(a.substr(a.length - 1 - i, 2), 16), y = parseInt(b.substr(b.length - 1 - i, 2), 16)
    out += ("0" + Math.round(x + (y - x) * part).toString(16)).slice(-2)
  }
  return out
}

// WCAG: how light a color is (0–1), and the contrast of two (1–21); alpha is left out
function light(hex) {
  var sum = 0
  var part = [0.0722, 0.7152, 0.2126]
  for (var i = 0; i < 3; i++) {
    var v = parseInt(hex.substr(hex.length - 2 - 2 * i, 2), 16) / 255
    sum += part[i] * (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
  }
  return sum
}

function contrast(a, b) {
  var x = light(a), y = light(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

function lowest(color, on) {
  var least = 21
  for (var i = 0; i < on.length; i++) least = Math.min(least, contrast(color, on[i]))
  return least
}

// `color`, made darker (on a light background; lighter on a dark one) only as far as it takes to
// stand out from all of `on`: its hue stays
function legible(color, on, ratio, toward) {
  var end = "#" + (toward || (light(on[0]) > MIDDLE ? "000000" : "ffffff"))
  var c = color
  for (var part = 0.04; lowest(c, on) < ratio && part <= 1; part += 0.04) c = mix(color, end, part)
  return c
}
// where black and white read the same on a color
var MIDDLE = 0.18

// what is written on a fill: the first of `inks` that reads there, else the best of them
function ink(fill, inks) {
  var best = inks[0]
  for (var i = 0; i < inks.length; i++) {
    if (contrast(inks[i], fill) >= 4.5) return inks[i]
    if (contrast(inks[i], fill) > contrast(best, fill)) best = inks[i]
  }
  return best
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
  return set
}

// A theme of the other scheme than its base's (a light one over Nagi's dark ones): what the
// user left out was made for the base's background. The colors that carry a meaning get
// darker (or lighter) until they read on the new one; what covers the screen is the background.
// What lies on the scrim stays light, as the scrim is dark in both, and gets lighter: a light
// screen under the scrim is a grey, not a black.
var MARKED = [["warning", 4.5], ["charging", 4.5], ["danger", 3], ["dangerText", 4.5], ["activeText", 4.5],
  ["fgSubtle", 4.5], ["off", 4.5], ["tintNeutral", 3], ["tintBlue", 3], ["tintCyan", 3], ["tintPurple", 3],
  ["tintGreen", 3], ["tintOrange", 3], ["tintYellow", 3]]

function turn(tokens, own, base) {
  var c = tokens.color
  var mine = isObject(own.color) ? own.color : {}
  var given = function(k) { return typeof mine[k] === "string" && HEX.test(mine[k]) }
  var on = [c.bg, c.bgAlt, c.surface]
  // as text, from the color itself: Akane's are pale, made for a dark card
  if (!given("activeText")) c.activeText = c.active
  if (!given("dangerText")) c.dangerText = c.danger
  for (var i = 0; i < MARKED.length; i++)
    if (!given(MARKED[i][0])) c[MARKED[i][0]] = legible(c[MARKED[i][0]], on, MARKED[i][1])
  if (!given("activeFg")) c.activeFg = ink(c.active, [c.activeFg, c.bg, c.fg])
  if (!given("dangerFg")) c.dangerFg = ink(c.danger, [c.dangerFg, c.bg, c.fg])
  if (!given("backdrop")) c.backdrop = c.bg
  if (tokens.scheme === "light") {
    // no less scrim where there is text on it, and legible over a white window
    for (var g in SCRIMS) {
      var o = SCRIMS[g], mineToo = isObject(own[g]) && typeof own[g][o] === "number"
      if (isObject(tokens[g]) && !mineToo) tokens[g][o] = Math.max(tokens[g][o], SCRIM)
    }
    var under = [mix("#" + "ffffff", c.scrim, SCRIM)]
    for (i = 0; i < SCRIMMED.length; i++)
      if (!given(SCRIMMED[i][0])) c[SCRIMMED[i][0]] = legible(c[SCRIMMED[i][0]], under, SCRIMMED[i][1], "ffffff")
  }
  if (!given("selection")) c.selection = c.active
  if (!given("sheen")) c.sheen = base.color.sheen
  // a picture behind text (the lock screen): as much of the background over it as the text needs
  if (isObject(tokens.lock) && !(isObject(own.lock) && typeof own.lock.veil === "number")) tokens.lock.veil = VEIL
}
var VEIL = 0.85
// the least scrim with text on it in a light theme, where that is, and what is written there
var SCRIM = 0.6
var SCRIMS = { alttab: "scrimOpacity", capture: "dimOpacity" }
var SCRIMMED = [["scrimText", 4.5], ["scrimHint", 4.5], ["scrimBorder", 3]]

// the capture's words lie on the scrim, not on a surface: they follow the text of a theme
// whose text is light, as the scrim is dark
function overScrim(colors, set, base) {
  var lead = base.scrimText === base.fgMuted ? "fgMuted" : "fgSubtle"
  if (!set.scrimText && set[lead]) colors.scrimText = colors[lead]
  if (!set.scrimHint && set.fgSubtle) colors.scrimHint = colors.fgSubtle
  if (!set.scrimBorder && set.border) colors.scrimBorder = colors.border
  if (!set.scrimValueTop && set.valueTop) colors.scrimValueTop = colors.valueTop
  if (!set.scrimValueBottom && set.valueBottom) colors.scrimValueBottom = colors.valueBottom
}

// the numbers that have a range: outside it, or a part where only whole ones go, the base's.
// `also`: the group's keys that aren't numbers
function ranged(name, limits, tokens, base, also, problems) {
  var w = tokens[name], was = base[name]
  if (!isObject(w) || !isObject(was)) return
  for (var k in w) {
    if (also.indexOf(k) >= 0) continue
    var r = limits[k]
    if (!r) problems.push(name + "." + k + " is not a token")
    else if (w[k] < r[0] || w[k] > r[1]) problems.push(name + "." + k + " " + w[k] + " is outside " + r[0] + " to " + r[1])
    else if (r[2] && w[k] % 1 !== 0) problems.push(name + "." + k + " " + w[k] + " is not a whole number")
    else continue
    if (was[k] === undefined) delete w[k]
    else w[k] = was[k]
  }
}

function ranges(tokens, base, problems) {
  ranged("window", WINDOW, tokens, base, [], problems)
  ranged("meter", METER, tokens, base, ["style"], problems)
  ranged("font", WEIGHTS, tokens, base, ROLES.concat("renderType"), problems)
  if (isObject(tokens.meter) && isObject(base.meter) && METERS.indexOf(tokens.meter.style) < 0) {
    problems.push("meter.style \"" + tokens.meter.style + "\" is not \"" + METERS.join("\", \"") + "\"")
    tokens.meter.style = base.meter.style
  }
  if (isObject(tokens.font) && isObject(base.font) && ["native", "qt"].indexOf(tokens.font.renderType) < 0) {
    problems.push("font.renderType \"" + tokens.font.renderType + "\" is not \"native\" or \"qt\"")
    tokens.font.renderType = base.font.renderType
  }
  if (isObject(tokens.lock) && (tokens.lock.veil < 0 || tokens.lock.veil > 1)) {
    problems.push("lock.veil " + tokens.lock.veil + " is outside 0 to 1")
    tokens.lock.veil = base.lock.veil
  }
}

// a path that stays in the theme's folder as written (where a link leads: who reads the file sees)
function inside(path) {
  return typeof path === "string" && path !== "" && path.charAt(0) !== "/" && path.split("/").indexOf("..") < 0
}

// A role's font, as the user wrote it: a family (one of Nagi's, or installed), a ttf / otf of the
// theme's folder, or a list of them (one family's weights) → { family } | { files: [path] },
// null when it is none of these
function fontOf(value, at, problems) {
  if (typeof value === "string" && value.trim() !== "" && !FONT.test(value) && value.indexOf("/") < 0) return { family: value.trim() }
  var list = Array.isArray(value) ? value : [value], files = []
  for (var i = 0; i < list.length; i++) {
    if (typeof list[i] !== "string" || !FONT.test(list[i])) {
      problems.push(at + " is not a font's name or a ttf / otf file")
      return null
    }
    if (inside(list[i])) files.push(list[i])
    else problems.push(at + ": " + list[i] + " is outside the theme's folder")
  }
  if (!list.length) problems.push(at + " is an empty list")
  return files.length ? { files: files } : null
}

// a picture's value: a name of Nagi's or a file of the folder → { name } | { image } | null
function pictureOf(value, dir) {
  if (typeof value !== "string") return null
  if (IMAGE.test(value) && inside(value)) return { image: dir + "/" + value }
  return /^[A-Za-z0-9_-]*$/.test(value) ? { name: value } : null
}

// ── accents ─────────────────────────────────────────────────────────────
// A theme may offer a list: `accents: [{ id, name, active, activeText, activeFg }]`, the first
// one its default. No list: `color.active` is the only one, and nothing is offered.

// → the entries that can be used; what is wrong with the others goes to `problems`
function accentList(tokens, problems) {
  var list = tokens ? tokens.accents : undefined
  if (list === undefined) return []
  if (!Array.isArray(list)) {
    problems.push("accents is not a list")
    return []
  }
  var out = [], seen = {}
  for (var i = 0; i < list.length; i++) {
    var a = list[i], at = "accents " + (i + 1), why = ""
    if (!isObject(a)) why = " is not { id, name, active }"
    else if (!validId(a.id)) why = " has no usable id (letters, digits, . _ -)"
    else if (seen["#" + a.id]) why = ": \"" + a.id + "\" is there twice"
    else for (var j = 0; j < 3 && !why; j++) {
      var k = ["active", "activeText", "activeFg"][j]
      if ((j === 0 || a[k] !== undefined) && (typeof a[k] !== "string" || !HEX.test(a[k]))) why = " (" + a.id + "): " + k + " is not a color (#rrggbb)"
    }
    if (why) {
      problems.push(at + why)
      continue
    }
    seen["#" + a.id] = true
    out.push({ id: a.id, name: typeof a.name === "string" && a.name ? a.name : a.id, active: a.active, activeText: a.activeText, activeFg: a.activeFg })
  }
  return out
}

// the tokens with the chosen accent's colors: { tokens, list, id, problem }. `choice`: an id,
// or "" for the default. A theme with no list comes back as it is
function accented(tokens, choice) {
  var list = accentList(tokens, [])
  if (list.length === 0 || !isObject(tokens.color)) return { tokens: tokens, list: [], id: "", problem: "" }
  var pick = null
  for (var i = 0; i < list.length; i++) if (list[i].id === choice) pick = list[i]
  var problem = choice && !pick ? "has no accent \"" + choice + "\": " + list[0].id + " is used" : ""
  if (!pick) pick = list[0]
  var out = {}, c = {}
  for (var k in tokens) out[k] = tokens[k]
  for (var n in tokens.color) c[n] = tokens.color[n]
  if (c.selection === c.active) c.selection = pick.active
  c.active = pick.active
  c.activeText = pick.activeText || legible(pick.active, [c.bg, c.bgAlt, c.surface], 4.5)
  c.activeFg = pick.activeFg || ink(pick.active, [c.activeFg, c.bg, c.fg])
  out.color = c
  return { tokens: out, list: list, id: pick.id, problem: problem }
}

// the accent chosen for a theme: `appearance.accents` of settings.json, { "<theme>": "<accent>" }
function choiceOf(appearance, id) {
  var all = isObject(appearance) ? appearance.accents : null
  return isObject(all) && typeof all[id] === "string" ? all[id] : ""
}

// ── the pair ────────────────────────────────────────────────────────────
// `pair`: the id of the theme this one turns into at the other time of day (63a, js/themeauto.js),
// of the other scheme. It is the file's own: a theme of the user's never has its base's.

// why `pair` of theme `id` can't be used, or "" (also when there is none). `others`: the scheme of
// the theme it names, "" when there is no such theme
function pairProblem(id, scheme, pair, others) {
  if (pair === undefined || pair === "") return ""
  if (typeof pair !== "string") return "pair is not a theme's name"
  if (pair === id) return "pair is the theme itself"
  if (!others) return "pair \"" + pair + "\" is not installed"
  return others === scheme ? "pair \"" + pair + "\" is " + scheme + " too: one is light, the other dark" : ""
}

// ── what reads badly ────────────────────────────────────────────────────
// Text under 4.5:1, a colored word or mark under 3:1 (WCAG's two steps), and a scheme that is
// not what the background looks like: said by `nagi theme check`, never refused
var READS = [["fg", 4.5], ["fgMuted", 4.5], ["fgSubtle", 4.5], ["fgStrong", 4.5], ["item", 4.5], ["label", 4.5],
  ["activeText", 3], ["dangerText", 3], ["warning", 3]]

function warnings(tokens) {
  var c = tokens.color, out = []
  var on = ["bg", "bgAlt", "surface"]
  function low(text, back, ratio) {
    if (!HEX.test(c[text]) || !HEX.test(c[back])) return
    var is = contrast(c[text], c[back])
    if (is < ratio) out.push("color." + text + " on color." + back + " is hard to read (" + (Math.floor(is * 10) / 10).toFixed(1) + ":1, " + ratio + " is the least)")
  }
  for (var i = 0; i < READS.length; i++) for (var j = 0; j < on.length; j++) low(READS[i][0], on[j], READS[i][1])
  low("activeFg", "active", 3)
  low("dangerFg", "danger", 3)
  if (HEX.test(c.bg)) {
    var looks = light(c.bg) > MIDDLE ? "light" : "dark"
    if (looks !== tokens.scheme) out.push("color.bg looks " + looks + ", but scheme is \"" + tokens.scheme + "\"")
  }
  return out
}

// base: the parsed theme.json of Nagi's; user: the user's (or null: broken); dir: the user
// theme's folder → { tokens, image, lockImage, fonts, problems }. `name` is the user's (none: the id).
// `wallpaper`: a name of Nagi's, or a picture inside the folder (`image`: its full path, which
// the caller checks exists; missing: the base's); `lock.wallpaper` the same (`lockImage`).
// `fonts`: { role: { family } | { files } } as asked for (fontOf); `tokens.font` keeps the base's
// names, for the caller to replace once it sees that the font is there. `scheme` missing: the base's
function combine(base, user, id, dir) {
  var problems = []
  var over = {}
  for (var k in user || {}) if (["base", "name", "wallpaper", "scheme", "accents", "pair"].indexOf(k) < 0) over[k] = user[k]
  var fonts = {}, lockImage = ""
  if (isObject(over.font)) {
    var rest = {}
    for (var f in over.font) {
      if (ROLES.indexOf(f) < 0) rest[f] = over.font[f]
      else {
        var asked = fontOf(over.font[f], "font." + f, problems)
        if (asked) fonts[f] = asked
      }
    }
    over.font = rest
  }
  if (isObject(over.lock) && over.lock.wallpaper !== undefined) {
    var lock = {}
    for (var l in over.lock) if (l !== "wallpaper") lock[l] = over.lock[l]
    var pic = pictureOf(over.lock.wallpaper, dir)
    if (!pic) problems.push("lock.wallpaper is not a name of Nagi's or a picture inside the theme's folder")
    else if (pic.image) lockImage = pic.image
    else lock.wallpaper = pic.name
    over.lock = lock
  }
  var tokens = overlay(base, over, "", problems)
  // a group the user leaves out is the base's own object, and what follows writes in them
  for (var g in tokens) if (isObject(tokens[g]) && tokens[g] === base[g]) tokens[g] = overlay(base[g], {}, g, problems)
  tokens.scheme = base.scheme || "dark"
  if (user && user.scheme !== undefined) {
    if (SCHEMES.indexOf(user.scheme) >= 0) tokens.scheme = user.scheme
    else problems.push("scheme " + JSON.stringify(user.scheme) + " is not \"dark\" or \"light\"")
  }
  ranges(tokens, base, problems)
  if (user && isObject(tokens.color)) {
    var set = follow(tokens.color, isObject(user.color) ? user.color : {}, base.color)
    if (tokens.scheme !== (base.scheme || "dark")) turn(tokens, user, base)
    if (tokens.scheme !== "light") overScrim(tokens.color, set, base.color)
  }
  // the user's list; without one the base's, unless the file sets its own active color
  if (user && user.accents !== undefined) {
    var list = accentList(user, problems)
    if (list.length) tokens.accents = list
    else delete tokens.accents
  } else if (user && isObject(user.color) && user.color.active !== undefined) delete tokens.accents
  delete tokens.pair
  if (user && user.pair !== undefined) tokens.pair = user.pair
  tokens.name = user && typeof user.name === "string" && user.name ? user.name : id
  var image = ""
  var w = user ? user.wallpaper : undefined
  if (w !== undefined) {
    var found = pictureOf(w, dir)
    if (found && found.image) image = found.image
    else if (found) tokens.wallpaper = found.name
    else problems.push("wallpaper is not a name of Nagi's or a picture inside the theme's folder")
  }
  return { tokens: tokens, image: image, lockImage: lockImage, fonts: fonts, problems: problems }
}
