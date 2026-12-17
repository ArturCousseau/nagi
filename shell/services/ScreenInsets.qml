pragma Singleton
import QtQuick
import Quickshell

// Room taken at the bottom of a screen by something that floats over the windows without
// an exclusive zone (the dock while it shows with autohide on). Things that float too (the
// OSD) stay above it. Nobody knows who set it: the dock writes, the OSD reads, neither
// knows the other.
//   setBottom(owner, screenName, px)   0 = nothing
//   bottom(screenName)                 the largest of the owners' (0 for none)
// `bottoms` (screenName → px) changes when one does, for bindings.
Singleton {
  id: root

  // owner → { screenName: px }
  property var _byOwner: ({})
  property var bottoms: ({})

  // The dock's resting height (card + margin), shown or not, with or without a zone, on any
  // monitor: the OSD sits this far above the bottom edge of every screen, so it never moves.
  property real rest: 0
  function setRest(px) {
    const v = Math.max(0, Number(px) || 0)
    if (root.rest !== v) root.rest = v
  }

  function setBottom(owner, screenName, px) {
    const o = Object.assign({}, root._byOwner)
    const m = Object.assign({}, o[owner] || {})
    const v = Math.max(0, Number(px) || 0)
    if ((m[screenName] || 0) === v) return
    if (v > 0) m[screenName] = v
    else delete m[screenName]
    o[owner] = m
    root._byOwner = o
    const b = {}
    for (const k in o)
      for (const s in o[k]) b[s] = Math.max(b[s] || 0, o[k][s])
    root.bottoms = b
  }

  function bottom(screenName) {
    return root.bottoms[screenName] || 0
  }
}
