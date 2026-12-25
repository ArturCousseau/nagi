// Search in the launcher: filter, score and the matched stretches (to underline).
// Substring matching, case and accent insensitive; every word of the query must match the
// title, or (at the start of a word) the subtitle or a keyword. The matching is
// shell/menu/js/search.js's (the menu goes once the launcher covers it). Plain JS, no Qt
// globals, no imports.

var PLAIN = /^[\x00-\x7f]*$/

// lower case without accents, one character per character (so ranges fit the original)
function fold(s) {
  const t = String(s || "")
  if (PLAIN.test(t)) return t.toLowerCase()
  let out = ""
  for (let i = 0; i < t.length; i++) {
    const c = t.charAt(i)
    const d = c.normalize ? c.normalize("NFD") : c
    out += (d.charAt(0) || c).toLowerCase().charAt(0)
  }
  return out
}

function words(query) {
  return fold(query).split(/\s+/).filter(w => w !== "")
}

function wordStart(text, i) {
  return i === 0 || !/[a-z0-9]/.test(text.charAt(i - 1))
}

function find(text, word) {
  let first = -1
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    if (wordStart(text, i)) return { at: i, start: true }
    if (first < 0) first = i
  }
  return first < 0 ? null : { at: first, start: false }
}

function mergeRanges(ranges) {
  const sorted = ranges.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const out = []
  for (const r of sorted) {
    const last = out[out.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else out.push([r[0], r[1]])
  }
  return out
}

// an item against the query → null or { score, ranges (in the title), subtitleRanges }
function match(item, query) {
  const q = words(query)
  if (q.length === 0) return { score: 0, ranges: [], subtitleRanges: [] }
  const title = fold(item.title)
  const sub = fold(item.subtitle)
  const keys = (item.keywords || []).map(fold)
  const ranges = []
  const subRanges = []
  let score = 0
  for (const w of q) {
    const t = find(title, w)
    if (t) {
      score += t.at === 0 ? 80 : t.start ? 60 : 40
      ranges.push([t.at, t.at + w.length])
      continue
    }
    const s = find(sub, w)
    if (s && s.start) {
      score += 20
      subRanges.push([s.at, s.at + w.length])
      continue
    }
    if (keys.some(k => { const f = find(k, w); return f && f.start })) {
      score += 15
      continue
    }
    return null
  }
  if (title === q.join(" ")) score += 50
  return { score: score, ranges: mergeRanges(ranges), subtitleRanges: mergeRanges(subRanges) }
}

function compareNames(x, y) {
  return x < y ? -1 : x > y ? 1 : 0
}

// ------------------------------------------------------------ aliases (45f)
// the name a root item's alias is kept under: a command's "ext/cmd", else the item's key
function aliasKey(item) {
  return item.kind === "command" ? item.id : item.key
}

// the key that has this alias already, other than `key` ("" none)
function aliasTaken(aliases, key, alias) {
  const a = fold(String(alias || "").trim())
  if (a === "") return ""
  return Object.keys(aliases || {}).find(k => k !== key && fold(aliases[k]) === a) || ""
}

function aliased(item, query, aliases) {
  const a = aliases ? aliases[aliasKey(item)] : ""
  return typeof a === "string" && a !== "" && fold(a) === fold(String(query || "").trim())
}

var ALIAS_SCORE = 1000000

// the root's search: every item that matches. The exact alias first, then the best match,
// then frecency (`frecency`: key → value), then by name → [{ item, ranges, subtitleRanges, alias }]
function rank(items, query, aliases, frecency) {
  const hits = []
  const used = it => (frecency && frecency[it.key]) || 0
  for (const it of items) {
    const alias = aliased(it, query, aliases)
    const m = match(it, query)
    if (m || alias) hits.push({ item: it, score: (m ? m.score : 0) + (alias ? ALIAS_SCORE : 0), alias: alias,
                                ranges: m ? m.ranges : [], subtitleRanges: m ? m.subtitleRanges : [] })
  }
  for (const h of hits) h.name = fold(h.item.title)
  hits.sort((a, b) => b.score - a.score || used(b.item) - used(a.item) || compareNames(a.name, b.name))
  return hits.map(h => ({ item: h.item, ranges: h.ranges, subtitleRanges: h.subtitleRanges, alias: h.alias }))
}

// what to underline in a backend's item: the query's words, else a path's pieces (nagi/docs)
function marks(item, query) {
  return match(item, query) || (query.indexOf("/") < 0 ? null : match(item, query.replace(/[\/~]+/g, " ")))
}

// a backend's section of the root: the same order, but ties of the match keep the backend's
// order; `limit` > 0 cuts it. A path (a query with a "/") is the backend's to rank
function rankStable(items, query, aliases, frecency, limit) {
  const path = query.indexOf("/") >= 0
  const used = it => (!path && frecency && frecency[it.key]) || 0
  const hits = items.map((it, at) => {
    const m = marks(it, query)
    const alias = aliased(it, query, aliases)
    return { item: it, at: at, score: (m && !path ? m.score : 0) + (alias ? ALIAS_SCORE : 0),
             ranges: m ? m.ranges : [], subtitleRanges: m ? m.subtitleRanges : [] }
  })
  hits.sort((a, b) => b.score - a.score || used(b.item) - used(a.item) || a.at - b.at)
  const out = hits.map(h => ({ item: h.item, ranges: h.ranges, subtitleRanges: h.subtitleRanges }))
  return limit > 0 ? out.slice(0, limit) : out
}

// a command's list against the query, in the backend's order. strict: only the ones that
// match (local search); else all stay (the backend searched) and what matches is underlined.
// An exact alias goes first
function filter(items, query, strict, aliases) {
  const out = []
  let first = 0
  for (const it of items) {
    const m = strict ? match(it, query) : marks(it, query)
    const alias = aliased(it, query, aliases)
    if (!m && !alias && strict) continue
    const hit = { item: it, ranges: m ? m.ranges : [], subtitleRanges: m ? m.subtitleRanges : [] }
    if (alias) out.splice(first++, 0, hit)
    else out.push(hit)
  }
  return out
}

// an answer's `all` (47b2: a menu's whole tree, searched here): every word somewhere in the
// title, the keywords or the subtitle, also inside a word. The ones named so first, a name that
// starts so before; else the order given
function deep(items, query) {
  const q = words(query)
  const hits = []
  items.forEach((it, at) => {
    const title = fold(it.title)
    const hay = [title, (it.keywords || []).map(fold).join(" "), fold(it.subtitle)].join(" ")
    if (!q.every(w => hay.indexOf(w) >= 0)) return
    hits.push({ item: it, at: at, rank: !q.every(w => title.indexOf(w) >= 0) ? 2 : title.indexOf(q[0]) === 0 ? 0 : 1 })
  })
  hits.sort((a, b) => a.rank - b.rank || a.at - b.at)
  return hits.map(h => {
    const m = match(h.item, query)
    return { item: h.item, ranges: m ? m.ranges : [], subtitleRanges: m ? m.subtitleRanges : [] }
  })
}

// by name (the root with no query)
function alphabetical(items) {
  return items.map(it => ({ item: it, name: fold(it.title) })).sort((a, b) => compareNames(a.name, b.name))
    .map(h => ({ item: h.item, ranges: [], subtitleRanges: [] }))
}
