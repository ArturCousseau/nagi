// The launcher's extension format (docs/agents/launcher-extensions.md): a manifest, how a
// backend is run and what its answer means. Used by the shell (LauncherExtensions) and by
// `nagi launcher ext list` (bin/nagi-launcher.mjs loads this file too). Plain JS, no Qt
// globals, no imports.

var ID = /^[a-z0-9][a-z0-9-]*$/
var MODES = ["list", "grid", "detail", "action"]
var SEARCH = ["local", "backend"]
var PREF_TYPES = ["text", "number", "toggle", "select", "button"]
var BUILTINS = ["apps"]
// "app/<desktop id>" is an app's key in keys.json (nagi keys)
var RESERVED_IDS = ["app"]
// the color of an icon's square (47b): the settings pages' names (theme.json color.tint*), never red
var TINTS = ["neutral", "blue", "cyan", "purple", "green", "orange", "yellow"]
var FITS = ["cover", "contain"]
var LIMIT = 200
// the most items one run may be asked for (more come as the list is scrolled)
var MAX_LIMIT = 2000
// the runner's own exit codes (bin/nagi-launcher-run)
var EXIT_SECRET_MISSING = 3
var EXIT_NO_SECRET_SERVICE = 4
var RUNNER = "nagi-launcher-run:"

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

function str(v) {
  return typeof v === "string" ? v : ""
}

function int(v, fallback, min, max) {
  return typeof v === "number" && isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback
}

function strings(v) {
  return Array.isArray(v) ? v.filter(s => typeof s === "string" && s !== "") : []
}

// "token" → "NAGI_SECRET_TOKEN" (the variable the backend reads)
function secretVar(id) {
  return "NAGI_SECRET_" + String(id).toUpperCase().replace(/-/g, "_")
}

// a known tint, else the one it inherits (and a warning)
function tint(v, inherited, say) {
  if (v === undefined) return inherited
  if (TINTS.indexOf(v) >= 0) return v
  say("tint is one of " + TINTS.join(", ") + " (ignored)")
  return inherited
}

// "16:10" → 1.6, 0: the theme's tile height
function ratio(v, say) {
  if (v === undefined) return 0
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(str(v))
  if (m && Number(m[1]) > 0 && Number(m[2]) > 0) return Number(m[1]) / Number(m[2])
  say("tileRatio is \"width:height\" (ignored)")
  return 0
}

function command(raw, ext, warn) {
  const say = m => warn("command " + (str(raw && raw.id) || "?") + ": " + m)
  if (!isObject(raw) || !ID.test(str(raw.id))) {
    say("needs an id (lowercase letters, digits, -)")
    return null
  }
  if (str(raw.name) === "") {
    say("needs a name")
    return null
  }
  const mode = raw.mode === undefined ? "list" : raw.mode
  if (MODES.indexOf(mode) < 0) {
    say("mode is one of " + MODES.join(", "))
    return null
  }
  const search = raw.search === undefined ? "local" : raw.search
  if (SEARCH.indexOf(search) < 0) {
    say("search is local or backend")
    return null
  }
  if (raw.fit !== undefined && FITS.indexOf(raw.fit) < 0) say("fit is one of " + FITS.join(", ") + " (ignored)")
  const filters = []
  for (const f of Array.isArray(raw.filters) ? raw.filters : []) {
    if (isObject(f) && str(f.id) !== "" && str(f.title) !== "" && !filters.some(x => x.id === f.id))
      filters.push({ id: f.id, title: f.title })
    else say("a filter needs an id and a title (left out)")
  }
  return {
    id: raw.id, key: ext.id + "/" + raw.id, name: raw.name,
    icon: str(raw.icon) || ext.icon, tint: tint(raw.tint, ext.tint, say), subtitle: str(raw.subtitle) || ext.name,
    mode: mode, search: search, keywords: strings(raw.keywords),
    debounceMs: int(raw.debounceMs, 150, 0, 2000),
    timeoutMs: int(raw.timeoutMs, 3000, 100, 30000),
    minQuery: int(raw.minQuery, search === "backend" ? 1 : 0, 0, 100),
    detail: raw.detail === true && mode === "list",
    // 47b, a grid's tiles: how many in a row (0: launcher.gridColumns), the picture's frame as a
    // proportion (0: launcher.gridTileHeight), the picture whole in it or filling it
    columns: mode === "grid" ? int(raw.columns, 0, 0, 12) : 0,
    tileRatio: mode === "grid" ? ratio(raw.tileRatio, say) : 0,
    fit: raw.fit === "contain" ? "contain" : "cover",
    // 47b2: `image` is the picture itself, however big: the launcher makes the small one, apart
    thumbnails: mode === "grid" && raw.thumbnails === true,
    placeholder: str(raw.placeholder) || "Search " + raw.name + "…",
    filters: filters,
    root: raw.root === true && mode !== "action" && mode !== "detail",
    // 45f: characters before the root searches it, and how many of its items the root shows (0: all)
    rootMinQuery: int(raw.rootMinQuery, Math.max(1, int(raw.minQuery, 1, 0, 100)), 1, 100),
    rootLimit: int(raw.rootLimit, 0, 0, 50),
    // false: what is opened from it is never kept (frecency, Recent): secrets, private content
    recent: typeof raw.recent === "boolean" ? raw.recent : !ext.hasSecrets,
    actionKeys: isObject(raw.actionKeys) ? raw.actionKeys : {},
    confirm: raw.confirm === true || isObject(raw.confirm) ? { title: str(raw.confirm && raw.confirm.title),
      detail: str(raw.confirm && raw.confirm.detail), button: str(raw.confirm && raw.confirm.button), destructive: !raw.confirm || raw.confirm.destructive !== false } : null,
    // an action without a question: ↵ leaves the launcher open, on a clean root (Reset Position)
    keepOpen: raw.keepOpen === true && mode === "action" && !raw.confirm,
    rootTop: raw.rootTop === true,
    hidden: raw.hidden === true
  }
}

function preference(raw, warn) {
  if (!isObject(raw) || !ID.test(str(raw.id)) || str(raw.title) === "" || PREF_TYPES.indexOf(raw.type) < 0) {
    warn("a preference needs id, title and type (" + PREF_TYPES.join(", ") + ") (left out)")
    return null
  }
  const p = { id: raw.id, title: raw.title, description: str(raw.description), type: raw.type, options: [] }
  if (raw.type === "select") {
    for (const o of Array.isArray(raw.options) ? raw.options : [])
      if (isObject(o) && str(o.value) !== "") p.options.push({ value: o.value, title: str(o.title) || o.value })
    if (p.options.length === 0) {
      warn("preference " + raw.id + ": a select needs options (left out)")
      return null
    }
  }
  // a button holds no value: ↵ runs the backend's action (asking first when it says confirm)
  if (raw.type === "button") {
    p.action = str(raw.action) || raw.id
    p.label = str(raw.label) || "Run"
    p.confirm = raw.confirm === true || isObject(raw.confirm)
      ? { title: str(raw.confirm.title), detail: str(raw.confirm.detail), button: str(raw.confirm.button), destructive: raw.confirm.destructive !== false } : null
  }
  const fallback = { text: "", number: 0, toggle: false, select: p.options.length ? p.options[0].value : "", button: "" }[raw.type]
  const ok = { text: v => typeof v === "string", number: v => typeof v === "number" && isFinite(v),
               toggle: v => typeof v === "boolean", select: v => p.options.some(o => o.value === v),
               button: () => false }[raw.type]
  p.default = ok(raw.default) ? raw.default : fallback
  p.valid = ok
  return p
}

// one entry of `nagi launcher ext list --json`:
//   { id, source: native | extra | user, dir, manifest, missing: [tools], error, overrides }
// → { ext, warnings } or { error }
function parse(entry) {
  if (!isObject(entry) || typeof entry.id !== "string") return { error: "not an extension" }
  if (entry.error) return { error: entry.error }
  const m = entry.manifest
  if (!isObject(m)) return { error: "manifest.json is not an object" }
  if (!ID.test(entry.id) || (m.id !== undefined && m.id !== entry.id))
    return { error: "the id is the folder's name: lowercase letters, digits and -" }
  if (RESERVED_IDS.indexOf(entry.id) >= 0) return { error: "\"" + entry.id + "\" can't be an extension's id: rename its folder (nagi keys uses app/<id> for apps)" }
  if (str(m.name) === "") return { error: "the manifest has no name" }
  if (Array.isArray(entry.missing) && entry.missing.length > 0) return { error: "requires " + entry.missing.join(", ") }
  const warnings = []
  const warn = w => warnings.push(w)
  let backend = str(m.backend) || "backend.sh"
  let builtin = ""
  if (backend.indexOf("builtin:") === 0) {
    builtin = backend.slice(8)
    if (entry.source !== "native" || BUILTINS.indexOf(builtin) < 0)
      return { error: "only the shell's own extensions use a builtin backend" }
    backend = ""
  } else if (backend.charAt(0) !== "/") {
    backend = entry.dir + "/" + backend
  }
  const ext = {
    id: entry.id, name: m.name, icon: str(m.icon) || "apps", tint: tint(m.tint, "neutral", warn), version: str(m.version) || "0.0.0",
    description: str(m.description), source: str(entry.source) || "user", dir: str(entry.dir),
    overrides: str(entry.overrides), backend: backend, builtin: builtin,
    commands: [], preferences: [], secrets: [],
    hasSecrets: Array.isArray(m.secrets) && m.secrets.length > 0
  }
  for (const raw of Array.isArray(m.commands) ? m.commands : []) {
    const c = command(raw, ext, warn)
    if (!c) continue
    if (ext.commands.some(o => o.id === c.id)) {
      warn("command " + c.id + " twice (the second left out)")
      continue
    }
    ext.commands.push(c)
  }
  if (ext.commands.length === 0) return { error: "the manifest has no usable command" }
  for (const raw of Array.isArray(m.preferences) ? m.preferences : []) {
    const p = preference(raw, warn)
    if (p && !ext.preferences.some(o => o.id === p.id)) ext.preferences.push(p)
  }
  for (const raw of Array.isArray(m.secrets) ? m.secrets : []) {
    if (!isObject(raw) || !ID.test(str(raw.id)) || str(raw.title) === "") {
      warn("a secret needs an id and a title (left out)")
      continue
    }
    if (!ext.secrets.some(o => o.id === raw.id))
      ext.secrets.push({ id: raw.id, title: raw.title, description: str(raw.description), env: secretVar(raw.id) })
  }
  return { ext: ext, warnings: warnings }
}

// a command by "ext/cmd" (or "ext": its first command) among parsed extensions → { ext, cmd } or null
function find(exts, key) {
  const parts = String(key || "").split("/")
  const ext = exts.find(e => e.id === parts[0])
  if (!ext || parts.length > 2) return null
  const cmd = parts.length === 2 ? ext.commands.find(c => c.id === parts[1]) : ext.commands[0]
  return cmd ? { ext: ext, cmd: cmd } : null
}

// the preferences the backend gets: the user's values (launcher.json) over the defaults
function preferences(ext, user) {
  const out = {}
  const given = isObject(user) ? user : {}
  for (const p of ext.preferences) out[p.id] = p.valid(given[p.id]) ? given[p.id] : p.default
  return out
}

// a command's folder of thumbnails (lib/thumbs.mjs)
function store(cmd) {
  return cmd.key.replace("/", "-")
}

// the JSON argument of one run. context: "root" | "command" | "action"
function request(cmd, o) {
  const r = { command: cmd.id, context: o.context, query: str(o.query), filter: str(o.filter), place: str(o.place),
              limit: int(o.limit, LIMIT, 1, MAX_LIMIT), preferences: o.preferences || {} }
  // a grid's picture frame in real pixels (of the sharpest monitor), and where the launcher keeps
  // its thumbnails ("" it makes none)
  if (isObject(o.tile)) r.tile = { width: int(o.tile.width, 0, 0, 4096), height: int(o.tile.height, 0, 0, 4096),
                                   store: cmd.thumbnails ? store(cmd) : "" }
  if (o.context === "action") {
    r.action = str(o.action)
    r.item = str(o.item)
  }
  return JSON.stringify(r)
}

// argv of one run: coreutils `timeout` holds the time limit and takes the backend's
// children with it (on timeout and when the launcher cancels it). With secrets, the runner
// looks them up in the Secret Service and starts the same thing with them in its
// environment: they never pass through the shell. runner: bin/nagi-launcher-run
function argv(ext, cmd, req, runner) {
  const run = ["timeout", "--kill-after=1", (cmd.timeoutMs / 1000).toFixed(3), ext.backend, req]
  if (ext.secrets.length === 0) return run
  return [runner, ext.id].concat(ext.secrets.map(s => s.id), ["--"], run)
}

// a finished run → { value } or { error, kind: timeout | failed | invalid | secret | no-secret-service }
function interpret(cmd, code, stdout, stderr, limit) {
  const first = String(stderr || "").trim().split("\n")[0]
  if (code === 124 || code === 137) return { error: "timed out after " + cmd.timeoutMs + " ms", kind: "timeout" }
  // the runner's own failures say so on stderr (a backend may exit 3 or 4 too)
  const own = first.indexOf(RUNNER) === 0
  const said = own ? first.slice(RUNNER.length).trim() : first
  if (own && code === EXIT_SECRET_MISSING) return { error: said, kind: "secret" }
  if (own && code === EXIT_NO_SECRET_SERVICE) return { error: said, kind: "no-secret-service" }
  if (code !== 0) return { error: "exited with " + code + (first ? ": " + first : ""), kind: "failed" }
  const text = String(stdout || "").trim()
  if (text === "") return { value: {} }
  let v
  try {
    v = JSON.parse(text)
  } catch (e) {
    return { error: "invalid JSON (" + e.message + ")", kind: "invalid" }
  }
  if (!isObject(v)) return { error: "the answer is not a JSON object", kind: "invalid" }
  // a backend that can't answer says why: { "error": "…" } (shown where the items would be)
  if (typeof v.error === "string" && v.error !== "") return { error: v.error, kind: "backend" }
  if (v.items !== undefined && !Array.isArray(v.items)) return { error: "items is not a list", kind: "invalid" }
  if (Array.isArray(v.items)) v.items = v.items.slice(0, int(limit, LIMIT, 1, MAX_LIMIT))
  return { value: v }
}
