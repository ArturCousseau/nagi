// The Nagi menu's tree (the launcher's `nagi` extension, 45d): default/nagi/menu.json (and the user's menu.json over it) plus the
// installed apps, indexed by id. Plain JS, no Qt globals (tested in Node: tests/menu/).
//
// A node in menu.json: { id, label, icon, tint?, section?, detail?, keywords?, and one of
//   hint: "a, b"               what a category holds, dim after its name (45d)
//   children: [nodes]          a category
//   command: "nagi …"          an action
//   source: "apps" | <ext id>  the category of the installed apps, or an extension's level }
// Ids are unique in the whole tree ("capture.region"). The root's id is "".

var ROOT_LABEL = "Nagi"
var APP_PREFIX = "app:"

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

function str(v) {
  return typeof v === "string" ? v : ""
}

function strings(v) {
  return Array.isArray(v) ? v.filter(s => typeof s === "string" && s !== "") : []
}

// one argument of a command line, quoted only when it needs it (command.js reads it back)
function quoteArg(a) {
  if (/^[A-Za-z0-9._+:\/~=-]+$/.test(a)) return a
  return "'" + a.split("'").join("'\\''") + "'"
}

// apps: [{ id, name, genericName, keywords, icon }] → app nodes, by name
function appNodes(parentId, apps) {
  const list = (apps || []).filter(a => a && str(a.id) !== "" && str(a.name) !== "")
  list.sort((a, b) => {
    const x = a.name.toLowerCase()
    const y = b.name.toLowerCase()
    return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  return list.map(a => ({
    id: APP_PREFIX + a.id,
    kind: "app",
    label: a.name,
    icon: "",
    appIcon: str(a.icon),
    genericName: str(a.genericName),
    keywords: strings(a.keywords),
    section: "",
    detail: "",
    command: "nagi app launch " + quoteArg(a.id),
    parent: parentId,
    children: []
  }))
}

// items (menu.json "items"), apps and the extensions' ids → { root, byId }.
// warn(message) for every node left out.
function build(items, apps, warn, extensions) {
  const say = warn || (() => {})
  const root = { id: "", kind: "category", label: ROOT_LABEL, icon: "", parent: null, children: [] }
  const byId = { "": root }

  function add(parent, raw) {
    if (!isObject(raw) || str(raw.id) === "") {
      say("a node without an id (left out)")
      return
    }
    const id = raw.id
    if (id.indexOf(APP_PREFIX) === 0 || /[\s\/]/.test(id)) {
      say("'" + id + "': an id has no spaces or '/' and doesn't start with '" + APP_PREFIX + "' (left out)")
      return
    }
    if (Object.prototype.hasOwnProperty.call(byId, id)) {
      say("'" + id + "' is twice in the tree (the second one left out)")
      return
    }
    if (str(raw.label) === "") {
      say("'" + id + "' has no label (left out)")
      return
    }
    const node = {
      id: id,
      kind: "category",
      label: raw.label,
      icon: str(raw.icon),
      tint: str(raw.tint) || parent.tint || "",
      section: str(raw.section),
      detail: str(raw.detail),
      hint: str(raw.hint),
      keywords: strings(raw.keywords),
      command: "",
      source: "",
      parent: parent.id,
      children: []
    }
    const source = str(raw.source)
    const isSource = source === "apps" || (extensions || []).indexOf(source) >= 0
    if (source !== "" && !isSource) {
      say("'" + id + "': no source '" + source + "' (left out)")
      return
    }
    const hasChildren = Array.isArray(raw.children)
    const command = str(raw.command).trim()
    if ((isSource ? 1 : 0) + (hasChildren ? 1 : 0) + (command !== "" ? 1 : 0) !== 1) {
      say("'" + id + "' needs one of children, command or source (left out)")
      return
    }
    if (command !== "") {
      if (command.split(/\s+/)[0] !== "nagi") {
        say("'" + id + "': a command is a nagi command (left out)")
        return
      }
      node.kind = "action"
      node.command = command
    }
    byId[id] = node
    parent.children.push(node)
    node.source = source
    if (source === "apps") {
      for (const a of appNodes(id, apps)) {
        if (byId[a.id]) continue
        byId[a.id] = a
        node.children.push(a)
      }
    } else if (hasChildren) {
      for (const c of raw.children) add(node, c)
    }
  }

  if (Array.isArray(items)) for (const it of items) add(root, it)
  else say("items is not a list (an empty menu)")
  return { root: root, byId: byId }
}

function node(byId, id) {
  return Object.prototype.hasOwnProperty.call(byId, id) ? byId[id] : null
}

// the ids from the root down to `id`, the root left out ([] for the root)
function chain(byId, id) {
  const out = []
  let n = node(byId, id)
  while (n && n.id !== "") {
    out.unshift(n.id)
    n = node(byId, n.parent)
  }
  return out
}

// ["Configure", "Display"]
function pathLabels(byId, id) {
  return chain(byId, id).map(i => byId[i].label)
}

// a category named on the command line: its id, or the labels / ids from the root joined
// by "/" ("configure/display"). "" and "root" → the root. null: no such category
function resolve(byId, path) {
  const p = String(path || "").trim()
  if (p === "" || p.toLowerCase() === "root") return ""
  const direct = node(byId, p)
  if (direct) return direct.kind === "category" ? direct.id : null
  let at = node(byId, "")
  for (const part of p.split("/")) {
    const want = part.trim().toLowerCase()
    if (want === "") continue
    at = at.children.find(c => c.kind === "category"
                          && (c.label.toLowerCase() === want || c.id.toLowerCase() === want
                              || c.id.toLowerCase() === (at.id === "" ? want : at.id.toLowerCase() + "." + want)))
    if (!at) return null
  }
  return at.id
}
