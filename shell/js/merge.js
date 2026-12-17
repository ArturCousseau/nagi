// Deep merge for Nagi's JSON config files (settings.json, dock.json): the user's file
// over the repo's defaults, object by object at any depth; arrays and plain values
// replace. Plain JS, no Qt globals (tested in Node: tests/dock/merge.test.mjs).

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v)
}

// u over b: objects merge key by key (recursively), anything else replaces
function deepMerge(b, u) {
  if (!isObject(b) || !isObject(u)) return u
  const out = Object.assign({}, b)
  for (const k of Object.keys(u)) out[k] = k in b ? deepMerge(b[k], u[k]) : u[k]
  return out
}

// JSON text → an object; "" or null → {}; invalid → {} and onError(message)
function parseObject(text, onError) {
  if (!text) return {}
  try {
    const v = JSON.parse(text)
    return isObject(v) ? v : {}
  } catch (e) {
    if (onError) onError(e.message)
    return {}
  }
}
