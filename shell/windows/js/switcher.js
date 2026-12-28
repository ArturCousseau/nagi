// The keys of alt-tab and the overview, as default/hypr/switcher.lua tells them on Hyprland's
// socket: "nagi-switch,<alttab|overview>,<action>[,<argument>]". Pure (no Qt globals, no
// imports; tests/windows/).

// → { view, action, arg } or null when it isn't one
function parse(data) {
  const p = String(data || "").split(",")
  if (p[0] !== "nagi-switch" || (p[1] !== "alttab" && p[1] !== "overview") || !p[2]) return null
  return { view: p[1], action: p[2], arg: p.slice(3).join(",") }
}

// The next target of the strip's real workspaces (the "new" one never), wrapping.
// strip: js/workspaces.js strip(); from: a target; back: the other way → a target ("" none)
function advance(strip, from, back) {
  const list = (strip || []).filter(w => !w.isNew).map(w => w.target)
  if (list.length === 0) return ""
  const at = list.indexOf(from)
  if (at < 0) return back ? list[list.length - 1] : list[0]
  return list[(at + (back ? list.length - 1 : 1)) % list.length]
}
