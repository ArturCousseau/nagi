// A command's Configure page (45b): the rows made from the extension's manifest
// preferences plus the two every command has, Hotkey and Alias; and the key recorder's
// rules. Plain JS, no Qt globals, no imports.

// the rows: [{ type: "section", label } | { type: "row", id, kind, title, description, value,
// keys, options, at }]. kinds: hotkey | alias | text | number | toggle | select.
//   ext, cmd: parsed manifest (manifest.js); prefs: the values in force; alias: "" none;
//   caps: the hotkey's key caps ([] none); state: { recording, editing, message, warn }
function rows(ext, cmd, prefs, alias, caps, state, query) {
  const q = String(query || "").trim().toLowerCase()
  const st = state || {}
  const list = []
  list.push({ id: "hotkey", kind: "hotkey", group: "Command", title: "Hotkey",
    description: st.recording ? "Press the new keys · Esc cancels"
      : st.message ? st.message : "Press Enter to record a new one",
    warn: !st.recording && !!st.message && st.warn === true,
    value: "", keys: st.recording ? [] : caps || [], hint: st.recording ? "Recording…" : (caps || []).length ? "" : "None" })
  list.push({ id: "alias", kind: "alias", group: "Command", title: "Alias", description: "",
    value: alias || "", keys: [], hint: alias ? "" : "None" })
  for (const p of ext.preferences) {
    list.push({ id: "pref:" + p.id, kind: p.type, group: ext.name, title: p.title, description: p.description,
      value: prefs && prefs[p.id] !== undefined ? prefs[p.id] : p.default, keys: [], options: p.options || [], pref: p.id,
      hint: p.type === "text" ? "Default" : p.type === "button" ? p.label : "",
      action: p.action || "", confirm: p.confirm || null })
  }
  const out = []
  let group = ""
  let at = 0
  for (const r of list) {
    if (q !== "" && r.title.toLowerCase().indexOf(q) < 0) continue
    if (r.group !== group) {
      group = r.group
      out.push({ type: "section", label: group })
    }
    out.push(Object.assign({ type: "row", at: at++ }, r))
  }
  return out
}

function items(rs) {
  return rs.filter(r => r.type === "row")
}

// what a row shows as its value: a select's option title, a toggle's state is drawn
function valueText(row) {
  if (row.kind === "select") {
    const o = (row.options || []).find(x => x.value === row.value)
    return o ? o.title : String(row.value)
  }
  if (row.kind === "toggle") return row.value ? "On" : "Off"
  if (row.kind === "number") return String(row.value)
  return row.value === "" || row.value === undefined ? row.hint || "" : String(row.value)
}

// the footer's main label for the selected row
function primary(row) {
  if (!row) return ""
  return { hotkey: "Record", alias: "Edit", text: "Edit", number: "Edit", toggle: "Toggle", select: "Next", button: "Run" }[row.kind] || ""
}

// the next option of a select (round the end)
function nextOption(options, value, delta) {
  if (!options || options.length === 0) return value
  const i = options.findIndex(o => o.value === value)
  return options[(((i < 0 ? 0 : i) + delta) % options.length + options.length) % options.length].value
}

// Qt key codes → the name Hyprland knows ("" none)
function keyName(code) {
  if (code >= 0x41 && code <= 0x5a) return String.fromCharCode(code)
  if (code >= 0x30 && code <= 0x39) return String.fromCharCode(code)
  if (code >= 0x01000030 && code <= 0x01000047) return "F" + (code - 0x01000030 + 1)
  const shifted = { 0x21: "1", 0x40: "2", 0x23: "3", 0x24: "4", 0x25: "5", 0x5e: "6", 0x26: "7", 0x2a: "8", 0x28: "9", 0x29: "0" }
  if (shifted[code]) return shifted[code]
  const named = { 0x20: "SPACE", 0x01000004: "RETURN", 0x01000005: "RETURN", 0x01000001: "TAB", 0x2d: "minus", 0x3d: "equal",
    0x2c: "comma", 0x2e: "period", 0x2f: "slash", 0x3b: "semicolon", 0x27: "apostrophe", 0x5b: "bracketleft",
    0x5d: "bracketright", 0x60: "grave", 0x5c: "backslash", 0x01000012: "LEFT", 0x01000013: "UP",
    0x01000014: "RIGHT", 0x01000015: "DOWN", 0x01000010: "HOME", 0x01000011: "END", 0x01000016: "PRIOR",
    0x01000017: "NEXT", 0x01000007: "DELETE" }
  return named[code] || ""
}

// a modifier key alone (waiting for the real key)
function isModifier(code) {
  return [0x01000020, 0x01000021, 0x01000022, 0x01000023, 0x01000024, 0x01000025, 0x01000026, 0x01000027,
          0x01000028, 0x01000029, 0x0100002a, 0x0100003a, 0x01001103].indexOf(code) >= 0
}

// the keys held + the key → { combo } ("HYPR + SHIFT + D") or { error }
function recorded(ctrl, alt, meta, shift, code) {
  const name = keyName(code)
  if (name === "") return { error: "That key can't be a hotkey" }
  if (!ctrl && !alt && !meta) return { error: "Hold HYPR, Ctrl, Alt or Super too" }
  const parts = []
  if (ctrl && alt && meta) parts.push("HYPR")
  else {
    if (ctrl) parts.push("CTRL")
    if (alt) parts.push("ALT")
    if (meta) parts.push("SUPER")
  }
  if (shift) parts.push("SHIFT")
  parts.push(name)
  return { combo: parts.join(" + ") }
}
