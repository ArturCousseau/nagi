pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "../js/merge.js" as Merge
import "js/folders.js" as Folders
import "js/autohide.js" as Autohide
import "js/magnify.js" as Magnify

// The dock's behaviour (design is in the theme: dock.*). Reads default/nagi/dock.json from
// the repo, then <config>/dock.json on top of it with Merge.deepMerge, as Settings does:
// objects merge key by key, arrays and plain values replace (a user `pinned` is the whole
// list). <config> is Settings.configDir() ($NAGI_CONFIG_DIR, else ~/.config/nagi).
// Live: both files and the config folder are watched; `reload()` (`nagi dock reload`)
// reads them again now. Never written here: `nagi dock pin|unpin|move` writes the user
// file (copying the default first, as `nagi applet` does with bar.json).
//   monitor    output name the dock lives on; "" (or not connected) = the main display
//              (services/MainDisplay). Windows of every monitor show on it
//   pinned     desktop entry ids, in order
//   folders    [{ path, sort, view }] at the end of the dock: "~/…", an absolute path or
//              "trash"; sort name|kind|modified|size (modified), view grid|list (grid; the
//              trash: list). Entries without a path are dropped (a warning)
//   minimized  show the minimized windows' section (true); off: no section, minimizing
//              still works (services/Windows.qml)
//   restoreTo  where a restored window goes: "origin" (its workspace, going there) or
//              "current" (the workspace you're on)
//   minimizeAnimation  fade | none (fade): a minimized window fades out before it is
//              parked, a restored one is animated in by Hyprland; none: neither
//              (services/Windows.qml)
//   autohide   off | always | smart (smart): off = always shown, with an exclusive zone;
//              always = hidden until the pointer touches the bottom edge; smart = shown
//              while no window touches its place, else as always (js/autohide.js).
//              Written by `nagi dock autohide`
//   magnify    the wave (false): the item under the pointer grows to magnifyScale, its
//              neighbours less (js/magnify.js). Written by `nagi dock magnify`
//   magnifyScale  how big the item under the pointer gets, 1–3 (missing: the theme's
//              dock.magnifyScale)
// A value of the wrong type: a warning and the built-in default below. Invalid JSON in the
// user file: a warning, the repo's defaults.
Singleton {
  id: root

  readonly property string defaultPath: Quickshell.shellDir + "/../default/nagi/dock.json"
  readonly property string userDir: Settings.configDir()
  readonly property string userPath: userDir + "/dock.json"

  property var values: ({})

  readonly property string monitor: typeof values.monitor === "string" ? values.monitor : ""
  readonly property var pinned: Array.isArray(values.pinned) ? values.pinned.filter(p => typeof p === "string") : []
  // as written (for `nagi dock pin-folder`, which edits this list)
  readonly property var foldersRaw: Array.isArray(values.folders) ? values.folders : []
  readonly property var folders: foldersRaw.map(f => Folders.normalize(f)).filter(f => f !== null)
  readonly property bool minimized: typeof values.minimized === "boolean" ? values.minimized : true
  readonly property string restoreTo: values.restoreTo === "current" ? "current" : "origin"
  readonly property string minimizeAnimation: values.minimizeAnimation === "none" ? "none" : "fade"
  readonly property string autohide: Autohide.normalizeMode(values.autohide).mode
  readonly property bool magnify: Magnify.normalizeOn(values.magnify).on
  readonly property real magnifyScale: Magnify.normalizeScale(values.magnifyScale, Theme.dock.magnifyScale).scale

  Component.onCompleted: _merge()

  // `nagi dock reload`: read both files again now
  function reload() {
    defaults.reload()
    userFile.reload()
    Qt.callLater(root._merge)
  }

  // one warning per broken text, not one per reload
  property var _warnedText: ({})
  function _parse(view, path, what) {
    const text = view.text()
    return Merge.parseObject(text, m => {
      if (root._warnedText[path] === text) return
      root._warnedText[path] = text
      console.warn("DockConfig: invalid JSON in " + path + ": " + m + " (" + what + ")")
    })
  }

  function _merge() {
    const base = root._parse(defaults, root.defaultPath, "no dock settings")
    const user = root._parse(userFile, root.userPath, "ignored: the defaults")
    const v = Merge.deepMerge(base, user)
    if ("monitor" in v && typeof v.monitor !== "string") console.warn("DockConfig: monitor is not a string (using the main display)")
    if ("pinned" in v && !Array.isArray(v.pinned)) console.warn("DockConfig: pinned is not a list (no pinned apps)")
    if ("folders" in v && !Array.isArray(v.folders)) console.warn("DockConfig: folders is not a list (no folders)")
    else if (Array.isArray(v.folders) && v.folders.some(f => Folders.normalize(f) === null)) console.warn("DockConfig: a folder without a path (left out)")
    if ("minimized" in v && typeof v.minimized !== "boolean") console.warn("DockConfig: minimized is not true or false (showing the section)")
    if ("restoreTo" in v && v.restoreTo !== "origin" && v.restoreTo !== "current") console.warn("DockConfig: restoreTo is not \"origin\" or \"current\" (using origin)")
    if ("minimizeAnimation" in v && v.minimizeAnimation !== "fade" && v.minimizeAnimation !== "none") console.warn("DockConfig: minimizeAnimation is not \"fade\" or \"none\" (using fade)")
    const ah = Autohide.normalizeMode(v.autohide)
    if (ah.error) console.warn("DockConfig: " + ah.error + " (using " + ah.mode + ")")
    const mg = Magnify.normalizeOn(v.magnify)
    if (mg.error) console.warn("DockConfig: " + mg.error + " (off)")
    const ms = Magnify.normalizeScale(v.magnifyScale, Theme.dock.magnifyScale)
    if (ms.error) console.warn("DockConfig: " + ms.error + " (using the theme's " + ms.scale + ")")
    if (JSON.stringify(v) !== JSON.stringify(root.values)) root.values = v
  }

  Timer {
    id: debounce
    interval: 150
    onTriggered: root.reload()
  }

  FileView {
    id: defaults
    path: root.defaultPath
    blockLoading: true
    watchChanges: true
    printErrors: false
    onLoaded: Qt.callLater(root._merge)
    onLoadFailed: error => {
      console.warn("DockConfig: can't read " + root.defaultPath + " (" + FileViewError.toString(error) + ")")
      Qt.callLater(root._merge)
    }
    onFileChanged: debounce.restart()
  }

  // missing is fine (the defaults alone)
  FileView {
    id: userFile
    path: root.userPath
    blockLoading: true
    watchChanges: true
    printErrors: false
    onLoaded: Qt.callLater(root._merge)
    onLoadFailed: Qt.callLater(root._merge)
    onFileChanged: debounce.restart()
  }

  // the user file may not exist yet: watch its folder to see it appear
  FileView {
    path: root.userDir
    watchChanges: true
    printErrors: false
    onFileChanged: debounce.restart()
  }
}
