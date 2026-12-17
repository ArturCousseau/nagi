// Dock items coming in and going out, pure: which items of a section are entering, which
// are leaving (kept in the row as "ghosts" until their exit ends), and where each one is in
// its animation. Plain JS with no Qt globals: shell/dock/PresenceList.qml keeps the state;
// tests/dock/presence.test.mjs runs it in Node.
//
// The dock's Repeaters take JS arrays, so every change of a list makes all its delegates
// again: an animation can't live in a delegate. Instead each id has a time (when it came
// in, or when it went), and a delegate made at any moment starts from where that time puts
// it (phase) and runs the rest.
//
// An entry: any object with an `id`. Shown entries are copies with two more fields:
//   leaving     true for a ghost (no longer in the source; drawn shrinking, takes no input)
//   presenceAt  ms when it came in (entering) or went (leaving); 0 = at rest

// state: null (nothing yet) or { ids, enteredAt: { id: ms }, ghosts: [{ entry, index, at }],
//   shown, since }
// entries: the section's source list now; now: ms; ms: the animation's length (0 = none);
// settle: ms after the first update during which nothing animates (the dock filling up at
// start). Returns { state, shown, next }: next = ms until the next change of `shown` with
// no new source (a ghost to drop, an entry to set at rest), 0 = none.
function update(state, entries, now, ms, settle) {
  const list = toArray(entries)
  const ids = list.map(e => e.id)
  const since = state ? state.since : now
  const quiet = !state || !(ms > 0) || now - since < (settle || 0)
  const prevIds = state ? state.ids : []
  const prevShown = state ? state.shown : []
  const enteredAt = {}
  const ghosts = []

  if (!quiet) {
    const present = {}
    for (const id of ids) present[id] = true
    const before = {}
    for (const id of prevIds) before[id] = true
    // still entering, and new ones
    for (const id of ids) {
      const at = state.enteredAt[id]
      if (at !== undefined && now - at < ms) enteredAt[id] = at
      else if (!before[id]) enteredAt[id] = now
    }
    // ghosts still leaving (not back in the source), and the entries that just went
    for (const g of state.ghosts) {
      if (!present[g.entry.id] && now - g.at < ms) ghosts.push(g)
    }
    for (let i = 0; i < prevShown.length; i++) {
      const e = prevShown[i]
      if (e.leaving || present[e.id]) continue
      ghosts.push({ entry: strip(e), index: i, at: now })
    }
  }

  // the source, with the ghosts back at their places (an index into the shown list,
  // clamped to its end)
  const shown = list.map(e => Object.assign({}, e, {
    leaving: false,
    presenceAt: enteredAt[e.id] !== undefined ? enteredAt[e.id] : 0
  }))
  const order = ghosts.slice().sort((a, b) => a.index - b.index)
  for (const g of order) {
    shown.splice(Math.min(g.index, shown.length), 0, Object.assign({}, g.entry, { leaving: true, presenceAt: g.at }))
  }

  let next = 0
  const ends = Object.keys(enteredAt).map(id => enteredAt[id] + ms - now)
    .concat(ghosts.map(g => g.at + ms - now))
  for (const t of ends) if (t > 0 && (next === 0 || t < next)) next = t
  if (ends.length > 0 && next === 0) next = 1

  return {
    state: { ids: ids, enteredAt: enteredAt, ghosts: ghosts, shown: shown, since: since },
    shown: shown,
    next: Math.ceil(next)
  }
}

// where a shown entry is in its animation at `now`: { from, to, ms } for the presence value
// (0 = gone, 1 = at rest) and the time left. At rest: from = to = 1, ms 0.
function phase(entry, now, ms) {
  if (!entry || !entry.presenceAt || !(ms > 0)) return { from: entry && entry.leaving ? 0 : 1, to: entry && entry.leaving ? 0 : 1, ms: 0 }
  const f = Math.max(0, Math.min(1, (now - entry.presenceAt) / ms))
  const left = Math.round(ms * (1 - f))
  if (entry.leaving) return { from: 1 - f, to: 0, ms: left }
  return { from: f, to: 1, ms: left }
}

function strip(e) {
  const out = Object.assign({}, e)
  delete out.leaving
  delete out.presenceAt
  return out
}

// a JS array from an array or a Qt list (anything with a length); else []
function toArray(list) {
  if (Array.isArray(list)) return list
  if (!list || typeof list !== "object" || typeof list.length !== "number") return []
  const out = []
  for (let i = 0; i < list.length; i++) out.push(list[i])
  return out
}
