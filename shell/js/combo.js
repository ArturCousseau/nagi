// Key combinations, one rule for the whole of Nagi: `nagi keys` and the key recorder. Read
// "HYPR + A", show it as key caps, find who holds it, and turn a Qt key event into a
// combination. Plain JS, no Qt globals, no imports (tests/shell/combo.test.mjs). Node loads
// it with vm (bin/nagi-keys.mjs).

// Hyprland's modifier bits (hyprctl binds' modmask)
var MODS = { SHIFT: 1, CAPS: 2, CTRL: 4, CONTROL: 4, ALT: 8, MOD2: 16, MOD3: 32, SUPER: 64, WIN: 64, LOGO: 64, MOD4: 64, MOD5: 128 }
var HYPR = 4 | 8 | 64   // CTRL + ALT + SUPER (a remapped Caps Lock): always read, drawn only when told to

// the order a combination is written in
var WRITTEN = [["CTRL", 4], ["ALT", 8], ["SUPER", 64], ["SHIFT", 1], ["CAPS", 2], ["MOD2", 16], ["MOD3", 32], ["MOD5", 128]]

// the key names a shortcut may use: a letter or digit, F1–F24, XF86…, or one of these
var KEY = /^([A-Za-z0-9]|F([1-9]|1[0-9]|2[0-4])|XF86[A-Za-z0-9]+|SPACE|RETURN|ESCAPE|TAB|BACKSPACE|DELETE|INSERT|HOME|END|PRIOR|NEXT|UP|DOWN|LEFT|RIGHT|PRINT|comma|period|slash|semicolon|apostrophe|bracketleft|bracketright|minus|equal|grave|backslash)$/i

function _split(spec) {
  if (typeof spec !== "string") return null
  const parts = spec.split("+").map(s => s.trim()).filter(s => s !== "")
  const key = parts.pop()
  if (!key) return null
  let mods = 0
  for (const p of parts) {
    const u = p.toUpperCase()
    if (u === "HYPR") mods |= HYPR
    else if (MODS[u] !== undefined) mods |= MODS[u]
    else return null
  }
  return { mods: mods, key: key }
}

function written(mods, key) {
  return WRITTEN.filter(m => (mods & m[1]) !== 0).map(m => m[0])
    .concat([key.length === 1 ? key.toUpperCase() : key]).join(" + ")
}

// "HYPR + A" → { mods, key: "A", combo: "CTRL + ALT + SUPER + A" } or null
function parse(spec) {
  const c = _split(spec)
  if (!c || !KEY.test(c.key)) return null
  return { mods: c.mods, key: c.key.toUpperCase(), combo: written(c.mods, c.key) }
}

// the same for a bind that exists, whatever its key ("mouse:272", "code:49")
function read(spec) {
  const c = _split(spec)
  return c ? { mods: c.mods, key: c.key.toUpperCase(), combo: written(c.mods, c.key) } : null
}

// "" when the combination may be a shortcut: a letter, digit or common key needs
// Ctrl, Alt or Super (Shift alone is typing); F1–F24, Print and XF86 keys may stand alone
function problem(c) {
  if (!c) return "not a key combination"
  if ((c.mods & (4 | 8 | 64 | 128)) !== 0) return ""
  if (/^(F([1-9]|1[0-9]|2[0-4])|PRINT|XF86.+)$/.test(c.key)) return ""
  return "needs Ctrl, Alt or Super"
}

// the key left of 1: alt-tab binds it by code, a US layout calls it grave
function _canon(key) {
  const k = String(key).toUpperCase()
  return k === "CODE:49" ? "GRAVE" : k
}

function same(a, b) {
  return !!a && !!b && a.mods === b.mods && _canon(a.key) === _canon(b.key)
}

// the first of `taken` ([{ mods, key, … }]) that holds the combination, or null
function holder(c, taken) {
  for (const t of taken) if (same(c, t)) return t
  return null
}

var CAP_MODS = [[64, "Super"], [1, "Shift"], [4, "Ctrl"], [8, "Alt"]]
var CAP_NAMES = { ESCAPE: "Esc", RETURN: "↵", SPACE: "Space", TAB: "Tab", COMMA: ",", PERIOD: ".", SLASH: "/",
  SEMICOLON: ";", MINUS: "-", EQUAL: "=" }

// one combination as key caps: ["Super", "Space"]. hyper (who uses the HYPR scheme): CTRL + ALT
// + SUPER together are one key, "HYPR"
function caps(mods, key, hyper) {
  const hypr = hyper === true && (mods & HYPR) === HYPR
  const held = (hypr ? ["HYPR"] : []).concat(CAP_MODS.filter(m => (mods & m[0]) !== 0 && !(hypr && (m[0] & HYPR))).map(m => m[1]))
  const k = String(key)
  return held.concat([CAP_NAMES[k.toUpperCase()] || (k.length === 1 ? k.toUpperCase() : k)])
}

function capsFor(spec, hyper) {
  const c = _split(spec)
  return c ? caps(c.mods, c.key, hyper) : []
}

// ------------------------------------------------------------------ the recorder (Qt keys)

var QT_NAMES = {
  0x20: "SPACE", 0x01000004: "RETURN", 0x01000005: "RETURN", 0x01000001: "TAB", 0x01000002: "TAB",
  0x01000000: "ESCAPE", 0x01000003: "BACKSPACE", 0x01000007: "DELETE", 0x01000006: "INSERT",
  0x01000009: "PRINT", 0x0100000a: "PRINT",   // Alt + Print comes as SysReq
  0x01000012: "LEFT", 0x01000013: "UP", 0x01000014: "RIGHT", 0x01000015: "DOWN",
  0x01000010: "HOME", 0x01000011: "END", 0x01000016: "PRIOR", 0x01000017: "NEXT",
  0x2d: "minus", 0x5f: "minus", 0x3d: "equal", 0x2b: "equal", 0x2c: "comma", 0x3c: "comma",
  0x2e: "period", 0x3e: "period", 0x2f: "slash", 0x3f: "slash", 0x3b: "semicolon", 0x3a: "semicolon",
  0x27: "apostrophe", 0x22: "apostrophe", 0x5b: "bracketleft", 0x7b: "bracketleft",
  0x5d: "bracketright", 0x7d: "bracketright", 0x60: "grave", 0x7e: "grave", 0x5c: "backslash", 0x7c: "backslash",
  // the digit row with Shift
  0x21: "1", 0x40: "2", 0x23: "3", 0x24: "4", 0x25: "5", 0x5e: "6", 0x26: "7", 0x2a: "8", 0x28: "9", 0x29: "0",
  0x01000070: "XF86AudioLowerVolume", 0x01000071: "XF86AudioMute", 0x01000072: "XF86AudioRaiseVolume",
  0x01000113: "XF86AudioMicMute", 0x01000080: "XF86AudioPlay", 0x01000086: "XF86AudioPlay",
  0x01000081: "XF86AudioStop", 0x01000082: "XF86AudioPrev", 0x01000083: "XF86AudioNext",
  0x01000085: "XF86AudioPause", 0x010000b2: "XF86MonBrightnessUp", 0x010000b3: "XF86MonBrightnessDown",
  0x010000b7: "XF86PowerOff", 0x01000090: "XF86HomePage", 0x01000092: "XF86Search",
  0x010000a0: "XF86Mail", 0x010000cb: "XF86Calculator"
}

// Qt key code → the name Hyprland knows ("" none)
function keyName(code) {
  if (code >= 0x41 && code <= 0x5a) return String.fromCharCode(code)
  if (code >= 0x30 && code <= 0x39) return String.fromCharCode(code)
  if (code >= 0x01000030 && code <= 0x01000047) return "F" + (code - 0x01000030 + 1)
  return QT_NAMES[code] || ""
}

// a modifier key alone (the recorder waits for the real key)
function isModifier(code) {
  return [0x01000020, 0x01000021, 0x01000022, 0x01000023, 0x01000024, 0x01000025, 0x01000026, 0x01000027,
          0x01000028, 0x01000029, 0x0100002a, 0x0100003a, 0x01001103].indexOf(code) >= 0
}

// the keys held + the key → { combo: "CTRL + ALT + SUPER + SHIFT + D" } or { error }
function recorded(ctrl, alt, meta, shift, code) {
  const name = keyName(code)
  if (name === "") return { error: "That key can't be a hotkey" }
  const parts = []
  if (ctrl) parts.push("CTRL")
  if (alt) parts.push("ALT")
  if (meta) parts.push("SUPER")
  if (shift) parts.push("SHIFT")
  parts.push(name)
  const combo = parts.join(" + ")
  if (problem(parse(combo)) !== "") return { error: "Hold Ctrl, Alt or Super too" }
  return { combo: combo }
}

// a key while recording → { wait } | { cancel } | { remove } | { combo } | { error }
function record(ctrl, alt, meta, shift, code) {
  if (isModifier(code)) return { wait: true }
  const bare = !ctrl && !alt && !meta && !shift
  if (bare && code === 0x01000000) return { cancel: true }
  if (bare && (code === 0x01000003 || code === 0x01000007)) return { remove: true }
  return recorded(ctrl, alt, meta, shift, code)
}
