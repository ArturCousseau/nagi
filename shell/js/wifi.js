// The Wi-Fi model the bar's panel and Settings › Network share (41c; the data is
// shell/services/Wifi.qml, 47a): which networks go in which section and in what order, from
// `nagi wifi list --json` and the network connected now. Plain JS, no Qt globals,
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

// whether the headline block is drawn: the radio is on and a network is connected (known at once,
// from the shell's live state); nothing connected: no block, the panel starts at "known"
function headlineShown(on, current) {
  return !!on && !!current
}

// ---- the live state and the last list (47a) ----

// The last `nagi wifi list` with the network connected NOW (`current`: { ssid, signal, security,
// known } or null). Only `current` says which one is active: a kept list may name one that dropped.
// The list's IP stays only on the network it was read for.
function merge(list, current, portal) {
  const out = (list || []).map(n => {
    if (!current || n.ssid !== current.ssid)
      return n.active ? Object.assign({}, n, { active: false, ip: null, portal: false }) : n
    return Object.assign({}, n, { active: true, inRange: true, signal: current.signal, portal: !!portal, ip: n.active ? n.ip : null })
  })
  if (current && !out.some(n => n.active))
    out.unshift({ ssid: current.ssid, signal: current.signal, security: current.security, known: current.known !== false,
      active: true, inRange: true, ip: null, portal: !!portal })
  return out
}

// the list after the connected network changed: no address is anyone's any more
function withoutAddress(list) {
  return (list || []).map(n => n.active ? Object.assign({}, n, { active: false, ip: null, portal: false }) : n)
}

// the live state out of the fake system's state.json (nested tests): { on, card, current, wired, portal }
function fakeLive(st) {
  const w = st.wifi
  const card = w.card !== false
  const on = card && !!w.radio && !(st.rfkill && st.rfkill.wlan)
  const n = on && w.active ? w.networks.find(n => n.ssid === w.active) : null
  return {
    on: on,
    card: card,
    current: n ? { ssid: n.ssid, signal: n.signal, security: n.security, known: w.saved.some(c => c.ssid === n.ssid) } : null,
    wired: !!(st.wired && st.wired.connected),
    portal: st.connectivity === "portal"
  }
}
