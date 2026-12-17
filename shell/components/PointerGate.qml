import QtQuick

// Hover selection in a view that appears under the pointer (alt-tab, the overview): a
// resting pointer selects nothing. `moved` is true only once the pointer is somewhere else,
// in `frame`'s coordinates, than where it was last seen; the first sighting only records it.
QtObject {
  id: root

  property Item frame: null
  property var at: null

  function moved(item: Item, x: real, y: real): bool {
    const p = item.mapToItem(root.frame, x, y)
    const was = root.at
    if (was !== null && Math.abs(p.x - was.x) + Math.abs(p.y - was.y) < 1) return false
    root.at = p
    return was !== null
  }
}
