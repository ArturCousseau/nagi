// The Wi-Fi model the bar's panel and Settings › Network share (41c): which networks go in
// which section and in what order, from `nagi wifi list --json`. Plain JS, no Qt globals,
// no imports (tests/shell/wifi.test.mjs).

// out-of-range saved networks shown before "Show all (N)"
var AWAY_SHOWN = 5

function byName(a, b) {
  return String(a).localeCompare(String(b))
}

function inRange(n) {
  return n.inRange !== false
}

// A saved network that is not in reach (nothing to click; the × stays).
function isAway(n) {
  return !inRange(n)
}

// { known, available, away }
//   known:     the active one, the saved ones in range by signal, then the saved ones out of
//              range by name: the first AWAY_SHOWN, or all of them when `showAll`
//   available: the rest in range, by signal (at most `max` when max > 0)
//   away:      how many saved ones are out of range in all ("Show all (N)" when N > AWAY_SHOWN)
// opts: { showAll, max }
function sections(list, opts) {
  const o = opts || {}
  const all = list || []
  const bySignal = (a, b) => (b.signal - a.signal) || byName(a.ssid, b.ssid)
  const known = all.filter(n => n.known || n.active)
  const near = known.filter(inRange)
  const away = known.filter(isAway).sort((a, b) => byName(a.ssid, b.ssid))
  const available = all.filter(n => !n.known && !n.active && inRange(n)).sort(bySignal)
  return {
    known: near.filter(n => n.active)
      .concat(near.filter(n => !n.active).sort(bySignal))
      .concat(o.showAll ? away : away.slice(0, AWAY_SHOWN)),
    available: o.max > 0 ? available.slice(0, o.max) : available,
    away: away.length
  }
}

// the "Show all (N)" line: its text, or "" when nothing is hidden (or already shown)
function showAllText(s, showAll) {
  return !showAll && s.away > AWAY_SHOWN ? "Show all (" + s.away + ")" : ""
}

// ---- layout.connection headline (44c): the connected network on top, out of the list ----

// the connected network of `list` (the first active one), or null. Same data as the list: the
// headline only moves it
function activeNetwork(list) {
  return (list || []).find(n => n.active) || null
}

// whether the headline block is drawn (44c2): only once the first list arrived (the radio answer
// comes first: "on" with no list yet used to draw an empty "Not connected" while searching) and
// only with a connected network; nothing connected: no block, the panel starts at "known"
function headlineShown(loaded, on, current) {
  return !!loaded && !!on && !!current
}
