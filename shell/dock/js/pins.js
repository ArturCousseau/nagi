// The pin list's operations, pure: a list of desktop ids in, a new list out (the input is
// never changed). Identity is the model's: every function takes `match(pin, id)`, which
// DockState passes as model.js's isAppMatch. Plain JS, no Qt globals
// (tests/dock/pins.test.mjs).

function _clean(id) {
  return id === null || id === undefined ? "" : String(id).trim().replace(/\.desktop$/i, "")
}

function _list(list) {
  if (Array.isArray(list)) return list.slice()
  if (!list || typeof list !== "object" || typeof list.length !== "number") return []
  const out = []
  for (let i = 0; i < list.length; i++) out.push(list[i])
  return out
}

// the index of the pin that names `id`, or -1
function indexOf(list, id, match) {
  const c = _clean(id)
  if (!c) return -1
  return _list(list).findIndex(p => match(p, c))
}

function has(list, id, match) {
  return indexOf(list, id, match) >= 0
}

// `id` pinned at `index` (default: the end; clamped). Already pinned: the list as it is
function add(list, id, match, index) {
  const out = _list(list)
  const c = _clean(id)
  if (!c || has(out, c, match)) return out
  const at = index === undefined || index === null || index < 0 || index > out.length ? out.length : index
  out.splice(at, 0, c)
  return out
}

// every pin that names `id` gone (one app may be pinned under two spellings)
function remove(list, id, match) {
  const c = _clean(id)
  if (!c) return _list(list)
  return _list(list).filter(p => !match(p, c))
}

// the pin that names `id` moved to `index` (clamped); not pinned: the list as it is
function move(list, id, match, index) {
  const out = _list(list)
  const from = indexOf(out, id, match)
  if (from < 0) return out
  const pin = out.splice(from, 1)[0]
  const at = Math.max(0, Math.min(out.length, Math.floor(Number(index) || 0)))
  out.splice(at, 0, pin)
  return out
}

// The position (1 = first, the CLI's form) that puts `id` in front of the pin `before`,
// else behind the pin `after`, else at the end: what a drag's drop says, whatever pins
// the dock isn't showing (no desktop entry, in "⋯")
function position(list, id, match, before, after) {
  const rest = remove(list, id, match)
  const b = before ? indexOf(rest, before, match) : -1
  if (b >= 0) return b + 1
  const a = after ? indexOf(rest, after, match) : -1
  return a >= 0 ? a + 2 : rest.length + 1
}

// One `nagi dock pin|unpin|move` command on the list, with the CLI's rules:
//   op        "pin" | "unpin" | "move"
//   position  1 = first, the CLI's form; "" / null / undefined = the end (pin only;
//             move needs one). Past the end: the end. Not a whole number ≥ 1: an error
// → { pinned: the new list, changed: bool, error: "" or why nothing changed }.
// Pinning an app already pinned is an error (it says to use move); so is unpinning or
// moving one that isn't.
function apply(list, op, id, position, match) {
  const cur = _list(list)
  const c = _clean(id)
  const fail = msg => ({ pinned: cur, changed: false, error: msg })
  if (!c) return fail("no app id")
  const none = position === undefined || position === null || String(position).trim() === ""
  if (!none && !/^[1-9][0-9]*$/.test(String(position).trim())) return fail("position must be 1, 2, 3…")
  const at = none ? null : Number(String(position).trim()) - 1
  const pinned = has(cur, c, match)
  let out
  if (op === "pin") {
    if (pinned) return fail("'" + c + "' is already pinned (nagi dock move " + c + " <n> to reorder)")
    out = add(cur, c, match, at === null ? undefined : Math.min(at, cur.length))
  } else if (op === "unpin") {
    if (!pinned) return fail("'" + c + "' is not pinned")
    out = remove(cur, c, match)
  } else if (op === "move") {
    if (!pinned) return fail("'" + c + "' is not pinned (nagi dock pin " + c + " [n])")
    if (at === null) return fail("move needs a position (1 = first)")
    out = move(cur, c, match, at)
  } else {
    return fail("unknown command '" + op + "' (pin, unpin, move)")
  }
  const changed = out.length !== cur.length || out.some((p, i) => p !== cur[i])
  return { pinned: out, changed: changed, error: "" }
}
