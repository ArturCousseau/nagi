pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Qt.labs.folderlistmodel
import qs
import qs.services
import qs.dialogs
import "js/model.js" as Model
import "js/marks.js" as Marks
import "js/pins.js" as Pins
import "js/badges.js" as Badges
import "js/folders.js" as Folders
import "js/autohide.js" as Autohide
import "js/fit.js" as Fit
import "js/trash.js" as Trash

// What the dock shows and does. Entries: the pinned apps (DockConfig.pinned), then the
// apps with windows that aren't pinned, from Hyprland.toplevels (every monitor) and
// DesktopEntries. The logic is in js/model.js and js/marks.js (pure, tested in Node);
// this file only turns Quickshell objects into plain data and runs the actions.
//
// Each entry for the views: { id, pinned, name, icon (url), mark (none|one|two|focus),
//   dashes, badge (count), windows: [{ address, title, focused, minimized, workspace (its
//   label, "" unknown) }] }
// Overflow (task 37a, js/fit.js): the card never passes the screen. `fit` is the icons'
// size and how many entries go into "⋯": `shownPinned`, `shownOpen` (with the "⋯" entry
// { id "overflow", overflow: true } at its end) and `shownMinimized` are what the row
// draws, `hidden` what its popup lists (DockOverflow).
// Drag (DockDrag writes `drag`, `dragPoint`; drop() runs the command).
// A pin with no desktop entry and no window is left out (one warning per id).
// A minimized window (services/Windows.qml) stays in its app's entry: the app counts as open
// (its dashes), never as focused; a left click on an app whose windows are all minimized
// restores the newest one.
// Minimized windows also get tiles of their own, oldest first, after the open apps
// (dock.json `minimized`: false hides them):
//   { id "min:<address>", minimized: true, address, appId, name (the app's), title, icon,
//     pinned false, mark "none", badge 0, windows [] }
//
// Badges (js/badges.js): the unread notifications (Notifications.entries) of each app that
// came after its last clear. An app is cleared when it takes focus and again when it loses
// it (what came while it had focus was seen); opening the bell's panel marks everything
// read, which clears every badge. Clears live in memory: after a shell restart, the unread
// history counts again. Do not disturb changes nothing here (the badge stays).
//
// Actions (also the `nagi` IpcHandler's dock* functions; "" on success, else an error):
//   activate(id)       left click: focus the app's last used window; already focused: the
//                      next of its windows; none: launch it (`nagi app launch`)
//   newWindow(id)      middle click, the menu's "New window": `nagi app launch` again
//   focusWindow(addr)  the menu's window rows (a minimized one: restoreWindow)
//   restoreWindow(addr) a minimized tile's left click, a minimized window's menu row:
//                      Windows.restore (dock.json restoreTo)
//   closeWindow(addr)  a minimized tile's middle click: a close request (graceful)
//   closeAll(id)       the menu's "Close all": a close request to each window of the app
//                      (graceful: the app may ask about unsaved work)
//   togglePin(id)      the menu's "Pin to dock" / "Unpin from dock": `nagi dock pin|unpin`
//                      (bin/nagi writes the user's dock.json; DockConfig sees the change)
//   pinCommand(op, id, position)  `nagi dock pin|unpin|move`: the new list as JSON, for
//                      bin/nagi to write (js/pins.js apply)
// Folders (DockConfig.folders): tiles at the end, id "folder:<expanded path>" ("folder:trash"):
//   { id, folder: true, trash, path (as written), dir (expanded; the trash: its files/),
//     name, icon, sort, view, pinned, mark "none", badge 0, windows [] }
// The trash is the home one ($NAGI_TRASH_DIR in tests, else ${XDG_DATA_HOME:-~/.local/share}
// /Trash) and the ones of the mounted disks, read by TrashScan (`nagi trash watch`);
// its icon is user-trash-full while any of them has something. Downloads (a folder named Downloads):
// folder-download; others: folder. Opening files and folders goes through `nagi open`,
// pin/unpin/sort/view through `nagi dock pin-folder|unpin-folder` (bin/nagi writes).
//
// Popups: `hoveredId` (the app under the pointer), `tooltipId` (whose tooltip shows) and
// `menuId` (whose menu is open), "" for none. Set by DockItem (hover, right click), Dock.qml
// (the tooltip's delay) and the debug IPC (tests).
Singleton {
  // autohide (Dock.qml writes these; `nagi dock list --json` and `nagi dock autohide` read
  // them): the card is shown now; a window touches its place (smart)
  property bool autohideShown: true
  property bool autohideOverlap: false
  // magnification (Dock.qml writes these; `nagi dock magnify` reads them): how much of the
  // wave shows, 0..1; the pointer is in the dock's input region; the wave follows it
  property real magnifyPresence: 0
  property bool magnifyHovered: false
  property bool magnifyTracking: false
  // `nagi dock minimize-animation [fade|none]` (IPC dockMinimizeAnimation): "" → JSON
  // { mode }; fade / none → JSON { mode } with the value to write (bin/nagi writes the user's
  // dock.json)
  function minimizeAnimationCommand(mode) {
    if (!mode) return JSON.stringify({ mode: DockConfig.minimizeAnimation })
    if (mode === "fade" || mode === "none") return JSON.stringify({ mode: mode })
    return "error: minimize-animation is fade or none, not '" + mode + "'"
  }

  // tests (`dockDebugMagnify`): the wave held on one item without a mouse ("" = none)
  property string debugMagnifyId: ""

  id: root

  property var _warned: ({})
  // app id → ms of its last badge clear
  property var _clearedAt: ({})

  readonly property string nagiBin: Quickshell.shellDir + "/../bin/nagi"

  // the app under the pointer (DockItem); Dock.qml turns it into tooltipId after the delay
  property string hoveredId: ""
  property string tooltipId: ""
  property string menuId: ""
  // the folder whose popover is open ("" = none; "overflow": the "⋯" item's)
  property string folderId: ""

  // ------------------------------------------------------------ drag
  // DockDrag (set by Dock.qml) and what it writes: null, or { id, section, action, over,
  // space, before, after, collapsed, dropped }; the pointer in the dock window
  property var dragger: null
  property var drag: null
  property bool dragAnimate: false
  property point dragPoint: Qt.point(0, 0)

  // ------------------------------------------------------------ overflow
  // the width the card's items may take (Dock.qml, from its screen)
  property real rowAvailable: 0
  // the card's width now, the wave included (Dock.qml; `nagi dock list --json`)
  property real cardWidth: 0
  readonly property var fit: Fit.fit(
    { pinned: pinnedEntries.length, open: openEntries.length, minimized: minimizedEntries.length, folders: folderEntries.length },
    { available: rowAvailable, size: Theme.dock.iconSize, minSize: Theme.dock.minIconSize, gap: Theme.dock.gap,
      dividerGap: Theme.dock.dividerGap, dividerWidth: Theme.dock.dividerWidth, thumbWidth: Theme.dock.thumbWidth,
      magnify: DockConfig.magnify, peak: DockConfig.magnifyScale, range: Theme.dock.magnifyRange })
  readonly property var hidden: !fit.overflow ? [] : pinnedEntries.slice(pinnedEntries.length - fit.hidden.pinned)
    .concat(openEntries.slice(openEntries.length - fit.hidden.open)).concat(minimizedEntries.slice(0, fit.hidden.minimized))
  readonly property var overflowEntry: ({
    id: "overflow", overflow: true, pinned: false, icon: "", windows: [], dashes: 0,
    name: hidden.length + " more",
    badge: hidden.reduce((n, e) => n + e.badge, 0),
    mark: hidden.some(e => e.mark === "focus") ? "focus" : "none"
  })
  readonly property var shownPinned: pinnedEntries.slice(0, pinnedEntries.length - fit.hidden.pinned)
  readonly property var shownOpen: openEntries.slice(0, openEntries.length - fit.hidden.open).concat(fit.overflow ? [overflowEntry] : [])
  readonly property var shownMinimized: minimizedEntries.slice(fit.hidden.minimized)
  onHiddenChanged: if (hidden.length === 0 && folderId === "overflow") folderId = ""

  function isHidden(id) {
    return root.hidden.some(e => e.id === id)
  }

  readonly property string home: Quickshell.env("HOME")
  readonly property string trashDir: Quickshell.env("NAGI_TRASH_DIR")
    || (Quickshell.env("XDG_DATA_HOME") || root.home + "/.local/share") + "/Trash"
  // the freedesktop thumbnail cache ($NAGI_THUMBNAIL_DIR for tests)
  readonly property string thumbnailDir: Quickshell.env("NAGI_THUMBNAIL_DIR")
    || (Quickshell.env("XDG_CACHE_HOME") || root.home + "/.cache") + "/thumbnails"
  readonly property int trashCount: trashScan.data.total
  // [{ id ("home" or the mount point), name, count, dirs, items }], the home one first
  readonly property var trashLocations: trashScan.data.locations
  readonly property var trashItems: trashLocations.reduce((all, l) => all.concat(l.items.map(i =>
    Object.assign({ disk: l.id === "home" ? "" : l.name }, i))), [])
  TrashScan {
    id: trashScan
    nagi: root.nagiBin
  }

  readonly property var folderEntries: DockConfig.folders.map(f => {
    const dir = Folders.expand(f.path, root.home)
    const trash = dir === "trash"
    return {
      id: "folder:" + dir,
      folder: true,
      trash: trash,
      path: f.path,
      dir: trash ? root.trashDir + "/files" : dir,
      name: Folders.baseName(dir),
      icon: root.placeIcon(trash ? (root.trashCount > 0 ? "user-trash-full" : "user-trash")
                                 : Folders.baseName(dir) === "Downloads" ? "folder-download" : "folder"),
      sort: f.sort,
      view: f.view,
      pinned: true,
      mark: "none",
      dashes: 0,
      badge: 0,
      windows: []
    }
  })

  readonly property var activeAddress: Windows.activeAddress

  // where a restore goes: dock.json, for the shared service
  Binding {
    target: Windows
    property: "restoreTo"
    value: DockConfig.restoreTo
  }
  Binding {
    target: Windows
    property: "minimizeAnimation"
    value: DockConfig.minimizeAnimation
  }

  // plain windows for the model
  readonly property var windows: {
    const out = []
    for (const w of Windows.windows) {
      const entry = w.appId ? DesktopEntries.heuristicLookup(w.appId) : null
      const origin = Windows.origins[w.address]
      out.push({
        address: w.address,
        appId: w.appId,
        desktopId: entry ? entry.id : "",
        title: w.title,
        workspace: root._workspaceLabel(w, origin),
        focused: w.address !== "" && w.address === root.activeAddress,
        focusedAt: w.focusedAt,
        minimized: w.minimized,
        minimizedAt: origin ? origin.at : 0
      })
    }
    return out
  }

  readonly property var model: {
    DesktopEntries.applications.values.length  // re-run when the entry list changes
    const m = Model.buildEntries(DockConfig.pinned, root.windows)
    m.pinned = m.pinned.filter(e => e.windows.length > 0 || root._entryFor(e) !== null || root._warnMissing(e.id))
    return m
  }

  // the app that has the focused window, or ""
  // Set by a handler, not a binding: during a live reload the old generation's context is
  // invalid but DesktopEntries / Hyprland still change model there, and a typed binding
  // re-run gives undefined ("Unable to assign [undefined]"); a handler there doesn't run.
  property string focusedId: ""
  function _updateFocusedId() {
    const e = Model.allEntries(root.model).find(x => x.windows.some(w => w.focused))
    root.focusedId = e ? e.id : ""
  }
  onModelChanged: root._updateFocusedId()
  Component.onCompleted: root._updateFocusedId()
  property string _lastFocusedId: ""
  onFocusedIdChanged: {
    const now = Date.now()
    const m = Object.assign({}, root._clearedAt)
    if (root._lastFocusedId) m[root._lastFocusedId] = now
    if (root.focusedId) m[root.focusedId] = now
    root._clearedAt = m
    root._lastFocusedId = root.focusedId
  }

  // app id → badge count (apps with none are left out)
  readonly property var badges: {
    const apps = Model.allEntries(root.model).map(e => ({
      id: e.id,
      name: root._nameOf(e),
      appIds: e.windows.reduce((a, w) => a.concat([w.appId, w.desktopId].filter(x => x)), [])
    }))
    const list = Notifications.entries.map(n => ({
      id: n.id, appName: n.appName, desktopEntry: n.desktopEntry || "", time: n.time, read: n.read
    }))
    return Badges.counts(list, apps, root._clearedAt, root.focusedId, Model.isAppMatch)
  }

  readonly property var pinnedEntries: model.pinned.map(e => root._view(e))
  readonly property var openEntries: model.open.map(e => root._view(e))
  readonly property var minimizedEntries: !DockConfig.minimized ? [] : Windows.minimized.map(m => {
    const d = m.appId ? DesktopEntries.heuristicLookup(m.appId) : null
    return {
      id: "min:" + m.address,
      minimized: true,
      address: m.address,
      appId: m.appId,
      name: d && d.name ? d.name : (m.appId || "Window"),
      title: m.title,
      icon: root._iconUrl(d && d.icon ? d.icon : m.appId),
      pinned: false,
      mark: "none",
      dashes: 0,
      badge: 0,
      windows: []
    }
  })
  readonly property var allViews: pinnedEntries.concat(openEntries).concat(minimizedEntries).concat(folderEntries)

  // where a window is, as the bar names it; a minimized one: where it came from
  function _workspaceLabel(w, origin) {
    if (!w.minimized) return w.workspace.startsWith("special:") ? "" : WorkspaceLabels.label(w.workspaceId, w.workspace)
    const t = origin ? String(origin.workspace) : ""
    if (/^[0-9]+$/.test(t)) return WorkspaceLabels.label(Number(t), t)
    return t.startsWith("name:") ? t.slice(5) : ""
  }

  // an entry by id: exactly (folders: paths are case-sensitive), else any spelling of an app
  function view(id) {
    if (id === "overflow") return root.fit.overflow ? root.overflowEntry : null
    const exact = root.allViews.find(e => e.id === id)
    if (exact) return exact
    const n = Model.normalizeId(id)
    return root.allViews.find(e => !e.folder && Model.normalizeId(e.id) === n) || null
  }

  function activate(id) {
    const e = Model.findEntry(root.model, id)
    if (!e) return "no dock entry '" + id + "'"
    const t = Model.activateTarget(e)
    if (t.action === "focus") return Windows.focus(t.address)
    if (t.action === "restore") return Windows.restore(t.address, "")
    return root._launch(e)
  }

  function newWindow(id) {
    const e = Model.findEntry(root.model, id)
    if (!e) return "no dock entry '" + id + "'"
    return root._launch(e)
  }

  function focusWindow(address) {
    const a = root._addr(address)
    if (!root.windows.some(w => w.address === a)) return "no window " + address
    return Windows.focus(a)
  }

  function restoreWindow(address) {
    return Windows.restore(address, "")
  }

  function closeWindow(address) {
    return Windows.close(address)
  }

  function closeAll(id) {
    const e = Model.findEntry(root.model, id)
    if (!e) return "no dock entry '" + id + "'"
    console.info("dock: close all of " + e.id + " (" + e.windows.length + " windows)")
    for (const w of e.windows) Hyprland.dispatch('hl.dsp.window.close({ window = "address:' + w.address + '" })')
    return ""
  }

  // the menu: pinned → unpin, else pin its desktop entry. bin/nagi does the writing
  function togglePin(id) {
    const e = Model.findEntry(root.model, id)
    if (!e) return "no dock entry '" + id + "'"
    const op = e.pinned ? "unpin" : "pin"
    const d = root._entryFor(e)
    const target = e.pinned ? e.id : (d ? d.id : e.id)
    console.info("dock: " + op + " " + target)
    Quickshell.execDetached([root.nagiBin, "dock", op, target])
    return ""
  }

  // `nagi dock pin|unpin|move <id> [n]` (via IPC): JSON { pinned, changed } for bin/nagi
  // to write, or "error: …". pin takes the app's desktop entry id (any spelling, or a
  // window's app id, resolves to it)
  function pinCommand(op, id, position) {
    let target = String(id || "").trim()
    if (op === "pin" && target) {
      const d = DesktopEntries.byId(target.replace(/\.desktop$/i, "")) || DesktopEntries.heuristicLookup(target)
      if (!d) return "error: no desktop entry for '" + target + "'"
      target = d.id
    }
    const r = Pins.apply(DockConfig.pinned, op, target, position, Model.isAppMatch)
    if (r.error) return "error: " + r.error
    return JSON.stringify({ pinned: r.pinned, changed: r.changed, id: target })
  }

  // `nagi dock move-folder <path> <n>` (via IPC): JSON { folders, changed }, or "error: …"
  function folderMoveCommand(path, position) {
    const r = Folders.apply(DockConfig.foldersRaw, "move", path, { position: position }, root.home)
    if (r.error) return "error: " + r.error
    return JSON.stringify({ folders: r.folders, changed: r.changed })
  }

  // a drag's drop (DockDrag): action move | pin | unpin | none; before / after: the ids of
  // the items it lands between. true when a command ran (dock.json will change)
  function drop(id, section, action, before, after) {
    if (action === "none") return false
    const e = root.view(id)
    if (!e) return false
    let args
    if (section === "folder") {
      const list = DockConfig.foldersRaw.map(f => {
        const n = Folders.normalize(f)
        return n ? "folder:" + Folders.expand(n.path, root.home) : ""
      })
      const same = (a, b) => a === b
      const n = Pins.position(list, id, same, before, after)
      if (Pins.apply(list, "move", id, n, same).changed === false) return false
      args = ["move-folder", e.path, String(n)]
    } else if (action === "unpin") {
      args = ["unpin", e.id]
    } else {
      const entry = Model.findEntry(root.model, id)
      const d = entry ? root._entryFor(entry) : null
      if (action === "pin" && !d) {
        console.warn("dock: '" + id + "' has no desktop entry to pin")
        return false
      }
      const target = action === "pin" ? d.id : e.id
      const n = Pins.position(DockConfig.pinned, target, Model.isAppMatch, before, after)
      if (action === "move" && !Pins.apply(DockConfig.pinned, "move", target, n, Model.isAppMatch).changed) return false
      args = [action, target, String(n)]
    }
    console.info("dock: nagi dock " + args.join(" "))
    Quickshell.execDetached([root.nagiBin, "dock"].concat(args))
    return true
  }

  // `nagi dock overflow [open|close]` (via IPC). "" or an error
  function overflowCommand(op) {
    if (op === "close") {
      if (root.folderId === "overflow") root.folderId = ""
      return ""
    }
    if (!root.fit.overflow) return "everything fits the dock: no \"⋯\" item"
    root.tooltipId = ""
    root.menuId = ""
    root.folderId = "overflow"
    return ""
  }

  // tests (`dockDebugDrag`): hold item `id` dragged to (dx, dy) from its centre, without a
  // mouse; "" lets it go (nothing is dropped). "" or an error
  function debugDrag(id, dx, dy) {
    if (!root.dragger) return "no dock"
    root.dragger.cancel()
    if (!id) return ""
    const c = root.view(id) ? id : "folder:" + Folders.expand(id, root.home)
    const p = root.dragger.centerOf(root.view(c) ? root.view(c).id : "")
    if (!p) return "no dock item '" + id + "' to drag"
    root.dragger.start(root.view(c).id, p.x, p.y)
    root.dragger.update(p.x + Number(dx), p.y + Number(dy))
    return ""
  }

  // `nagi app launch` when uwsm doesn't manage the session: the entry's own Exec, from
  // the shell (its environment). "" or an error
  function execute(id) {
    const c = String(id || "").trim().replace(/\.desktop$/i, "")
    const d = DesktopEntries.byId(c) || (c ? DesktopEntries.heuristicLookup(c) : null)
    if (!d) return "no desktop entry '" + id + "'"
    console.info("dock: execute " + d.id)
    d.execute()
    return ""
  }

  // ------------------------------------------------------------ folders

  // `nagi dock pin-folder|unpin-folder` (via IPC): JSON { folders, changed } for bin/nagi to
  // write, or "error: …"
  function folderCommand(op, path, sort, view) {
    const r = Folders.apply(DockConfig.foldersRaw, op, path, { sort: sort, view: view }, root.home)
    if (r.error) return "error: " + r.error
    return JSON.stringify({ folders: r.folders, changed: r.changed })
  }

  // `nagi dock open-folder <path|trash>`: open a pinned folder's popover (closes it: "")
  function openFolder(path) {
    if (String(path || "").trim() === "") {
      root.folderId = ""
      return ""
    }
    const id = "folder:" + Folders.expand(path, root.home)
    if (!root.view(id)) return "'" + path + "' is not a folder in the dock (nagi dock pin-folder " + path + ")"
    root.tooltipId = ""
    root.menuId = ""
    root.folderId = id
    return ""
  }

  // a file or folder in the default app ("Open in Files", a file in the popover)
  function openPath(path) {
    console.info("dock: open " + path)
    Quickshell.execDetached([root.nagiBin, "open", path])
  }

  // the folder (or the trash) in the file manager
  function openInFiles(id) {
    const f = root.view(id)
    if (!f || !f.folder) return "no dock folder '" + id + "'"
    if (f.trash) {
      console.info("dock: open the trash")
      Quickshell.execDetached([root.nagiBin, "trash", "open"])
    } else {
      root.openPath(f.dir)
    }
    return ""
  }

  function unpinFolder(id) {
    const f = root.view(id)
    if (!f || !f.folder) return "no dock folder '" + id + "'"
    console.info("dock: unpin folder " + f.path)
    Quickshell.execDetached([root.nagiBin, "dock", "unpin-folder", f.path])
    return ""
  }

  // the popover's sort / view: written to the user's dock.json by bin/nagi
  function setFolderOption(id, key, value) {
    const f = root.view(id)
    if (!f || !f.folder) return "no dock folder '" + id + "'"
    console.info("dock: " + f.path + " " + key + " " + value)
    Quickshell.execDetached([root.nagiBin, "dock", "pin-folder", f.path, "--" + key, value])
    return ""
  }

  // the confirmation dialog before emptying (menu, popover footer, `nagi trash
  // confirm-empty [<disk>]`): every trash, or the one `disk` names ("home", a mount point
  // or a disk's name). "" or an error
  function confirmEmptyTrash(disk) {
    const items = n => n === 1 ? "1 item" : n + " items"
    const forGood = " will be deleted for good. This can't be undone."
    root.folderId = ""
    root.menuId = ""
    if (!disk) {
      const n = root.trashCount
      const full = root.trashLocations.filter(l => l.count > 0)
      const where = full.some(l => l.id !== "home") ? " (" + full.map(l => l.name + " " + l.count).join(", ") + ")" : ""
      return Dialogs.confirm("empty-trash", n === 0 ? "The trash is already empty." : items(n) + where + forGood)
    }
    const l = Trash.find(root.trashLocations, disk)
    if (!l) return "no trash '" + disk + "' (nagi trash list)"
    if (l.count === 0) return "the trash of " + l.name + " is already empty"
    const id = l.id
    return Dialogs.ask({ title: id === "home" ? "Empty the home trash?" : "Empty the trash on " + l.name + "?",
                         button: "Empty", detail: items(l.count) + forGood },
                       () => Dialogs.run(["trash", "empty", id]))
  }

  // JSON for `nagi dock list --json`
  function json() {
    const v = e => ({ id: e.id, pinned: e.pinned, name: e.name, mark: e.mark, badge: e.badge, windows: e.windows })
    const fv = f => ({ id: f.id, path: f.path, dir: f.dir, name: f.name, sort: f.sort, view: f.view,
                       icon: String(f.icon).replace(/^.*\/|\?.*$/g, "") })
    return JSON.stringify({
      pinned: root.pinnedEntries.map(v), open: root.openEntries.map(v),
      minimized: root.minimizedEntries.map(m => ({ id: m.id, address: m.address, appId: m.appId, name: m.name, title: m.title })),
      folders: root.folderEntries.map(fv),
      trash: { dir: root.trashDir, count: root.trashCount,
               locations: root.trashLocations.map(l => ({ id: l.id, name: l.name, count: l.count, dirs: l.dirs })) },
      fit: { size: root.fit.size, available: root.rowAvailable, card: Math.ceil(root.cardWidth), overflow: root.hidden.map(e => e.id) },
      config: { user: DockConfig.userPath, pinned: DockConfig.pinned, minimized: DockConfig.minimized, restoreTo: DockConfig.restoreTo, minimizeAnimation: DockConfig.minimizeAnimation, autohide: DockConfig.autohide,
                magnify: DockConfig.magnify, magnifyScale: DockConfig.magnifyScale },
      autohide: { mode: DockConfig.autohide, shown: root.autohideShown, overlap: root.autohideOverlap },
      magnify: { on: DockConfig.magnify, scale: DockConfig.magnifyScale, presence: root.magnifyPresence }
    })
  }

  // `nagi dock autohide [mode]` (IPC dockAutohide): "" → the state as JSON; a mode → JSON
  // { mode } when it's one of Autohide.MODES (bin/nagi writes the user's dock.json)
  function autohideCommand(mode) {
    if (!mode) return JSON.stringify({ mode: DockConfig.autohide, shown: root.autohideShown, overlap: root.autohideOverlap })
    if (Autohide.MODES.indexOf(mode) < 0) return "error: autohide is " + Autohide.MODES.join(", ") + ", not '" + mode + "'"
    return JSON.stringify({ mode: mode })
  }

  // `nagi dock magnify [on|off|toggle]` (IPC dockMagnify): "" → the state as JSON
  // { on, scale, presence }; on / off / toggle → JSON { on } with the value to write (bin/nagi
  // writes the user's dock.json)
  function magnifyCommand(mode) {
    if (!mode) return JSON.stringify({ on: DockConfig.magnify, scale: DockConfig.magnifyScale, presence: root.magnifyPresence,
                                       hovered: root.magnifyHovered, tracking: root.magnifyTracking })
    if (mode === "on") return JSON.stringify({ on: true })
    if (mode === "off") return JSON.stringify({ on: false })
    if (mode === "toggle") return JSON.stringify({ on: !DockConfig.magnify })
    return "error: magnify is on, off or toggle, not '" + mode + "'"
  }

  // tests (`dockDebugMagnify`): hold the wave on item `id` (an app, `min:<address>`, a folder's
  // path or `trash`) as if the pointer rested on it, without a mouse; "" lets it go. Only with
  // magnify on. "" or an error
  function debugMagnify(id) {
    let c = String(id || "").trim()
    if (c && !DockConfig.magnify) return "magnify is off (nagi dock magnify on)"
    if (c && !root.view(c) && root.view("folder:" + Folders.expand(c, root.home))) c = "folder:" + Folders.expand(c, root.home)
    if (c && !root.view(c)) return "no dock entry '" + c + "'"
    root.debugMagnifyId = c ? root.view(c).id : ""
    return ""
  }

  // tests (`dockDebugTooltip` / `dockDebugMenu`): show one app's tooltip or menu without a
  // mouse; "" closes. "" or an error
  function debugPopup(kind, id) {
    let c = String(id || "").trim()
    if (c && !root.view(c) && root.view("folder:" + Folders.expand(c, root.home))) c = "folder:" + Folders.expand(c, root.home)
    if (c && !root.view(c)) return "no dock entry '" + c + "'"
    const real = c ? root.view(c).id : ""
    root.folderId = ""
    if (kind === "tooltip") {
      root.menuId = ""
      root.tooltipId = real
    } else {
      root.tooltipId = ""
      root.menuId = real
    }
    return ""
  }

  // through `nagi app launch` (uwsm app when uwsm manages the session, else execute())
  function _launch(e) {
    const d = root._entryFor(e)
    if (!d) return "'" + e.id + "' has no desktop entry to launch"
    console.info("dock: launch " + d.id)
    Quickshell.execDetached([root.nagiBin, "app", "launch", d.id])
    return ""
  }

  function _nameOf(e) {
    const d = root._entryFor(e)
    return d && d.name ? d.name : (e.windows.length > 0 && e.windows[0].appId) || e.id
  }

  // the desktop entry of an entry: by id (pins are desktop ids), else the heuristic
  // lookup of its id, else of its first window's app id
  function _entryFor(e) {
    let d = DesktopEntries.byId(e.id)
    if (!d && e.id) d = DesktopEntries.heuristicLookup(e.id)
    if (!d && e.windows.length > 0 && e.windows[0].appId) d = DesktopEntries.heuristicLookup(e.windows[0].appId)
    return d || null
  }

  // no warning before the desktop entries are scanned (the list starts empty)
  function _warnMissing(id) {
    if (DesktopEntries.applications.values.length === 0) return false
    if (!root._warned[id]) {
      root._warned[id] = true
      console.warn("dock: pinned '" + id + "' has no desktop entry (not shown)")
    }
    return false
  }

  function _view(e) {
    const d = root._entryFor(e)
    return {
      id: e.id,
      pinned: e.pinned,
      name: root._nameOf(e),
      badge: root.badges[e.id] || 0,
      icon: root._iconUrl(d && d.icon ? d.icon : (e.windows.length > 0 ? e.windows[0].appId : e.id)),
      mark: Marks.markFor(e),
      dashes: Marks.dashCount(Marks.markFor(e)),
      windows: e.windows.map(w => ({ address: w.address, title: w.title, focused: w.focused && !w.minimized, minimized: w.minimized, workspace: w.workspace }))
    }
  }

  // a folder or trash icon: the theme's, its plain folder, else a file of Adwaita's
  // (adwaita-icon-theme and its -legacy: Qt draws their trash SVG with a black box, so
  // the trash takes the PNG), so it is never an empty square
  function placeIcon(name) {
    return Quickshell.iconPath(name, true) || Quickshell.iconPath(name.startsWith("user-trash") ? "user-trash" : "folder", true)
      || "file:///usr/share/icons/" + (name.startsWith("user-trash") ? "AdwaitaLegacy/48x48/places/user-trash.png"
                                                                    : "Adwaita/scalable/places/folder.svg")
  }

  // an icon name, path or url → an url; a name the theme lacks → the generic app icon
  function _iconUrl(name) {
    if (!name) return Quickshell.iconPath("application-x-executable", true)
    if (name.startsWith("/")) return "file://" + name
    if (name.indexOf("://") >= 0) return name
    return Quickshell.iconPath(name, "application-x-executable")
  }

  // Hyprland addresses as "0x…" (the form the address: selector takes)
  function _addr(a) {
    if (!a) return ""
    const s = String(a)
    return s.startsWith("0x") ? s : "0x" + s
  }
}
