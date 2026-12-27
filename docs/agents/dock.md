**Read when** the task touches the dock: `shell/dock`, `dock.json`, tiles, menus, autohide, magnification, badges, folders, the trash, or `nagi dock` / `nagi trash` / `nagi open`.

# Dock

## dock.json

The dock's behaviour lives in `dock.json`, read by `DockConfig` (`shell/dock/DockConfig.qml`):
`default/nagi/dock.json` from the repo, then `<config>/dock.json` on top, with the same merge
as `settings.json` (`settings.md`) (`shell/js/merge.js`; a user `pinned` is the whole list). Live (both files
and the folder watched; `nagi dock reload`); invalid user JSON = one warning, the defaults.
Only `bin/nagi` writes the user file (`nagi dock pin|unpin|move`; the first change copies the
default, as `nagi applet` does with `bar.json`); the shell never writes it.

| Key | Default | Use |
|---|---|---|
| `monitor` | `""` | output the dock lives on; `""` or not connected = the main display (`services/MainDisplay.qml`, 47a: `displays.primary`, or the next monitor on while it is off, as `default/hypr/displays.lua`); live as monitors come and go. It lists the windows of every monitor. `nagi dock monitors [--json]` lists the choices (the main display, then port · model of the connected ones; never the serial number); `nagi settings set dock.monitor` takes only those, and Settings shows one that isn't connected as current |
| `pinned` | ghostty, chromium, nautilus | desktop entry ids, in order. A pin with no desktop entry and no window isn't shown (one warning). `nagi apps setup` pins the terminal, browser and file manager chosen, only while the user has no `pinned` of their own (or it is still what the setup wrote) |
| `folders` | `~/Downloads` (modified, grid), `trash` (modified, list) | folder tiles after the apps, in order: `{ path, sort, view }`; path `~/…`, absolute, or `trash`; sort `name|kind|modified|size`, view `grid|list`. Written by `nagi dock pin-folder|unpin-folder` (and the popover's sort / view) |
| `minimized` | `true` | the minimized windows' section (between open apps and folders). `false`: no section; minimizing still works. Not true/false: warning, `true` |
| `restoreTo` | `"origin"` | where a restored window goes: `origin` (the workspace it was minimized from, going there; unknown origin: the current one) or `current`. Else: warning, `origin` |
| `minimizeAnimation` | `"fade"` | `fade`: a minimized window fades out (`motion.minimizeFade`) before it is parked, a restored one comes in with Hyprland's `windowsIn` / `fadeIn`; `none`: neither (restore with `no_anim`). Task 21, `services/Windows.qml`. Written by `nagi dock minimize-animation`. Else: warning, `fade` |
| `autohide` | `"smart"` | `off` (always shown, exclusive zone as before), `always` (hidden until the pointer rests on the bottom edge; no zone: windows use the whole screen), `smart` (shown while no window of its monitor touches its place, else as `always`). Written by `nagi dock autohide`. Else: warning, `smart` |
| `magnify` | `false` | magnification (task 20, `shell/dock/js/magnify.js`): apps, minimized tiles and folders grow as a wave under the pointer. Written by `nagi dock magnify`. Not true/false: warning, `false` |
| `magnifyScale` | (absent) | the peak scale, 1–3; absent = the token `dock.magnifyScale`. Else: warning, the token |

## Behaviour and commands

- Dock (`shell/dock`, tasks 16–17): left click on a tile = focus the app's last used window
  (Hyprland switches workspace; `Windows.focus`: no pointer warp, task 18b), again while it has focus = its next window, no window =
  launch it; middle click = launch again (a new window); right click = the menu (New window,
  Pin to dock / Unpin from dock, Windows N + one row per window (click focuses it), Close all =
  a close request to each window, the app may ask). Menu keys: ↑/↓, Tab, Home/End, Enter/Space,
  Esc; a click outside closes. The dock's layer takes the keyboard on demand only while the
  menu is open and forwards keys to it (a popup gets none from Hyprland's grab). Hover =
  tooltip after `motion.dockTooltipDelay`.

- Dock autohide (task 19; `dock.json` `autohide`, logic in `dock/js/autohide.js`, tested in
  Node): the window is card + `dock.marginBottom`; while hidden its input region is only
  the `dock.revealHeight` strip at the bottom edge (clicks go through the rest) and the card
  slides down out of the screen. Pointer on the strip for `motion.dockRevealDelay` → shows;
  pointer out of the window → hides after `motion.dockHideDelay`; a menu, folder popover,
  or tooltip open holds it up. `smart` reads `hyprctl -j monitors` + `clients` 60 ms
  after a window / workspace event (no polling) and hides while a window shown on the
  dock's monitor (its workspace, an open special one, pinned) touches the dock's place;
  floating and fullscreen windows count. No exclusive zone unless `off`. While shown with
  autohide on it puts its height in `services/ScreenInsets.bottoms` (capture's bar avoids it); its resting height is always in `ScreenInsets.rest` (the OSD sits above that, whatever the dock does). `nagi dock
  autohide [off|always|smart]` (IPC `dockAutohide <mode>` checks it, `bin/nagi` writes
  the user's dock.json; no mode: mode, shown, overlap). Not seen by the smart check: a
  floating window dragged by hand (no event until the next one). Log: `dock: autohide <mode>`.
- Dock magnification (task 20; `dock.json` `magnify` / `magnifyScale`, logic in
  `dock/js/magnify.js`, tested in Node): the wave reads the pointer in the
  resting row (distances between resting centres: nothing it moves feeds back), damped by
  `MagnifyFollower`, which steps once per pointer event (nothing runs while the pointer
  rests or is away). It starts only after the pointer moves over an item (a reveal
  doesn't), grows in over `motion.dockMagnify`, shrinks back when the pointer leaves the
  window, holds while a menu or folder popover is open, and resets at once when the dock
  hides. With it on the window (always as wide as the screen) is taller by a headroom above the
  card (`Magnify.headroom`: the tallest grown art, even px; 12 at 1.5); the exclusive zone,
  `ScreenInsets` and the smart check keep the resting card's size. Input mask: the card
  (and the margin under it) plus the span of the items sticking out above it (`artRect`);
  the rest of the headroom lets clicks through. Marks stay at the card's bottom, centred;
  badge and the tile's app icon scale with the item; tooltip, menu and popover
  anchor above the grown item and re-anchor when its place or height changes by a whole
  px. Off: the window and its pixels are task 19's. `nagi dock magnify [on|off|toggle]`
  (IPC `dockMagnify <mode>`; `bin/nagi` writes the user's dock.json; no mode: on, scale,
  presence, hovered, tracking).
- `nagi dock list [--json]` (pinned, open: windows, mark, badge; minimized windows; `config`
  = the user file, the pin list, `minimized`, `restoreTo`), `nagi dock pin <app-id> [n]` (the app's desktop entry id; n from 1,
  default last), `nagi dock unpin <app-id>`, `nagi dock move <app-id> <n>`, `nagi dock reload`. Settings › Dock › Pinned runs the same commands.
  The order is worked out by the shell (`js/pins.js` `apply`, IPC `dockPin`), so they need it
  running; `bin/nagi` writes the file. Tests: `nested run nagi dock …` writes the nested
  test config (`nested run` sets `NAGI_CONFIG_DIR` to it, see `nested.md`); another
  folder: `nested run env NAGI_CONFIG_DIR=<dir> nagi dock …` and the nested shell restarted
  with the same `NAGI_CONFIG_DIR`.
- Badges (`js/badges.js`): an app's unread notifications (matched by the `desktop-entry` hint,
  then the app name, then the words of a compound id, never a prefix) that came after its last
  clear. Cleared when the app takes focus and when it loses it; opening the bell's panel reads
  them all. Do not disturb doesn't change them. Clears aren't kept across shell restarts.
  `nagi notify test <kind> --app <desktop-id>` sends as that app (a badge on its tile).
- Dock IPC on the `nagi` target: `dockList`, `dockActivate <id>`, `dockNewWindow <id>`,
  `dockPin <op> <id> <n>`, `dockReload`, `appExecute <id>`; **tests only**:
  `dockDebugMagnify <id>` holds the magnification wave on that item (as a resting pointer
  would; magnify must be on; `""` lets it go: for `nested shot`, whose mode switch drops a
  real hover),
  `dockDebugTooltip <id>` and `dockDebugMenu <id>` show that app's tooltip / open its menu
  without a mouse (`""` hides; a folder: its path or `trash`; a minimized tile: `min:<address>`). `dockFolder <op> <path> <sort>
  <view>`, `dockOpenFolder <path>`, `trashConfirmEmpty`. Log lines start with `dock:` (`app:` for `appExecute`).
- Folder icons never come up empty (task 31): the theme's name, else its `folder`, else
  Adwaita's own file (`DockState.placeIcon`). The theme is the Qt platform theme's
  (`~/.config/qt6ct`; the icon theme: `theme.md`).
- Folders (task 17b): tiles after the apps (`folders` in dock.json), the theme's icons
  (`folder-download` for a folder named Downloads, `user-trash` / `user-trash-full` live,
  `folder`). Left click = the popover (`FolderPopover`): a folder steps in ("‹" or Backspace
  goes up), a file opens (`nagi open`), the trash's items open `trash:///`; Esc / click outside
  close; keys come through the dock's layer as for the menu. Right click = Open in Files ·
  Unpin from dock (the trash: Open Trash · Unpin · with a disk's trash, a row per trash with
  its count and Empty · Empty All). Item names, sizes and dates: `js/folders.js`.
- `nagi dock pin-folder <path|trash> [--sort …] [--view …]` (already there: new sort/view),
  `nagi dock unpin-folder <path|trash>`, `nagi dock open-folder <path|trash>` (no path:
  close). `nagi open <path|uri>`: `gio open` (else `xdg-open`), under `uwsm app -t scope` when
  uwsm runs the session; `NAGI_DRY_RUN=1` prints it.
- Trash (freedesktop): the home one (`$NAGI_TRASH_DIR`, else
  `${XDG_DATA_HOME:-~/.local/share}/Trash`) and each mounted disk's (`$topdir/.Trash/$UID`,
  only with `.Trash` sticky and no symlink, and `$topdir/.Trash-$UID`), task 37a.
  `bin/nagi-trash.mjs` (pure part `js/trash.js`) reads them; disks = the `/dev/*` sources of
  `/proc/self/mounts`. The dock reads the `nagi trash watch` stream (`TrashScan`: `fs.watch`
  on trashes and disk tops, `findmnt --poll` for mounts; Quickshell's `FileView` doesn't see
  changes inside a folder). `nagi trash count | list [--json] | watch | open |
  confirm-empty [<disk>] | empty [<disk>|home|--all] | put <path>`; `empty` with nothing:
  the home trash; `empty` acts now, `NAGI_DRY_RUN=1` only prints. The dialogs: "Empty All" =
  `Dialogs.confirm("empty-trash")` → `empty --all`; one disk = `Dialogs.ask`.
  **Tests:** `NAGI_TRASH_DIR` (a temp folder) and `NAGI_TRASH_MOUNTS` (a file shaped as
  `/proc/self/mounts` listing temp folders). With a home trash that isn't the account's real
  one and no `NAGI_TRASH_MOUNTS`, no disk is read at all; `NAGI_NESTED=1` refuses to empty
  the real trash or a real disk's. `.trashinfo` gives the original name and the deletion
  date. Thumbnails are only read from `${XDG_CACHE_HOME:-~/.cache}/thumbnails/normal`
  (`$NAGI_THUMBNAIL_DIR` for tests), never made. Nested: `nested shell-restart
  NAGI_TRASH_MOUNTS=<file>`, test folders outside `$XDG_RUNTIME_DIR/nagi-dev/nested`.
- Overflow (task 37a, `js/fit.js`): the card, wave included, stays `dock.marginSide` from the
  sides of the dock's window. Icons shrink to `dock.minIconSize` (the card keeps its
  height), then at that size items go into "⋯" (end of the open apps): unpinned open apps
  from the last, minimized tiles from the oldest, pinned from the last; folders stay. "⋯"
  (`DockOverflow`): the folder popover's grid; left click as the dock's, right click the
  item's menu (anchored on "⋯"); its mark is the stamp when the focused app is inside, its
  badge the sum. `nagi dock overflow [open|close]`; `nagi dock list --json` `fit`.
- Same titles in an item's menu (`js/titles.js`): ` · <workspace label>` (a minimized one:
  where it came from), ties get ` · 2`, ` · 3`.
- Drag (task 37a; `DockDrag`, `DockDragGhost`, geometry in `js/drag.js`): a pinned app
  reorders; out of the dock (`dock.dragOut`) or onto the trash unpins, no dialog; an open app
  dropped among the pinned ones is pinned there; folders reorder in their section (out:
  nothing). Minimized tiles and "⋯" don't drag. The drop runs `nagi dock pin|unpin|move|
  move-folder <path|trash> <n>`; the row (`PresenceList.frozen`) keeps still, with the gap,
  until dock.json comes back. Tests: real drags with `nested pointer drag` (set `nagi dock
  autohide off` in nested: a hidden dock takes no click); a drag held still for a
  screenshot: `qs … ipc call nagi dockDebugDrag <id> <dx> <dy>` (`""` lets go).

Minimizing, window thumbnails and scale changes are in `windows.md`.
