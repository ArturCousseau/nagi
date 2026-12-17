// The favorites file ($NAGI_STATE_DIR/menu.json): { "version": 1, "favorites": [ids] }, in
// the order they were added. Plain JS, no Qt globals, no imports.

function clean(list) {
  const out = []
  for (const id of Array.isArray(list) ? list : [])
    if (typeof id === "string" && id !== "" && out.indexOf(id) < 0) out.push(id)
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

// op: "add" | "remove" → { list, changed }
function apply(list, op, id) {
  const has = list.indexOf(id) >= 0
  if (op === "add" && !has) return { list: list.concat([id]), changed: true }
  if (op === "remove" && has) return { list: list.filter(f => f !== id), changed: true }
  return { list: list, changed: false }
}
