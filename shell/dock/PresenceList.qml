import QtQuick
import qs
import "js/presence.js" as Presence

// One dock section's entries as the row shows them: `source` (a DockState list) plus the
// entries that just left it, kept as ghosts (`leaving: true`) for motion.dockItem while
// they shrink out; entering entries carry the time they came in (`presenceAt`). Logic in
// js/presence.js. Nothing animates for the first second (the dock filling up at start)
// nor with motion.enabled false. Not drawn.
Item {
  id: root
  visible: false

  property var source: []
  readonly property int duration: Theme.motion.enabled ? Theme.motion.dockItem : 0
  property var shown: []
  property var _state: null

  // while an item is dragged the row stays as it was (the dragged delegate must live);
  // afterwards it takes the source as it is, with nothing animating
  readonly property bool frozen: DockState.drag !== null
  onFrozenChanged: {
    if (frozen) return
    root._state = null
    root._update()
    if (root._state) root._state.since = 0
  }

  onSourceChanged: if (!frozen) root._update()
  Component.onCompleted: root._update()

  function _update() {
    const r = Presence.update(root._state, root.source, Date.now(), root.duration, 1000)
    root._state = r.state
    root.shown = r.shown
    if (r.next > 0) {
      purge.interval = r.next
      purge.restart()
    } else {
      purge.stop()
    }
  }

  // a ghost's exit or an entry's entrance ended: the list without it / at rest
  Timer {
    id: purge
    onTriggered: if (!root.frozen) root._update()
  }
}
