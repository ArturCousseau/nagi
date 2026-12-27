// `hyprctl binds -j` → the binds `nagi keys` lists: only the described ones, in the order
// they were bound. Plain JS, no Qt globals, no imports (tests/services/keys.test.mjs).
// The key caps are shell/js/combo.js's, loaded before this file (the same context).
// bin/nagi-keys.mjs reads Hyprland.

// Hyprland's modmask bits, in the order a combo is written
var BIND_MODS = [[64, "SUPER"], [1, "SHIFT"], [4, "CTRL"], [8, "ALT"]]

var KEY_NAMES = {
  "mouse:272": "left button", "mouse:273": "right button", "mouse:274": "middle button",
  mouse_down: "wheel down", mouse_up: "wheel up",
}

// a bind made with code:N: Hyprland 0.56.2 reports neither the key nor the code for a Lua
// bind, so the description has to say which key it is
var UNNAMED = "(by key code)"

function mods(mask) {
  return BIND_MODS.filter(m => (mask & m[0]) !== 0).map(m => m[1])
}

function bindKey(b) {
  if (typeof b.key === "string" && b.key !== "") return KEY_NAMES[b.key] || b.key
  if (b.keycode > 0) return "code:" + b.keycode
  return UNNAMED
}

function entry(b) {
  const m = mods(b.modmask || 0)
  const key = bindKey(b)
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

// the key caps of every bind with this description (outside a submap), as bound. hyper: combo.js
function capsOf(entries, description, hyper) {
  return entries.filter(e => e.description === description && e.submap === "")
    .map(e => caps(BIND_MODS.reduce((mask, m) => e.mods.indexOf(m[1]) >= 0 ? mask | m[0] : mask, 0), e.key, hyper))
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
