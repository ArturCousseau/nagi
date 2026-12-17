pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs

// Which applets go where. Reads <config>/bar.json (Settings.configDir(): $NAGI_CONFIG_DIR,
// else ~/.config/nagi), or default/nagi/bar.json from
// the repo when the user file is missing or invalid. Entries are an id ("clock") or an
// object with an id and settings ({ "id": "clock", "showLayout": false }).
//
// Watched: both bar.json files, the config folder, and both applet folders. Any change
// rebuilds the layout and bumps `generation`, which reloads every applet slot.
Singleton {
  id: root

  readonly property string userDir: Settings.configDir()
  readonly property string userBarPath: userDir + "/bar.json"
  readonly property string defaultBarPath: Quickshell.shellDir + "/../default/nagi/bar.json"
  readonly property string userAppletsDir: userDir + "/applets"
  readonly property string repoAppletsDir: Quickshell.shellDir + "/../applets"

  // { left: [{ id, settings, collapsible }], center: [...], right: [...] }
  property var layout: ({ left: [], center: [], right: [] })
  property string source: ""      // path of the bar.json in use
  property int generation: 0

  // file and folder events come in bursts (an atomic write = a new file + a rename);
  // they are folded into one reload, so the slots (and an open panel) rebuild once
  Timer {
    id: reloadDebounce
    interval: 150
    onTriggered: root.reload()
  }

  function reloadSoon() {
    reloadDebounce.restart()
  }

  // a reload must rebuild the slots even when the layout is the same (an applet folder
  // came or went): then `generation` goes up. When the layout changed, the new layout
  // alone rebuilds them: bumping both would rebuild twice.
  property bool _bumpPending: false

  function reload() {
    userBar.reload()
    defaultBar.reload()
    root._bumpPending = true
    Qt.callLater(root._rebuild)
  }

  // synchronous read of a small file ("" when missing)
  function readFile(path) {
    const view = Qt.createQmlObject('import Quickshell.Io; FileView { blockLoading: true; printErrors: false }', root)
    view.path = path
    const text = view.text()
    view.destroy()
    return text
  }

  // manifest of an applet: local first, then the repo's ({} when missing or invalid)
  function manifest(id) {
    for (const dir of [root.userAppletsDir, root.repoAppletsDir]) {
      const text = root.readFile(dir + "/" + id + "/manifest.json")
      if (text) {
        try { return JSON.parse(text) } catch (e) { return {} }
      }
    }
    return {}
  }

  function _parse(text) {
    const raw = JSON.parse(text)
    const out = { left: [], center: [], right: [] }
    for (const section of ["left", "center", "right"]) {
      const list = Array.isArray(raw[section]) ? raw[section] : []
      for (const entry of list) {
        let item = null
        if (typeof entry === "string") item = { id: entry, settings: {} }
        else if (entry && typeof entry.id === "string") {
          const settings = Object.assign({}, entry)
          delete settings.id
          item = { id: entry.id, settings: settings }
        }
        if (item) {
          // bar.json may override the manifest: { "id": "bluetooth", "collapsible": true }
          item.collapsible = typeof item.settings.collapsible === "boolean"
            ? item.settings.collapsible
            : root.manifest(item.id).collapsible === true
          out[section].push(item)
        }
      }
    }
    return out
  }

  function _rebuild() {
    const userText = userBar.loadedOk ? userBar.text() : ""
    if (userText !== "") {
      try {
        root._apply(root._parse(userText), root.userBarPath)
        return
      } catch (e) {
        console.warn("BarConfig: invalid " + root.userBarPath + " (" + e.message + "), using the default")
      }
    }
    try {
      root._apply(root._parse(defaultBar.text()), root.defaultBarPath)
    } catch (e) {
      console.warn("BarConfig: invalid " + root.defaultBarPath + ": " + e.message)
      root._apply({ left: [], center: [], right: [] }, "")
    }
  }

  function _apply(layout, source) {
    const bump = root._bumpPending
    root._bumpPending = false
    if (JSON.stringify(layout) === JSON.stringify(root.layout) && source === root.source) {
      if (bump) root.generation++
      return
    }
    if (source !== root.source) console.info("BarConfig: using " + source)
    root.source = source
    root.layout = layout
  }

  // blocking first read, then build
  Component.onCompleted: {
    userBar.text()
    defaultBar.text()
    root._rebuild()
  }

  FileView {
    id: userBar
    property bool loadedOk: false
    path: root.userBarPath
    blockLoading: true
    watchChanges: true
    printErrors: false
    onLoaded: { loadedOk = true; Qt.callLater(root._rebuild) }
    onLoadFailed: { loadedOk = false; Qt.callLater(root._rebuild) }
    onFileChanged: root.reloadSoon()
  }

  FileView {
    id: defaultBar
    path: root.defaultBarPath
    blockLoading: true
    watchChanges: true
    printErrors: false
    onLoaded: Qt.callLater(root._rebuild)
    onFileChanged: root.reloadSoon()
  }

  // Directory watches: a new/removed bar.json or applet folder. FileView can't watch a
  // file that doesn't exist yet, so the parent folders are watched too.
  component DirWatch: FileView {
    watchChanges: true
    printErrors: false
    onFileChanged: root.reloadSoon()
  }
  DirWatch { path: root.userDir }
  DirWatch { path: root.userAppletsDir }
  DirWatch { path: root.repoAppletsDir }
}
