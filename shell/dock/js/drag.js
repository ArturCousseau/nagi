// Dragging a dock item (task 37a): where the pointer is → what dropping there does. Plain
// JS, no Qt globals, no imports (tests/dock/drag.test.mjs).
//
// All places are read in the row as it was when the drag began (nothing the drag moves
// feeds back): x in row coordinates, y from the card's top edge (negative above it).
//
// o: { section   "pinned" | "open" | "folder": the dragged item's
//      id        the dragged item
//      apps      [{ id, section ("pinned" | "open"), center, width }] left to right
//      folders   [{ id, center, width, trash }]
//      rowWidth, paddingX, gap, out (dock.dragOut) }
// plan(o, x, y) → { action: "move" | "pin" | "unpin" | "none",
//                   index   place among the OTHER items of the target section (pinned or
//                           folders), -1 when the item leaves
//                   over    "" | "out" | "trash" }

function isOut(o, x, y) {
  const left = -o.paddingX, right = o.rowWidth + o.paddingX
  return y < -o.out || x < left - o.out || x > right + o.out
}

function overTrash(o, x) {
  const t = o.folders.find(f => f.trash)
  return !!t && Math.abs(x - t.center) <= t.width / 2
}

function countBefore(list, x) {
  return list.filter(i => i.center < x).length
}

function plan(o, x, y) {
  const out = isOut(o, x, y)
  if (o.section === "folder") {
    const others = o.folders.filter(f => f.id !== o.id)
    const home = o.folders.findIndex(f => f.id === o.id)
    if (out) return { action: "none", index: home, over: "out" }
    const index = countBefore(others, x)
    return { action: index === home ? "none" : "move", index: index, over: "" }
  }
  const pinned = o.apps.filter(a => a.section === "pinned")
  const others = pinned.filter(a => a.id !== o.id)
  const trash = !out && overTrash(o, x)
  if (o.section === "pinned") {
    if (out || trash) return { action: "unpin", index: -1, over: trash ? "trash" : "out" }
    const home = pinned.findIndex(a => a.id === o.id)
    const index = countBefore(others, x)
    return { action: index === home ? "none" : "move", index: index, over: "" }
  }
  // an open app: pinned where it is dropped, once it is clearly among the pinned ones
  const last = pinned[pinned.length - 1]
  const edge = last ? last.center + last.width / 2 + o.gap / 2
                    : (o.apps.length > 0 ? o.apps[0].center - o.apps[0].width / 4 : 0)
  if (!out && !trash && x < edge) return { action: "pin", index: countBefore(pinned, x), over: "" }
  return { action: "none", index: -1, over: out ? "out" : "" }
}

// Where the others open a gap for the plan → { before, after }: the id of the item that
// gets the room on its left, else of the one that gets it on its right; "" none. An open
// app that goes nowhere keeps the gap at its own place.
function gap(o, p) {
  const list = o.section === "folder" ? o.folders : o.apps
  const others = list.filter(i => i.id !== o.id)
  let index = p.index
  if (p.action === "unpin") return { before: "", after: "" }
  if (index < 0) index = list.findIndex(i => i.id === o.id)
  if (others.length === 0 || index < 0) return { before: "", after: "" }
  if (index < others.length) return { before: others[index].id, after: "" }
  return { before: "", after: others[others.length - 1].id }
}

// the ids around place `index` among the others of the dragged item's target section:
// { before: the one it goes in front of or "", after: the one it follows or "" }
function neighbours(o, p) {
  const list = o.section === "folder" ? o.folders : o.apps.filter(a => a.section === "pinned")
  const others = list.filter(i => i.id !== o.id)
  return {
    before: p.index >= 0 && p.index < others.length ? others[p.index].id : "",
    after: p.index > 0 && p.index <= others.length ? others[p.index - 1].id : ""
  }
}
