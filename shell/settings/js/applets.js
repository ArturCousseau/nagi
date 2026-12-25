// The Bar page's lists (BarView): the applets by the part of the bar they are in, in the order
// they show there, and what moving or switching one does. `list` is `nagi applet list --json`.
// Plain JS, no Qt globals, no imports (tests/settings/applets.test.mjs).

var PARTS = [{ id: "left", title: "Left" }, { id: "center", title: "Center" }, { id: "right", title: "Right" }]

// the applets the page lists: not the ones the bar draws by itself, not the template
function listed(list) {
  return list.filter(a => !a.fixed && !(a.id === "example" && a.source === "repo"))
}

// the applets one stands among in a part of the bar. The right part shows its collapsible applets
// first (left of ‹), so there those move among themselves
function runIn(a, section) {
  return section === "right" && a.collapsible ? "right ‹" : section
}

function runOf(a) {
  return !a.section ? "" : runIn(a, a.section)
}

var RUNS = ["left", "center", "right ‹", "right", ""]

// → [{ id, title, items }]: Left, Center, Right, then the extras (work in progress). The ones
// that are off are last, in the part they would go to. Each item is the applet with `lo` and
// `hi`: the indexes of the ones beside it on the bar, which it can take inside the group
function groups(list) {
  const all = listed(list)
  const order = items => {
    const out = items.map((a, i) => ({ a: a, i: i }))
    out.sort((x, y) => RUNS.indexOf(runOf(x.a)) - RUNS.indexOf(runOf(y.a)) || (x.a.position || 0) - (y.a.position || 0) || x.i - y.i)
    const sorted = out.map(x => x.a)
    return sorted.map((a, i) => {
      const run = runOf(a)
      let lo = i, hi = i
      if (run !== "") {
        while (lo > 0 && runOf(sorted[lo - 1]) === run) lo--
        while (hi < sorted.length - 1 && runOf(sorted[hi + 1]) === run) hi++
      }
      return Object.assign({}, a, { lo: lo, hi: hi })
    })
  }
  return PARTS.map(p => ({ id: p.id, title: p.title, items: order(all.filter(a => !a.wip && (a.section || a.defaultSection) === p.id)) }))
    .concat([{ id: "extras", title: "Extras", items: order(all.filter(a => a.wip)) }])
    .filter(g => g.items.length > 0)
}

// the position in its bar.json section (1 = first) that puts items[id] at the index `to` of
// its group: in front of the one that will follow it, else behind the one before. 0: it can't go there
function positionFor(items, id, to) {
  const a = items.find(x => x.id === id)
  if (!a || !a.section || to < a.lo || to > a.hi) return 0
  const rest = items.filter(x => x.id !== id)
  const without = x => x.position - (x.position > a.position ? 1 : 0)
  if (to < a.hi) return without(rest[to])
  return to > a.lo ? without(rest[to - 1]) + 1 : a.position
}

// The page as one list (47a), so an applet can go from a part to another: a head per part
// ({ id: "#left", head, title }), its applets, or, with none, a line that says so ({ empty }); the
// extras last, when there are any. `places`: the indexes an entry can take (its own among them; only
// that: it doesn't move); `moves[index]`: { section, position }, what `nagi applet move` takes for
// it. An applet on the bar goes anywhere in Left, Center and Right, in Right on its own side of
// the ‹. An extra stays in its list, among those beside it; one that is off stays put
function lines(list) {
  const gs = groups(list)
  const out = []
  for (const p of PARTS) {
    const g = gs.find(g => g.id === p.id)
    out.push({ id: "#" + p.id, head: true, title: p.title })
    if (g) out.push.apply(out, g.items)
    else out.push({ id: "#" + p.id + "-empty", empty: true })
  }
  const extras = gs.find(g => g.id === "extras")
  const start = out.length + 1
  if (extras) {
    out.push({ id: "#extras", head: true, title: extras.title })
    out.push.apply(out, extras.items)
  }
  return out.map((e, i) => {
    const moves = {}
    if (e.head || e.empty || !e.section) moves[i] = null
    else if (e.wip)
      for (let k = e.lo; k <= e.hi; k++) moves[start + k] = { section: e.section, position: positionFor(extras.items, e.id, k) }
    else for (const m of across(list, out, e)) moves[m.to] = { section: m.section, position: m.position }
    return Object.assign({}, e, { places: Object.keys(moves).map(Number), moves: moves })
  })
}

// where `a` can go in the three parts: [{ to (its index in `out` after the move), section, position }]
function across(list, out, a) {
  const rest = out.filter(e => e.id !== a.id)
  const without = x => x.position - (x.section === a.section && x.position > a.position ? 1 : 0)
  const found = []
  for (const p of PARTS) {
    const run = runIn(a, p.id)
    let at = rest.findIndex(e => e.id === "#" + p.id) + 1
    while (at < rest.length && rest[at].section && RUNS.indexOf(runOf(rest[at])) < RUNS.indexOf(run)) at++
    const beside = e => !!e && !!e.section && !e.wip && runOf(e) === run
    if (!beside(rest[at])) {
      // nobody on this side: the end of the part
      const last = list.reduce((n, x) => x.section === p.id && x.id !== a.id && x.position ? Math.max(n, without(x)) : n, 0)
      found.push({ to: at, section: p.id, position: last + 1 })
      continue
    }
    for (; beside(rest[at]); at++) found.push({ to: at, section: p.id, position: without(rest[at]) })
    found.push({ to: at, section: p.id, position: without(rest[at - 1]) + 1 })
  }
  return found
}

// the list as it will be after `nagi applet move <id> <section> <position>`
function moved(list, id, section, position) {
  const a = list.find(x => x.id === id)
  if (!a || !a.section) return list
  return list.map(x => {
    if (x.id === id) return Object.assign({}, x, { section: section, position: position })
    if (!x.position) return x
    let p = x.position
    if (x.section === a.section && p > a.position) p--
    if (x.section === section && p >= position) p++
    return p === x.position ? x : Object.assign({}, x, { position: p })
  })
}

// the list as it will be after `nagi applet disable <id>` / `enable <id> <its default section>`
function toggled(list, id) {
  const a = list.find(x => x.id === id)
  if (!a) return list
  if (a.section)
    return list.map(x => x.id === id ? Object.assign({}, x, { section: null, position: null })
      : x.section === a.section && x.position > a.position ? Object.assign({}, x, { position: x.position - 1 }) : x)
  const last = list.reduce((n, x) => x.section === a.defaultSection && x.position ? Math.max(n, x.position) : n, 0)
  return list.map(x => x.id === id ? Object.assign({}, x, { section: a.defaultSection, position: last + 1 }) : x)
}

// why it doesn't load ("" when it does), and the line under its name
function trouble(a) {
  return a.status === "requires" || a.status === "error" ? a.detail : ""
}

function detail(a) {
  return trouble(a) || [a.description, a.wip ? "work in progress" : ""].filter(s => s).join(" · ")
}
