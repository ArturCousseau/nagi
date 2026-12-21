// Frecency (45f): every item opened in the launcher gets a point; points halve every
// `halfLife` days. The root breaks ties of the text match with it, and its "Recent" section
// lists what was opened last. Kept in <state>/launcher-recent.json as
// { "version": 1, "items": { key: { cmd: "ext/cmd", score, at, raw? } } } (score: the value at
// `at`; raw: a backend's item as it came, so it can be listed again). Plain JS, no Qt globals,
// no imports.

var DAY = 86400000
var CAP = 300

// "" → nothing; invalid → nothing and onError(message)
function parse(text, onError) {
  if (!text) return {}
  try {
    const v = JSON.parse(text)
    if (v === null || typeof v !== "object" || v.items === null || typeof v.items !== "object") throw new Error("no items")
    const out = {}
    for (const k of Object.keys(v.items)) {
      const e = v.items[k]
      if (e !== null && typeof e === "object" && typeof e.cmd === "string" && isFinite(e.score) && isFinite(e.at)) out[k] = e
    }
    return out
  } catch (e) {
    if (onError) onError(e.message)
    return {}
  }
}

function serialize(items) {
  return JSON.stringify({ version: 1, items: items }) + "\n"
}

function value(entry, now, halfLife) {
  return entry.score * Math.pow(0.5, Math.max(0, now - entry.at) / (halfLife * DAY))
}

// one more open → a new map; past CAP the lowest go
function open(items, key, cmd, raw, now, halfLife) {
  const out = Object.assign({}, items)
  const old = out[key]
  const entry = { cmd: cmd, score: (old ? value(old, now, halfLife) : 0) + 1, at: now }
  if (raw) entry.raw = raw
  out[key] = entry
  const keys = Object.keys(out)
  if (keys.length > CAP) {
    keys.sort((a, b) => value(out[a], now, halfLife) - value(out[b], now, halfLife))
    for (const k of keys.slice(0, keys.length - CAP)) delete out[k]
  }
  return out
}

function remove(items, key) {
  const out = Object.assign({}, items)
  delete out[key]
  return out
}

// the last opened first: [{ key, cmd, score (now), at, raw? }]
function list(items, now, halfLife) {
  return Object.keys(items).map(k => Object.assign({}, items[k], { key: k, score: value(items[k], now, halfLife) }))
    .sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : 1))
}
