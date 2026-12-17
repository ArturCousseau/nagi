// The user's menu.json over the default tree, node by node (ids are unique in the tree):
// a user node with a known id changes that node wherever it is; its fields override;
// `hidden: true` takes it out; `after: "<id>"` moves it right after that node ("": first
// of its own level). A new id is added to the level it is written in (at the end, or by
// `after`). Plain JS, no Qt globals, no imports.

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

// where the node `id` is: { list, i }, or null
function locate(list, id) {
  for (let i = 0; i < list.length; i++) {
    if (!isObject(list[i])) continue
    if (list[i].id === id) return { list: list, i: i }
    if (Array.isArray(list[i].children)) {
      const f = locate(list[i].children, id)
      if (f) return f
    }
  }
  return null
}

// base, user: menu.json "items" → a new list
function mergeTree(base, user, warn) {
  const say = warn || (() => {})
  const out = Array.isArray(base) ? JSON.parse(JSON.stringify(base)) : []
  if (user === undefined || user === null) return out
  if (!Array.isArray(user)) {
    say("items is not a list (ignored)")
    return out
  }
  const moves = []
  const hidden = []

  function walk(list, into) {
    for (const u of list) {
      if (!isObject(u) || typeof u.id !== "string" || u.id === "") {
        say("a node without an id (ignored)")
        continue
      }
      const found = locate(out, u.id)
      const node = found ? found.list[found.i] : { id: u.id }
      for (const k of Object.keys(u))
        if (k !== "id" && k !== "children" && k !== "after" && k !== "hidden") node[k] = u[k]
      // a node is one thing: what the user makes it replaces what it was
      if (typeof u.command === "string") {
        delete node.children
        delete node.source
      } else if (typeof u.source === "string") {
        delete node.children
        delete node.command
      } else if (Array.isArray(u.children)) {
        delete node.command
        delete node.source
        if (!Array.isArray(node.children)) node.children = []
      }
      if (!found) into.push(node)
      if (Array.isArray(u.children)) walk(u.children, node.children)
      if (typeof u.after === "string") moves.push({ id: u.id, after: u.after })
      if (u.hidden === true) hidden.push(u.id)
    }
  }
  walk(user, out)

  for (const m of moves) {
    const from = locate(out, m.id)
    if (!from) continue
    const node = from.list[from.i]
    if (m.after !== "" && (m.after === m.id || !locate(out, m.after)
        || (Array.isArray(node.children) && locate(node.children, m.after)))) {
      say("'" + m.id + "': can't go after '" + m.after + "' (left where it is)")
      continue
    }
    from.list.splice(from.i, 1)
    if (m.after === "") {
      from.list.unshift(node)
      continue
    }
    const to = locate(out, m.after)
    to.list.splice(to.i + 1, 0, node)
  }

  for (const id of hidden) {
    const f = locate(out, id)
    if (f) f.list.splice(f.i, 1)
  }
  return out
}

// ids of the sources the tree already names
function sources(list, out) {
  const found = out || []
  for (const n of Array.isArray(list) ? list : []) {
    if (!isObject(n)) continue
    if (typeof n.source === "string") found.push(n.source)
    sources(n.children, found)
  }
  return found
}

// the default tree plus a category at the end for each extension it doesn't name
function withExtensions(items, extensions) {
  const have = sources(items)
  return (Array.isArray(items) ? items : []).concat((extensions || [])
    .filter(e => have.indexOf(e.id) < 0)
    .map(e => ({ id: e.id, label: e.title, icon: e.icon, source: e.id })))
}
