// A command's Configure page (45b): the rows made from the extension's manifest
// preferences plus the two every command has, Hotkey and Alias; the key recorder is shell/js/combo.js's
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
