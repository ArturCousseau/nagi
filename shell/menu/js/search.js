// Search in the Nagi menu: filter, score and the matched stretches (to underline).
// Substring matching, case and accent insensitive; every word of the query must match.
// Plain JS, no Qt globals, no imports.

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

// where `word` is in the folded `text`: at the start of a word when it can, else the first
// place. null: not there
function find(text, word) {
  let first = -1
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    if (wordStart(text, i)) return { at: i, start: true }
    if (first < 0) first = i
  }
  return first < 0 ? null : { at: first, start: false }
}

// [[from, to], …] sorted, overlapping and touching ones joined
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

// A node against the query's words. extra: texts that match too (an app's generic name and
// keywords, a node's keywords); path: its categories' labels (a word may match there, as
// long as another one matches the node itself).
// → null, or { score, ranges (in the label), extra (the index of the extra text that
// matched, -1), extraRanges }
function matchNode(label, extra, path, query) {
  const q = words(query)
  if (q.length === 0) return null
  const l = fold(label)
  const ex = (extra || []).map(fold)
  const p = fold(path)
  const ranges = []
  const extraRanges = []
  let used = -1
  let score = 0
  let own = false
  for (const w of q) {
    const inLabel = find(l, w)
    if (inLabel) {
      own = true
      score += inLabel.at === 0 ? 80 : inLabel.start ? 60 : 40
      ranges.push([inLabel.at, inLabel.at + w.length])
      continue
    }
    // keywords and generic names match at the start of a word only ("install" is not in
    // "uninstall"); the extra text already shown first
    const at = ex.map(t => find(t, w))
    const starts = i => at[i] !== null && at[i].start
    const i = used >= 0 && starts(used) ? used : ex.findIndex((t, n) => starts(n))
    if (i >= 0) {
      own = true
      score += 20
      if (used < 0) used = i
      if (used === i) extraRanges.push([at[i].at, at[i].at + w.length])
      continue
    }
    if (p.indexOf(w) < 0) return null
    score += 5
  }
  if (!own) return null
  if (l === q.join(" ")) score += 50
  return { score: score, ranges: mergeRanges(ranges), extra: used, extraRanges: mergeRanges(extraRanges) }
}

// every node below `id`, in tree order
function descendants(byId, id) {
  const out = []
  function walk(n) {
    for (const c of n.children) {
      out.push(c)
      walk(c)
    }
  }
  if (byId[id]) walk(byId[id])
  return out
}

// the labels of a node's categories, from just below `fromId`'s root: "Configure › Display"
function origin(byId, n) {
  const out = []
  let p = byId[n.parent]
  while (p && p.id !== "") {
    out.unshift(p.label)
    p = byId[p.parent]
  }
  return out.join(" › ")
}

// the search at level `levelId` (it and below): { commands: [hit], apps: [hit] }, best
// first, ties in tree order. A hit: { node, score, ranges, subtitle, subtitleRanges }.
// subtitle: an action's or category's origin ("" when it sits right in this submenu); an
// app's matched generic name or keyword (else its generic name).
function search(byId, levelId, query) {
  const commands = []
  const apps = []
  descendants(byId, levelId).forEach((n, order) => {
    const from = origin(byId, n)
    const isApp = n.kind === "app"
    const extra = isApp ? [n.genericName].concat(n.keywords) : (n.keywords || [])
    // an app's category ("Apps") doesn't count: "apps firefox" is not a thing to find
    const m = matchNode(n.label, extra, isApp ? "" : from, query)
    if (!m) return
    let subtitle = ""
    let subtitleRanges = []
    if (isApp) {
      subtitle = m.extra >= 0 ? extra[m.extra] : n.genericName
      subtitleRanges = m.extra >= 0 ? m.extraRanges : []
    } else if (levelId === "" || n.parent !== levelId) {
      subtitle = from
    }
    (isApp ? apps : commands).push({ node: n, score: m.score, order: order, ranges: m.ranges,
                                     subtitle: subtitle, subtitleRanges: subtitleRanges })
  })
  const best = (a, b) => b.score - a.score || a.order - b.order
  commands.sort(best)
  apps.sort(best)
  return { commands: commands, apps: apps }
}

// items of a list (an extension's, a pushed one) against the query, as view.js entries.
// strict: only the ones that match (the menu filters); else all stay, in their order (the
// backend filtered), and what matches is underlined
function entries(items, query, strict) {
  const out = []
  for (const it of items) {
    const m = matchNode(it.title, [it.subtitle].concat(it.keywords || []), "", query)
    if (!m && strict && words(query).length > 0) continue
    out.push({ item: it, subtitle: it.subtitle, ranges: m ? m.ranges : [],
               subtitleRanges: m && m.extra === 0 ? m.extraRanges : [] })
  }
  return out
}
