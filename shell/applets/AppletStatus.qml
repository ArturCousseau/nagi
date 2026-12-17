pragma Singleton
import QtQuick
import Quickshell

// Last known state of each applet, for `nagi applet list` (IPC appletStatus).
// status: loaded | error | requires | missing | backend-dead | loading
Singleton {
  id: root

  property var entries: ({})

  function set(id, section, status, detail, dir, owner) {
    const next = Object.assign({}, root.entries)
    next[id] = { id: id, section: section, status: status, detail: detail || "", dir: dir || "", owner: owner }
    root.entries = next
  }

  // called when a slot goes away; only the slot that wrote the entry removes it
  function remove(id, owner) {
    if (!root.entries[id] || root.entries[id].owner !== owner) return
    const next = Object.assign({}, root.entries)
    delete next[id]
    root.entries = next
  }

  function clear() {
    root.entries = {}
  }

  function json() {
    return JSON.stringify(Object.values(root.entries).map(e => ({ id: e.id, section: e.section, status: e.status, detail: e.detail, dir: e.dir })))
  }
}
