**Read when** the task touches minimizing / restoring windows, `nagi window`, alt-tab, the
overview, window thumbnails or captures, layer windows after a monitor scale change, or `default/hypr/animations.lua`'s window rules.

# Windows: recency, alt-tab, overview, minimize, thumbnails, scale changes

- Recency (task 24a; `shell/windows/js/mru.js`): `Windows.mru` is every window,
  last focused first, minimized ones marked and kept at their place; `byWorkspace`,
  `onWorkspace(target)` (a minimized window belongs to the workspace it came from). The order
  comes from the focus changes the shell sees; at start it is seeded once with Hyprland's
  `focusHistoryID` (`hyprctl -j clients`) and the active window with `hyprctl -j
  activewindow` (Quickshell has none until the first focus change). Layers (Nagi's own
  included) are no toplevels: never listed, never reorder.
- Alt-tab (`shell/windows/AltTab.qml` state, `js/alttab.js`): the order is frozen while
  open; it starts on the second window when the first has focus, else on the first (`prev`
  opening it: on the last); `next` / `prev` wrap; windows that close drop out. Filters, set
  when it opens: `--workspace` (the current one), `--app` (the focused window's app). Commit
  closes first, then `Windows.activateAfterLayer` (task 24c): the focus moves only once Hyprland
  reports `closelayer` for the layer (at most `motion.layerCloseWait`), because an exclusive
  layer that goes away gives the focus back to the window it took it from, over a focus asked
  meanwhile (before 24c, a commit to a window of the same workspace did nothing). The overview
  does the same. `close` closes the selected window (graceful, no dialog). Cancel changes nothing:
  Hyprland gives the focus back.
- Alt-tab's view (task 24b, `AltTabWindow` + `AltTabCell`): an overlay layer over the focused monitor,
  exclusive keyboard, dim, card at the centre, key hints under it. It maps at once and stays
  transparent for `motion.altTabDelay` (`AltTab.shown`): a quick tap switches without drawing
  or capturing. One row; cells shrink from `alttab.cellWidth` to `cellMinWidth`, then it
  scrolls, with half a cell peeking (`strip` / `scrollFor`). Live thumbnails (task 24c): the
  `thumbnails.maxLive` budget follows the selection, `ThumbnailGate.liveAround` (the selected
  one, then its neighbours, nearest first, the next before the previous; `gate.js`); the rest
  are one frame. A thumbnail that stops being live gives its slot back at once
  (`WindowThumbnail.onLiveChanged`), so the one that turns live in the same change gets it.
  Minimized ones are one frame (or the kept frame), dimmed and marked. `nagi alttab status`
  shows `live` (indices) and `liveRunning`. Keys: Tab / Shift+Tab / arrows, Enter, Esc, Q; ALT released commits.
  Pointer: selects only once it moves, click commits, click outside the card cancels.
- ALT release comes twice: `Keys.onReleased` in the view (Alt, Meta with Shift held, or
  scancode 64, the left ALT: with `grp:alts_toggle` Qt reads it as `Key_unknown`, task 41b),
  and Hyprland. **Not a release bind**: Hyprland 0.57 fires a release bind on `ALT_L` only
  when no other key was pressed while ALT was held, so never after Tab (41b, proved in
  nested). Instead each alt-tab key is a Lua function bind (`default/hypr/bindings.lua`): it
  runs the command and turns on a 20 ms `hl.timer` that checks `hl.is_key_down(64)` (the
  left ALT's keycode, whatever the layout); ALT up, the timer stops and runs
  `nagi alttab release`. That never calls the shell (task 24c): at the top of `bin/nagi`,
  before bash reads the rest, it writes the time (µs, `$EPOCHREALTIME`, written over without
  truncating) to `$XDG_RUNTIME_DIR/nagi-alttab-$HYPRLAND_INSTANCE_SIGNATURE.release` and
  exits: ~7 ms against ~190 ms through the IPC. Alt-tab reads the file when it opens and
  watches it while open (`FileView`, async: decided in `onLoaded`); closed, nothing wakes the
  shell. A release counts when it is from the opening command's start on (`bin/nagi` passes
  its own start time to the `altTab` IPC; unknown: `motion.altTabDelay` before the open) and
  not within 500 ms after a close (the same release's echo): the quick tap, ALT up before the
  view has the keyboard or even before the open arrives, commits at once. Right Alt isn't
  watched (AltGr on ABNT2).
- Test with real key events: `NAGI_TEST_NESTED=1 node --test tests/nested/` with a nested
  `--base` running (`nested press`, `nested.md`): quick tap, held, two Tabs, Shift, the key
  left of 1, Esc, with `us` and the real session's `us,br` + `grp:alts_toggle`.
- Overview state (`shell/windows/Overview.qml`): `strip` (`js/workspaces.js`: numbered
  workspaces by id, then named ones, never special ones, then an empty "new" one: highest id
  + 1, past 10 the lowest free of 1–10; minimized windows aren't counted) and the current
  workspace's windows, MRU, minimized ones that came from it included; `items` (their
  addresses, replaced only when they change: the view keeps its captures), `layout` (in the
  `area` the view sets), `selected`. The selection follows the focused window until a key or
  command moves it, and again after a workspace switch. The selected window moved or closed
  (task 24d): the neighbour takes it, the next in reading order, or the previous one when it
  was last (`layout.js` `heir`); no such order: the first. Opening one of alt-tab / overview closes the other.
- Overview view (task 24c, `shell/overview/`: `OverviewWindow`, `OverviewWorkspace`): an overlay layer over the focused monitor, exclusive
  keyboard, the screen almost covered (`overview.scrimOpacity`), square corners. Top: the
  strip, each workspace a miniature of its monitor with its windows at their place (one
  frame each, never live; a `surface` block until it comes; minimized ones not drawn), a
  `border` frame, the current one's frame and kanji stamp red, the "new" one empty; a
  dragged window over a cell: that frame dashed (`DashedFrame`). Under it the current
  workspace's windows: `AltTabCell` (thumbnail, icon, name, title, no kanji corner; minimized
  dimmed and marked) placed by `js/layout.js` with the labels' height under each row; live
  budget as alt-tab, along the reading order. Foot: hints (`components/KeyHint`). Cells of
  the strip and windows are keyed by target / address, so a title change doesn't restart
  captures.
- Overview input. Keys: arrows (`layout.js` `neighbour`: the nearest centre that way, a
  sideways offset counting double; none: stays), Tab / Shift+Tab (reading order, wraps),
  Enter (focus or restore the selected one, close), Esc, Q (close the selected window,
  graceful), 1–9 / 0 (show workspace 1–10: switches the real workspace, the overview stays),
  Shift + 1–9 / 0 (move the selected window there, silent), Shift + ←/→ (move it to the
  strip's previous / next workspace, "new" included). Digits: by the key's name, else by
  its place (xkb keycodes 10–19, the digit row: Shift + 1 on ABNT2 is `!`). Pointer: hover
  selects, as in alt-tab only once the pointer moves (`components/PointerGate`); click
  a window = Enter; click a strip cell = show that workspace (the overview stays); press,
  move past `Qt.styleHints.startDragDistance` and the window follows the pointer (a tilted
  copy, `ShaderEffectSource` of the cell's picture), the cell under it dashed (not the
  current one); release there = move (the "new" cell: `new`); elsewhere nothing; click on
  the empty background closes.
- Overview layout (`js/layout.js`, pure): thumbnails ordered by the window's place on screen
  (x, then y; not MRU, which only alt-tab uses). For each row count, windows split in order into
  rows with the narrowest possible widest row; each row as tall as (area − gaps) / rows, less
  when it doesn't fit the width; never larger than the window; the row count with the largest
  total area wins; block and rows centred. The gap is the caller's (a theme token). Window
  sizes are Hyprland's last report (`Windows.refresh()`, done on open; the answer is async).
- Workspace labels: `js/workspaces.js` `label` (settings.json `workspaces.style`: kanji 一–十,
  numbers or the user's text) and `listed` (the bar's list layout), for QML through
  `services/WorkspaceLabels.qml` (the bar applet, its panel, the strip).
- Commands: `nagi window list [--json] [--mru] [--workspace <ws>]`, `nagi window focus
  <address>` (`Windows.activate`: a minimized one is restored by `restore`, as from the
  dock; no shell: `hyprctl dispatch` focus, a minimized one refused), `nagi window move <address> <ws>` (silent, `follow = false`;
  `<ws>`: id, `name:`, `special:`, `current`, `new`; a minimized one is unparked there),
  `nagi alttab [open|next|prev|commit|cancel|close|release|status] [--workspace] [--app]` (`next` /
  `prev` open it), `nagi overview [open|close|toggle|status]`, `nagi overview select left|right|up|down|next|prev|<address>`,
  `commit`, `workspace <ws>`, `move <ws>` (the selected window), `close-window` (`<ws>`: id,
  `name:`, `new`, `next` / `prev` along the strip). `Windows.goTo(ws)` focuses a workspace. IPC `windowList`,
  `windowFocus`, `windowMove`, `altTab <action> <filters> <at>`, `altTabStatus`, `overview <action> <arg>`, `overviewStatus`. Keys
  (`default/hypr/bindings.lua`, nested config too): `ALT + TAB`, `ALT + SHIFT + TAB`,
  `ALT + (SHIFT +) code:49` (this app only: the physical key left of 1), the ALT watch,
  `SUPER + TAB` (overview; nested's default mode: `SUPER + CTRL + ALT + TAB`). Log lines start with `alttab:` / `overview:`.
- Minimize (`shell/services/Windows.qml`, task 18; logic in `services/js/windows.js`): a
  minimized window is parked on `special:minimized` (Hyprland has no minimize); the list is
  derived live from `Hyprland.toplevels`. Minimize records the origin workspace in
  `$NAGI_STATE_DIR/minimized.json` (kept across shell restarts, dropped when the window
  closes and, on start, for windows that are gone), moves the window silently and, if it had
  focus, focuses the most recently focused window of the same workspace (never another one;
  none left: no focused window). Restore moves it to `restoreTo`'s workspace and focuses it
  there. Both run as one `hyprctl eval` chunk with `cursor.no_warps` on: the pointer never
  moves. `nagi window minimize [address]` (default: the active window), `nagi window restore
  <address>|--last` (newest), `nagi window minimized [--json]`; IPC `windowMinimize`,
  `windowRestore <addr> <where>`, `windowRestoreLast`, `windowMinimized`. Keybind `SUPER + M`
  (`default/hypr/bindings.lua`, nested config). Hyprland's `minimized>>ADDR,1|0` event (a
  foreign-toplevel request; 0.56.2 sends none for an xdg app's own "_" button) minimizes /
  restores. Log lines start with `windows:`.
- Minimize animation (task 21; dock.json `minimizeAnimation`, logic in
  `services/js/windows.js` `effect` / `minimizeLua` / `restoreLua`, tested in Node). Hyprland
  doesn't animate a window moved to a hidden workspace (it vanishes in one frame), so with
  `fade`: after the frame is taken the window takes the tag `nagi-minimizing`; the window rule
  in `default/hypr/animations.lua` (`opacity = "0 override"`) fades it out with Hyprland's
  `fade` leaf; focus is handed off at once; `motion.minimizeFade` later a Hyprland timer (in
  the same `hyprctl eval` chunk) parks it and takes the tag off (its own opacity comes back;
  a `set_prop opacity` can't be undone). A second minimize meanwhile is refused ("already
  being minimized"); a window closed meanwhile is skipped. Hyprland's animations off: the
  plain move at once. Restore: the tag comes off, Hyprland's `windowsIn` / `fadeIn` animate
  it in. `none`: no tag, no wait; restore sets the window's `no_anim` for
  `motion.minimizeFade` (taken off in the same chunk the animation still runs). Without
  the rule in the Hyprland config the tag does nothing: the window just
  waits `motion.minimizeFade`. Log: `windows: fade … out over N ms, then park`.
  `nagi dock minimize-animation [fade|none]` (IPC `dockMinimizeAnimation <mode>` checks it,
  `bin/nagi` writes the user's dock.json; no mode: prints the mode).
- Dock and minimized windows: the app keeps its tile and counts as open (dashes), never as
  focused; a left click on an app whose windows are all minimized restores the newest. Their
  own tiles (`MinimizedTile`, oldest first): left click restores, middle click closes
  (graceful), right click = a small menu (Restore · Close, `DockMenu`'s look and keys), hover
  = the tooltip: app name, then the window's title (task 21 dropped the preview card). In the menu's window
  list a minimized one says "minimized" (`textSmall`, `off`) and a click restores it.
- Window thumbnails (`shell/components/thumbnails`, task 18b; generic: dock, alt-tab, the
  overview): `WindowThumbnail` = a `ScreencopyView` of one toplevel, one frame or live.
  Every capture asks `ThumbnailGate` first: the window's output must be there and on (Hyprland
  0.56 aborts when a capture starts on an output that is gone or in DPMS off; no event for
  DPMS, so each check reads `hyprctl -j monitors all`); live captures capped by
  `thumbnails.maxLive` (one more asking takes a single frame). A window on `special:minimized` isn't drawn, but its last buffer can
  still be captured. `Windows.minimize` takes the frame first (`Frames.capture`, through the
  dock's hidden `FrameCapturer`, sized to cover the tile at the wave's peak and the dock's scale, never
  larger than the window; ≤ 400 ms, then it moves anyway) and keeps it in memory by address;
  restore and close drop it. A minimized window with no frame (the shell restarted, parked
  another way, the first capture refused) gets one from `special:minimized` (its last
  buffer), through the same gate, 1 s after it shows up and again every 30 s while it has
  none (`windows: frame for … taken from special:minimized`). Until then: a plain tile.
  Log lines start with `thumbnails:`.
- Scale changes (task 18b): Hyprland 0.56.2 gives a new scale only to xdg surfaces; a mapped
  layer surface (bar, dock, toasts, dim) keeps its old one and is scaled (soft). `ScaleFix`
  maps such a window again when `ScaleWatch` (`hyprctl -j monitors` every 3 s) sees its
  monitor's scale differ from the window's (`scale:` log line). `nagi monitor scale-changed`
  (IPC `scaleRefresh`) reads at once: call it after changing a scale. A panel or menu open
  on the bar or dock closes when it maps again.
