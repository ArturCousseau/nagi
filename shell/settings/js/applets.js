// The Bar page's lists (BarView): the applets by the part of the bar they are in, in the order
// they show there, and what moving or switching one does. `list` is `nagi applet list --json`.
// Plain JS, no Qt globals, no imports (tests/settings/applets.test.mjs).

var PARTS = [{ id: "left", title: "Left" }, { id: "center", title: "Center" }, { id: "right", title: "Right" }]

// the applets the page lists: not the ones the bar draws by itself, not the template
function listed(list) {
  return list.filter(a => !a.fixed && !(a.id === "example" && a.source === "repo"))
}

// where an applet can be moved by the page: among the ones beside it on the bar. The right
// part shows its collapsible applets first (left of ‹), so those move among themselves
function runOf(a) {
  return !a.section ? "" : a.section === "right" && a.collapsible ? "right ‹" : a.section
}

var RUNS = ["left", "center", "right ‹", "right", ""]

// → [{ id, title, items }]: Left, Center, Right, then the extras (work in progress). The ones
// that are off are last, in the part they would go to. Each item is the applet with `lo` and
// `hi`: the places (indexes in items) it can take; the same one: it doesn't move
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

// the list as it will be after `nagi applet move <id> <its section> <position>`
function moved(list, id, position) {
  const a = list.find(x => x.id === id)
  if (!a || !a.section) return list
  return list.map(x => {
    if (x.id === id) return Object.assign({}, x, { position: position })
    if (x.section !== a.section || !x.position) return x
    const p = x.position - (x.position > a.position ? 1 : 0)
    return Object.assign({}, x, { position: p >= position ? p + 1 : p })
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
