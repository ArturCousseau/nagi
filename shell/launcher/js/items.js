// Everything the launcher lists is an item with actions:
//   { key, id, kind: command | app | item, title, subtitle, icon: { kind: glyph | mark |
//     theme | path, name, tint }, section, keywords, accessories: [{ text, mono, keys }], actions,
//     enter ("" or the place Tab goes into: the same command run with it),
//     drag: null | { kind: file | text | image, path, text }, detail: null | {...},
//     image (a grid tile's picture, a path), thumb (its small one, when it is known), glyph (a grid tile's text, drawn big: an emoji) }
// From a backend's JSON (fromRaw), from the extensions' commands (fromCommand) and from the
// desktop entries (fromApp). Plain JS, no Qt globals, no imports.

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

function str(v) {
  return typeof v === "string" ? v : ""
}

function strings(v) {
  return Array.isArray(v) ? v.filter(s => typeof s === "string" && s !== "") : []
}

// "name" (shell/icons/icons.json), "theme:firefox" (the icon theme, the dock's resolver),
// "mark:凪" (45d2: the kanji itself, in the theme's display font: the Nagi menu's), "/abs/file.png" → { kind, name, tint }.
// tint (47b): the color of a glyph's or a mark's square (akane), one of manifest.js TINTS
function icon(spec, tint) {
  const s = str(spec)
  const t = str(tint) || "neutral"
  if (s.charAt(0) === "/") return { kind: "path", name: s, tint: t }
  if (s.indexOf("mark:") === 0 && s.length === 6) return { kind: "mark", name: s.slice(5), tint: t }
  if (s.indexOf("theme:") === 0 && s.length > 6) return { kind: "theme", name: s.slice(6), tint: t }
  return { kind: "glyph", name: s !== "" && /^[a-z0-9-]+$/.test(s) ? s : "apps", tint: t }
}

var TINTS = ["neutral", "blue", "cyan", "purple", "green", "orange", "yellow"]

function accessories(raw) {
  const out = []
  for (const a of Array.isArray(raw) ? raw : []) {
    if (typeof a === "string" && a !== "") out.push({ text: a, mono: false, keys: [], icon: "" })
    else if (isObject(a) && (str(a.text) !== "" || Array.isArray(a.keys) || /^[a-z0-9-]+$/.test(str(a.icon))))
      out.push({ text: str(a.text), mono: a.mono === true, keys: strings(a.keys), icon: /^[a-z0-9-]+$/.test(str(a.icon)) ? a.icon : "" })
  }
  return out.slice(0, 3)
}

// what an item can be dragged out as: { file: "/abs" } | { text: "…" } | { image: "/abs.png" }
function drag(raw) {
  if (!isObject(raw)) return null
  if (str(raw.file).charAt(0) === "/") return { kind: "file", path: raw.file, text: "" }
  if (str(raw.image).charAt(0) === "/") return { kind: "image", path: raw.image, text: "" }
  if (typeof raw.text === "string" && raw.text !== "") return { kind: "text", path: "", text: raw.text }
  return null
}

// the side panel / a detail view: { text, mono, image, metadata: [{ label, value }] }
function detail(raw) {
  if (!isObject(raw)) return null
  const metadata = []
  for (const m of Array.isArray(raw.metadata) ? raw.metadata : [])
    if (isObject(m) && str(m.label) !== "") metadata.push({ label: m.label, value: str(m.value) })
  const d = { text: str(raw.text), mono: raw.mono === true, image: str(raw.image).charAt(0) === "/" ? raw.image : "",
              metadata: metadata }
  return d.text === "" && d.image === "" && metadata.length === 0 ? null : d
}

// a hero row (Math's answer): two big values with a small label under each, an arrow
// between, a note under them. { from: side, to: side, note } with side = { value, unit,
// label }. A bad one is null (the item is a plain row).
function heroSide(raw) {
  if (!isObject(raw) || str(raw.value) === "") return null
  return { value: raw.value, unit: str(raw.unit), unitFirst: raw.unitFirst === true, label: str(raw.label) }
}

function hero(raw) {
  if (!isObject(raw)) return null
  const from = heroSide(raw.from)
  const to = heroSide(raw.to)
  if (!to) return null
  return { from: from, to: to, note: str(raw.note) }
}

// a file path as an URI (text/uri-list), each byte outside the safe set escaped
function fileUri(path) {
  return "file://" + String(path).split("/").map(encodeURIComponent).join("/")
}

// one item of a backend's answer → an item, or null. normalizeList: actions.js list();
// tint: its command's, for an item that says none
function fromRaw(cmdKey, raw, normalizeList, warn, tint) {
  const say = warn || (() => {})
  if (!isObject(raw) || str(raw.id) === "" || str(raw.title) === "") {
    say("an item without id and title (left out)")
    return null
  }
  const actions = normalizeList(raw.actions, m => say("'" + raw.id + "': " + m))
  if (actions.length === 0) {
    say("'" + raw.id + "' has no usable action (left out)")
    return null
  }
  const own = TINTS.indexOf(raw.tint) >= 0
  if (raw.tint !== undefined && !own) say("'" + raw.id + "': tint is one of " + TINTS.join(", ") + " (ignored)")
  return {
    key: cmdKey + "/" + raw.id, id: raw.id, kind: "item", title: raw.title,
    subtitle: str(raw.subtitle), icon: icon(raw.icon, own ? raw.tint : tint), section: str(raw.section),
    keywords: strings(raw.keywords), accessories: accessories(raw.accessories),
    actions: actions, enter: str(raw.enter), drag: drag(raw.drag), detail: detail(raw.detail), hero: hero(raw.hero),
    image: str(raw.image).charAt(0) === "/" ? raw.image : "", thumb: str(raw.thumb).charAt(0) === "/" ? raw.thumb : "", glyph: str(raw.glyph),
    raw: raw
  }
}

// a backend's list, ids unique
function fromRaws(cmdKey, raws, normalizeList, warn, tint) {
  const out = []
  const seen = {}
  for (const r of Array.isArray(raws) ? raws : []) {
    const it = fromRaw(cmdKey, r, normalizeList, warn, tint)
    if (!it || Object.prototype.hasOwnProperty.call(seen, it.key)) continue
    seen[it.key] = true
    out.push(it)
  }
  return out
}

function action(id, title, type, extra) {
  return Object.assign({ id: id, title: title, type: type, key: "", icon: "external", confirm: null }, extra)
}

// an extension's command, as the root lists it. keys: its shortcut's caps ([] none)
function fromCommand(ext, cmd, keys) {
  const open = cmd.mode === "action"
    ? action("run", "Run Command", "backend", { id: "run", icon: "arrow-right", confirm: cmd.confirm || null })
    : action("open", "Open Command", "command", { command: cmd.key })
  return {
    key: "command:" + cmd.key, id: cmd.key, kind: "command", title: cmd.name,
    subtitle: cmd.subtitle !== cmd.name ? cmd.subtitle : "",
    icon: icon(cmd.icon, cmd.tint), section: "", keywords: cmd.keywords.concat([ext.name]),
    accessories: [{ text: "Command", mono: false, keys: keys || [], icon: "" }],
    actions: [open, action("copy", "Copy Command", "copy", { text: "nagi launcher open " + cmd.key, key: "ctrl shift c", icon: "copy" })],
    drag: null, detail: null, hero: null, image: "", ext: ext.id, cmd: cmd.id
  }
}

// a desktop entry { id, name, genericName, keywords, icon } → the Apps item; path: its
// .desktop file ("" unknown)
// mode: floating or tiling (services/AppModes actionFor; null for an app it isn't offered for);
// keys: its hotkey's caps ([] none)
function fromApp(app, path, mode, keys) {
  const actions = [
    action("open", "Open Application", "run", { argv: ["nagi", "app", "launch", app.id] })
  ]
  if (path !== "") actions.push(action("folder", "Show in Folder", "run", { argv: ["nagi", "open", "--folder", path], key: "ctrl return", icon: "folder" }))
  actions.push(action("pin", "Pin to Dock", "run", { argv: ["nagi", "dock", "pin", app.id], key: "ctrl p", icon: "pin" }))
  if (mode) actions.push(action("window-mode", mode.title, "mode", { target: mode.target, notice: mode.notice, key: "ctrl t", icon: mode.icon }))
  if (path !== "") actions.push(action("copy-path", "Copy Desktop File Path", "copy", { text: path, key: "ctrl shift c", icon: "copy" }))
  // it asks in its own window (nagi remove app), not here too. last: under the launcher's own
  actions.push(action("uninstall", "Uninstall…", "run", { argv: ["nagi", "remove", "app", app.id, "--terminal"], key: "ctrl shift u", icon: "trash", last: true }))
  return {
    key: "apps/apps/" + app.id, id: app.id, kind: "app", title: str(app.name) || app.id,
    subtitle: "", icon: { kind: "theme", name: str(app.icon) || app.id, tint: "neutral" }, section: "",
    keywords: [str(app.genericName)].concat(strings(app.keywords)).filter(k => k !== ""),
    accessories: [{ text: "Application", mono: false, keys: keys || [], icon: "" }],
    actions: actions, drag: path !== "" ? { kind: "file", path: path, text: "" } : null,
    detail: null, hero: null, image: ""
  }
}

// which desktop entries the Apps extension lists: not NoDisplay, not Hidden, one per id
// (the first: the user's folder comes before the system's)
function visibleApps(entries) {
  const out = []
  const seen = {}
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!isObject(e) || str(e.id) === "" || seen[e.id]) continue
    seen[e.id] = true
    if (e.noDisplay === true || e.hidden === true) continue
    out.push(e)
  }
  return out
}

// the mime data of a drag (QML Drag.mimeData). image: the picture's bytes (an ArrayBuffer),
// null while they aren't read: the file's URI alone then
function mime(d, image) {
  if (!d) return {}
  if (d.kind === "text") return { "text/plain": d.text }
  const uri = fileUri(d.path)
  if (d.kind === "image" && image) return { "image/png": image, "text/uri-list": uri + "\r\n",
                                            "x-special/gnome-copied-files": "copy\n" + uri }
  // a file: text/uri-list for Dolphin and Thunar; Nautilus, Thunar and Strata (a Rust + GTK 4
  // file manager) also read GNOME's list, whose first line says copy; KDE's "not a cut"
  return { "text/uri-list": uri + "\r\n", "x-special/gnome-copied-files": "copy\n" + uri,
           "application/x-kde-cutselection": "0", "text/plain": d.path }
}
