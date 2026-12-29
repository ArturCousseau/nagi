// An item's actions in the launcher: the first one is ↵, ctrl K lists them all. Types:
//   run      argv, no shell ("nagi" as argv[0] is this repo's bin/nagi)
//   copy     text, to the clipboard (the launcher stays, the footer says "Copied")
//   open     target: a file or URL, in its default app (`nagi open`)
//   push     items (+ listTitle): a list inside the launcher
//   command  command: "ext/cmd", opens that command
//   backend  id: the extension's backend runs again with context "action" (it holds the
//            secrets: an action that needs them never passes them through the launcher)
// Optional: key ("ctrl e", "ctrl shift d", "ctrl return"), icon (a name of icons.json),
// confirm (true, or { title, detail, button }): Nagi's dialog asks first. The second action of
// an item gets "ctrl return" when it has no key and no action has that one (45f). Logic adapted from shell/menu/js/actions.js
// (the menu goes once the launcher covers it). Plain JS, no Qt globals, no imports.

var TYPES = ["run", "copy", "open", "push", "command", "backend"]
// the launcher's own keys
var RESERVED = ["ctrl k"]

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

function str(v) {
  return typeof v === "string" ? v : ""
}

// "ctrl shift d" → { ctrl, shift, alt, key } (ctrl or alt; a letter, a digit or "return"), or null
function parseKey(spec) {
  const parts = str(spec).trim().toLowerCase().split(/\s+/)
  let key = parts.pop()
  if (key === "enter" || key === "↵") key = "return"
  if (!/^([a-z0-9]|return)$/.test(key || "") || parts.some(p => p !== "ctrl" && p !== "shift" && p !== "alt")) return null
  const k = { ctrl: parts.indexOf("ctrl") >= 0, shift: parts.indexOf("shift") >= 0, alt: parts.indexOf("alt") >= 0, key: key }
  return k.ctrl || k.alt ? k : null
}

function canonical(k) {
  return (k.ctrl ? "ctrl " : "") + (k.alt ? "alt " : "") + (k.shift ? "shift " : "") + k.key
}

// the key caps of a key: ["Ctrl", "Shift", "F"], ["Ctrl", "↵"]
function keyCaps(spec) {
  // the launcher's own "Go Inside": a key of the search field, not an action's shortcut
  if (spec === "tab") return ["Tab"]
  const k = parseKey(spec)
  if (!k) return []
  const out = []
  if (k.ctrl) out.push("Ctrl")
  if (k.alt) out.push("Alt")
  if (k.shift) out.push("Shift")
  out.push(k.key === "return" ? "↵" : k.key.toUpperCase())
  return out
}

// the index of the action this key press runs, -1: none
function find(actions, ctrl, shift, alt, key) {
  const want = canonical({ ctrl: ctrl, shift: shift, alt: alt, key: String(key).toLowerCase() })
  for (let i = 0; i < (actions || []).length; i++) {
    const k = parseKey(actions[i].key)
    if (k && canonical(k) === want) return i
  }
  return -1
}

function argvOk(v) {
  return Array.isArray(v) && v.length > 0 && v.every(s => typeof s === "string") && v[0] !== ""
}

// the panel's glyph of an action that names none
var ICONS = { run: "external", copy: "copy", open: "external", push: "chevron-right", command: "chevron-right", backend: "arrow-right" }

// one action as written → a clean one, or null (and why, to warn)
function normalize(raw, warn) {
  const say = warn || (() => {})
  if (!isObject(raw) || TYPES.indexOf(raw.type) < 0) {
    say("an action without a known type (" + TYPES.join(", ") + ")")
    return null
  }
  const a = { id: str(raw.id), title: str(raw.title), type: raw.type, key: "", confirm: null }
  a.icon = /^[a-z0-9-]+$/.test(str(raw.icon)) ? raw.icon : ICONS[a.type]
  if (a.title === "") {
    say("a " + raw.type + " action without a title")
    return null
  }
  const bad = why => {
    say("action '" + a.title + "': " + why)
    return null
  }
  if (a.type === "run") {
    if (!argvOk(raw.argv)) return bad("run needs argv, a list of strings")
    a.argv = raw.argv.slice()
  } else if (a.type === "copy") {
    if (typeof raw.text !== "string") return bad("copy needs text")
    a.text = raw.text
  } else if (a.type === "open") {
    if (str(raw.target) === "" || raw.target.charAt(0) === "-") return bad("open needs a target")
    a.target = raw.target
  } else if (a.type === "push") {
    if (!Array.isArray(raw.items)) return bad("push needs items")
    a.items = raw.items
    a.listTitle = str(raw.listTitle) || a.title
  } else if (a.type === "command") {
    if (!/^[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)?$/.test(str(raw.command))) return bad("command needs \"ext/cmd\"")
    a.command = raw.command
  } else if (a.type === "backend") {
    if (a.id === "") return bad("backend needs an id (the backend gets it as \"action\")")
  }
  if (str(raw.key) !== "") {
    const k = parseKey(raw.key)
    if (!k || RESERVED.indexOf(canonical(k)) >= 0) say("action '" + a.title + "': key '" + raw.key + "' can't be used")
    else a.key = canonical(k)
  }
  if (raw.confirm === true || isObject(raw.confirm)) {
    const c = isObject(raw.confirm) ? raw.confirm : {}
    a.confirm = { title: str(c.title), detail: str(c.detail), button: str(c.button), destructive: c.destructive !== false }
  }
  return a
}

// a list of actions as written: the bad ones left out, ids and keys unique
function list(raws, warn) {
  const out = []
  for (const r of Array.isArray(raws) ? raws : []) {
    const a = normalize(r, warn)
    if (!a) continue
    if (a.id === "" || out.some(o => o.id === a.id)) {
      if (a.type === "backend") continue
      a.id = a.type + "-" + out.length
    }
    if (a.key !== "" && out.some(o => o.key === a.key)) a.key = ""
    out.push(a)
  }
  return secondKey(out)
}

// ↵ is the first action's; ctrl ↵ is the second's unless something else says
function secondKey(actions) {
  const a = actions[1]
  if (a && a.key === "" && !a.confirm && !actions.some(o => o.key === "ctrl return")) a.key = "ctrl return"
  return actions
}

// a command's `actionKeys` (manifest: action id → key) over what its items' actions say
function withKeys(actions, keys) {
  if (!keys || Object.keys(keys).length === 0) return actions
  const named = actions.map(a => {
    const k = Object.prototype.hasOwnProperty.call(keys, a.id) ? parseKey(keys[a.id]) : null
    return k && RESERVED.indexOf(canonical(k)) < 0 ? Object.assign({}, a, { key: canonical(k), declared: true }) : a
  })
  const taken = named.filter(a => a.declared).map(a => a.key)
  return secondKey(named.map(a => !a.declared && taken.indexOf(a.key) >= 0 ? Object.assign({}, a, { key: "" }) : a))
}

// what the dialog says for an action that asks first (null: it doesn't)
function confirmSpec(action, itemTitle) {
  const c = action.confirm
  if (!c) return null
  return { title: c.title || action.title + "?", detail: c.detail || itemTitle, button: c.button || action.title, destructive: c.destructive !== false }
}

// what the shell does for an action
function plan(action, nagiPath) {
  if (action.type === "run") {
    const argv = action.argv.slice()
    if (argv[0] === "nagi") argv[0] = nagiPath
    return { type: "run", argv: argv, line: action.argv.join(" ") }
  }
  if (action.type === "open") return { type: "run", argv: [nagiPath, "open", action.target], line: "nagi open " + action.target }
  if (action.type === "copy") return { type: "copy", text: action.text }
  // fromApp's "Always Float" / "Always Tile" only: never a backend's
  if (action.type === "mode") return { type: "mode", target: action.target, notice: action.notice }
  if (action.type === "push") return { type: "push", items: action.items, title: action.listTitle }
  if (action.type === "command") return { type: "command", command: action.command }
  return { type: "backend", id: action.id }
}
