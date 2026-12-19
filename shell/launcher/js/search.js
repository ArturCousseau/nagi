// Search in the launcher: filter, score and the matched stretches (to underline).
// Substring matching, case and accent insensitive; every word of the query must match the
// title, or (at the start of a word) the subtitle or a keyword. The matching is
// shell/menu/js/search.js's (the menu goes once the launcher covers it). Plain JS, no Qt
// globals, no imports.

// lower case without accents, one character per character (so ranges fit the original)
function fold(s) {
  let out = ""
  const t = String(s || "")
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

function compareTitles(a, b) {
  const x = fold(a.title)
  const y = fold(b.title)
  return x < y ? -1 : x > y ? 1 : 0
}

// the root's search: every item that matches, best match first, then by name (no frecency
// yet). → [{ item, ranges, subtitleRanges }]
function rank(items, query) {
  const hits = []
  for (const it of items) {
    const m = match(it, query)
    if (m) hits.push({ item: it, score: m.score, ranges: m.ranges, subtitleRanges: m.subtitleRanges })
  }
  hits.sort((a, b) => b.score - a.score || compareTitles(a.item, b.item))
  return hits.map(h => ({ item: h.item, ranges: h.ranges, subtitleRanges: h.subtitleRanges }))
}

// a command's list against the query, in the backend's order. strict: only the ones that
// match (local search); else all stay (the backend searched) and what matches is underlined
function filter(items, query, strict) {
  const out = []
  for (const it of items) {
    const m = match(it, query)
    if (!m && strict) continue
    out.push({ item: it, ranges: m ? m.ranges : [], subtitleRanges: m ? m.subtitleRanges : [] })
  }
  return out
}

// by name (the root with no query)
function alphabetical(items) {
  return items.slice().sort(compareTitles).map(it => ({ item: it, ranges: [], subtitleRanges: [] }))
}
