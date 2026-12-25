// Workspace labels and the overview's workspace strip, pure (no Qt globals, no imports;
// tests/windows/). The bar's workspaces applet and its panel take their kanji from here
// too (through services/WorkspaceLabels.qml).

var KANJI = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"]

// opts: settings.json workspaces: { style: "kanji" | "numbers" | "custom", labels:
// { "<id>": "<text>" } }. Kanji: ids outside 1–10 and named workspaces (id < 1) show their
// name. Custom: the id's own text; without one, its number.
function label(id, name, opts) {
  const style = opts && opts.style
  if (style === "numbers" || style === "custom") {
    if (id < 1) return String(name || "")
    const own = style === "custom" && opts.labels ? opts.labels[String(id)] : ""
    return typeof own === "string" && own.trim() !== "" ? own.trim() : String(id)
  }
  return id >= 1 && id <= KANJI.length ? KANJI[id - 1] : String(name || (id >= 1 ? id : ""))
}

// the id of the strip's empty "new" workspace: one past the highest, so it reads in order
// at the end; past 10 (no kanji) the lowest free id of 1–10, when there is one
function newId(ids) {
  const used = {}
  let max = 0
  for (const i of ids || []) {
    if (i < 1) continue
    used[i] = true
    max = Math.max(max, i)
  }
  if (max < KANJI.length) return max + 1
  for (let i = 1; i <= KANJI.length; i++) if (!used[i]) return i
  return max + 1
}

// The strip: the existing workspaces (numbered by id, then named ones by name; special
// ones never), then the "new" one.
// workspaces: [{ id, name, monitor }]; windows: Windows' list (minimized ones don't count);
// (given most recently focused first, the lists keep that order); current: the focused id
// → [{ id, target, name, label, monitor, windows: [addresses], current, isNew }]
// opts: see label()
function strip(workspaces, windows, current, opts) {
  const real = (workspaces || []).filter(w => w && String(w.name).indexOf("special:") !== 0 && w.id !== 0)
  const numbered = real.filter(w => w.id > 0).sort((a, b) => a.id - b.id)
  const named = real.filter(w => w.id < 0).sort((a, b) => String(a.name) < String(b.name) ? -1 : 1)
  const out = numbered.concat(named).map(w => ({
    id: w.id,
    target: w.id > 0 ? String(w.id) : "name:" + w.name,
    name: String(w.name),
    label: label(w.id, w.name, opts),
    monitor: w.monitor || "",
    windows: (windows || []).filter(x => !x.minimized && x.workspaceId === w.id).map(x => x.address),
    current: w.id === current,
    isNew: false
  }))
  const id = newId(numbered.map(w => w.id))
  out.push({ id: id, target: String(id), name: String(id), label: label(id, String(id), opts), monitor: "", windows: [], current: false, isNew: true })
  return out
}

// The `list` layout's workspaces: 1…shown, then every one above with a window or on a
// screen, then the named ones in the same case (special ones never). `ids` (settings.json
// workspaces.ids, or null): one of 1…shown that isn't in it only shows as the ones above do.
// workspaces: [{ id, name, windows: count, active: on a monitor }] → [{ id, name }]
function listed(workspaces, shown, ids) {
  const real = (workspaces || []).filter(w => w && w.id !== 0 && String(w.name).indexOf("special:") !== 0)
  const byId = {}
  for (const w of real) byId[w.id] = w
  const out = []
  const always = i => i <= shown && (!ids || ids.indexOf(i) >= 0)
  for (let i = 1; i <= shown; i++) if (always(i) || (byId[i] && (byId[i].windows > 0 || byId[i].active))) out.push({ id: i, name: byId[i] ? String(byId[i].name) : String(i) })
  const live = real.filter(w => w.windows > 0 || w.active)
  const above = live.filter(w => w.id > shown).sort((a, b) => a.id - b.id)
  const named = live.filter(w => w.id < 0).sort((a, b) => String(a.name) < String(b.name) ? -1 : 1)
  return out.concat(above.concat(named).map(w => ({ id: w.id, name: String(w.name) })))
}

// A workspace as typed (`nagi window move`, `list --workspace`) → { target, error }.
// "2" | "name:web" | "special:x" | "current" | "new". special:minimized is refused
// (minimizing is `nagi window minimize`).
function parseTarget(arg, current, fresh) {
  const s = String(arg === null || arg === undefined ? "" : arg).trim()
  const fail = e => ({ target: "", error: e })
  if (s === "current") return current ? { target: current, error: "" } : fail("no current workspace")
  if (s === "new") return fresh ? { target: String(fresh), error: "" } : fail("no new workspace")
  if (s === "special:minimized") return fail("special:minimized is where minimized windows go: nagi window minimize")
  if (/^[1-9][0-9]*$/.test(s) || /^(name|special):[A-Za-z0-9_. -]+$/.test(s)) return { target: s, error: "" }
  return fail("bad workspace '" + s + "' (an id, name:<name>, special:<name>, current or new)")
}
