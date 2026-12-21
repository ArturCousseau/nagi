// `hyprctl binds -j` → the binds `nagi keys` lists: only the described ones, in the order
// they were bound. Plain JS, no Qt globals, no imports (tests/services/keys.test.mjs).
// bin/nagi-keys.mjs reads Hyprland.

// Hyprland's modmask bits, in the order a combo is written
var MODS = [[64, "SUPER"], [1, "SHIFT"], [4, "CTRL"], [8, "ALT"]]

var KEY_NAMES = {
  "mouse:272": "left button", "mouse:273": "right button", "mouse:274": "middle button",
  mouse_down: "wheel down", mouse_up: "wheel up",
}

// a bind made with code:N: Hyprland 0.56.2 reports neither the key nor the code for a Lua
// bind, so the description has to say which key it is
var UNNAMED = "(by key code)"

function mods(mask) {
  return MODS.filter(m => (mask & m[0]) !== 0).map(m => m[1])
}

function keyName(b) {
  if (typeof b.key === "string" && b.key !== "") return KEY_NAMES[b.key] || b.key
  if (b.keycode > 0) return "code:" + b.keycode
  return UNNAMED
}

function entry(b) {
  const m = mods(b.modmask || 0)
  const key = keyName(b)
  return {
    keys: m.concat([key]).join(" + "), mods: m, key: key, description: b.description,
    submap: b.submap || "", locked: !!b.locked, repeat: !!b.repeat, release: !!b.release,
    mouse: !!b.mouse,
  }
}

function list(binds) {
  return (Array.isArray(binds) ? binds : [])
    .filter(b => b && typeof b.description === "string" && b.description !== "")
    .map(entry)
}

var CAP_NAMES = { SUPER: "Super", SHIFT: "Shift", CTRL: "Ctrl", ALT: "Alt", ESCAPE: "Esc", RETURN: "↵", SPACE: "Space",
  TAB: "Tab", comma: ",", period: ".", slash: "/", semicolon: ";", minus: "-", equal: "=" }

// one bind as key caps: ["HYPR", "Space"]. CTRL + ALT + SUPER together are one key, HYPR
function caps(e) {
  const hypr = ["CTRL", "ALT", "SUPER"].every(m => e.mods.indexOf(m) >= 0)
  const held = hypr ? ["HYPR"].concat(e.mods.filter(m => m === "SHIFT")) : e.mods
  const key = CAP_NAMES[e.key] || CAP_NAMES[e.key.toUpperCase()] || (e.key.length === 1 ? e.key.toUpperCase() : e.key)
  return held.map(m => CAP_NAMES[m] || m).concat([key])
}

// the key caps of every bind with this description (outside a submap), as bound
function capsOf(entries, description) {
  return entries.filter(e => e.description === description && e.submap === "").map(caps)
}

// combos bound more than once (same keys, submap and press / release) with different
// descriptions. Binds by key code that Hyprland doesn't name can't be told apart: left out
function conflicts(entries) {
  const seen = {}
  for (const e of entries) {
    if (e.key === UNNAMED) continue
    const id = [e.submap, e.release ? "release" : "press", e.keys.toUpperCase()].join("|")
    if (!seen[id]) seen[id] = { keys: e.keys, descriptions: [] }
    seen[id].descriptions.push(e.description)
  }
  return Object.keys(seen).map(k => seen[k]).filter(c => c.descriptions.length > 1)
}

function notes(e) {
  const n = []
  if (e.submap) n.push("submap " + e.submap)
  if (e.release) n.push("on release")
  if (e.locked) n.push("also locked")
  return n.join(", ")
}

function table(entries) {
  const width = entries.reduce((w, e) => Math.max(w, e.keys.length), 0)
  return entries.map(e => e.keys.padEnd(width + 2) + e.description + (e.submap ? "  [" + e.submap + "]" : "")).join("\n")
}

function markdown(entries) {
  const cell = s => String(s).replace(/\|/g, "\\|")
  return ["| Keys | Does | Notes |", "|---|---|---|"]
    .concat(entries.map(e => "| `" + cell(e.keys) + "` | " + cell(e.description) + " | " + cell(notes(e)) + " |"))
    .join("\n")
}
