// The launcher's favorites (45d): the keys of root items (a command "command:ext/cmd", an app
// "apps/apps/<desktop id>"), in the order the user chose, kept in <state>/launcher.json as
// { "version": 1, "favorites": [keys] }. Plain JS, no Qt globals, no imports.

function clean(list) {
  const out = []
  for (const k of Array.isArray(list) ? list : [])
    if (typeof k === "string" && k !== "" && out.indexOf(k) < 0) out.push(k)
  return out
}

// "" → none; invalid → none and onError(message)
function parse(text, onError) {
  if (!text) return []
  try {
    const v = JSON.parse(text)
    if (v === null || typeof v !== "object" || !Array.isArray(v.favorites)) throw new Error("no favorites list")
    return clean(v.favorites)
  } catch (e) {
    if (onError) onError(e.message)
    return []
  }
}

function serialize(list) {
  return JSON.stringify({ version: 1, favorites: clean(list) }, null, 1) + "\n"
}

// op: add | remove | up | down → { list, changed }. Added at the end; up / down swap with the
// neighbour (the first can't go up, the last can't go down: unchanged). `visible` (45d2): the
// keys the root shows; a saved favorite that is not among them (an app that was uninstalled)
// is skipped over, so Move always changes what the user sees; it stays in the file
function apply(list, op, key, visible) {
  const at = list.indexOf(key)
  if (op === "add") return at >= 0 ? { list: list, changed: false } : { list: list.concat([key]), changed: true }
  if (op === "remove") return at < 0 ? { list: list, changed: false } : { list: list.filter(k => k !== key), changed: true }
  if (op === "up" || op === "down") {
    const step = op === "up" ? -1 : 1
    let to = at + step
    if (Array.isArray(visible)) while (to >= 0 && to < list.length && visible.indexOf(list[to]) < 0) to += step
    if (at < 0 || to < 0 || to >= list.length) return { list: list, changed: false }
    const out = list.slice()
    out[at] = list[to]
    out[to] = key
    return { list: out, changed: true }
  }
  return { list: list, changed: false }
}

// the favorites that are still in the root, in their order: `items` are the root's items
// (commands and Applications), by key → [items]
function present(list, items) {
  const byKey = {}
  for (const it of items) byKey[it.key] = it
  const out = []
  for (const k of list) if (Object.prototype.hasOwnProperty.call(byKey, k)) out.push(byKey[k])
  return out
}
