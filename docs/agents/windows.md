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
  scrolls, with half a cell peeking (`strip` / `scrollFor`). A cell appears with its icon and name at once, the picture when it comes. Live thumbnails (task 24c): the
  `thumbnails.maxLive` budget follows the selection, `ThumbnailGate.liveAround` (the selected
  one, then its neighbours, nearest first, the next before the previous; `gate.js`); the rest
  are one frame. A thumbnail that stops being live gives its slot back at once
  (`WindowThumbnail.onLiveChanged`), so the one that turns live in the same change gets it.
  Minimized ones are one frame (or the kept frame), dimmed and marked. `nagi alttab status`
  shows `live` (indices) and `liveRunning`. Keys: Tab / Shift+Tab / arrows, Enter, Esc, Q; ALT released commits.
  Pointer: selects only once it moves, click commits, click outside the card cancels.
- The list of windows (task 52c, `services/HyprlandState.qml`): `toplevels`, `workspaces` and
  `focused` are plain copies, renewed one turn of the event loop after Quickshell has read
  Hyprland's answer. **Nothing binds to `Hyprland.toplevels` / `Hyprland.workspaces` itself**
  (`tests/services/hyprland-state.test.mjs`): a binding evaluated while Quickshell parses
  `j/clients` reads a list being changed (Quickshell's #1145, the likely cause of the crashes of
  52b; not reproduced in nested, so not proved).
- Their keys (task 52c, `default/hypr/switcher.lua`): no process. Each bind is a Lua function that
  sends an event on Hyprland's socket, `nagi-switch,<alttab|overview>,<action>[,<arg>]`
  (`js/switcher.js` reads it), as the launcher's keys; no `nagi-*` layer (the shell is stopped):
  the command runs and a Hyprland notification says so. While a bind is held an 8 ms timer looks at the keys by
  keycode, whatever the layout: the bind's key up = `up`, its modifiers up = `release`. **Not a
  release bind**: Hyprland 0.57 fires one on a modifier only when no other key was pressed
  meanwhile (41b). Events come in the order they were made, so a release can't pass its key, even
  before the view has the keyboard. An arrow down is not a release: a remapper (keyd) lets the
  modifier go to send one.
- Held: after the keyboard's own `input.repeat_delay` (150 ms at least) a `repeat` every 125 ms,
  whatever its rate, SHIFT read at each one. A step that wasn't drawn yet is taken back by `up`
  and `release`: what counts is what was marked on the screen. No repeat while the last step
  isn't drawn, so a slow machine steps slower and never runs on.
- `Drawn.qml`: the time from the key's event to the frame, in the log when each one closes
  (`alttab: … drawn in 86 ms, 3 steps in 6–14 ms`).
- Test with real key events: `NAGI_TEST_NESTED=1 node --test tests/nested/<file>` with a nested
  `--base` running (`nested press`, `nested.md`): `alttab-release`, `switcher` (held keys, two taps, random
  moments, a busy machine; `us`, `br`, `us,br` + `grp:alts_toggle`; `NAGI_TEST_ROUNDS`,
  `NAGI_TEST_MAP`, `NAGI_TEST_LOAD=0`), `overview-arrange` (swap, resize, floating, the row).
  One at a time: they share the keyboard.
- Overview state (`shell/windows/Overview.qml`): `strip` (`js/workspaces.js`: numbered
  workspaces by id, then named ones, never special ones, then an empty "new" one: highest id
  + 1, past 10 the lowest free of 1–10; minimized windows aren't counted), `target` (the workspace
  it shows: the current one, or `stepped`), its windows, minimized ones that came from it included;
  `items` (their addresses, replaced only when they change: the view keeps its captures),
  `placed` (each one's rect in the `area` the view sets), `selected`. The selection follows the
  focused window until a key or command moves it, and again after a workspace switch. The
  selected window moved or closed (task 24d): the next in reading order takes it, or the previous one
  (`heir`). Opening one of alt-tab / overview closes the other.
- The overview's key (52c): a tap opens it and leaves it. With its modifier still held (or held
  again over an open one) each press shows the strip's next workspace, SHIFT the previous, never
  the "new" one, wrapping; **Hyprland stays where it is** until the modifier goes up, then the overview
  closes and `Windows.goToAfterLayer` goes there. Esc changes nothing. Only a step makes letting go
  close it (`_goes`); selecting, swapping or resizing ends that. The key and modifiers are the
  user's (`nagi keys set overview …`); a key with no modifier only opens and closes it. The
  key with SHIFT is bound after it, unless something else has it (`follows` in `nagi_binds`).
- Where the windows are (52c, `Arrangement.qml` + `js/arrange.js`): one Lua function per request on
  Hyprland's dispatch socket, one at a time, which does the change and reports every monitor and window by events
  (`nagi-windows,<serial>,…`): goal geometry, stacking order, group. Quickshell's own list has no
  order, and misses a changed scale. `arrange`: what shows, and the row at the foot, `aside`:
  "minimized", "hidden" (behind one in full screen or maximized, or off the screen), "group" (another of the
  group shows). Every window is in one of the two.
- Swap and resize (0.57.2), without the focus or the pointer moving (`cursor.no_warps` during it;
  the focused monitor given back): `hl.dsp.window.swap({ window, target })`, and
  `hl.dsp.window.resize({ window, x, y, relative = true })`, which moves the nearest divider of
  the dwindle tree. An edge no window's nearest divider is (`a b | c d`): the focused window takes a
  place beside it, `togglesplit`, resize, and all back, in one function, before a frame
  (`edgeLua`); refused when the focused window is floating or elsewhere. A tiled window never ends under
  `MIN` (100 px) by it; floating ones stay on their monitor. Only the dwindle layout: others, full
  screen and maximized are refused with a message at the foot (`notice`).
- Overview view (`shell/overview/`: `OverviewWindow`, `OverviewCell`, `OverviewWorkspace`): an overlay layer over the focused monitor, exclusive
  keyboard, the screen almost covered (`overview.scrimOpacity`), square corners. Top: the
  strip, each workspace a miniature of its monitor (one
  frame each, never live; a `surface` block until it comes; minimized ones not drawn), a
  `border` frame, the shown one's frame and kanji stamp red, the "new" one empty; a
  dragged window over a cell: that frame dashed (`DashedFrame`). Under it the monitor's miniature (`stage`):
  each window at its real place and proportion, the bar's and dock's room left empty, floating ones
  over the tiled in their order; icon, name and title on a backing at its foot, cut to
  fit. A cell appears at once; its picture comes when it can. A new place: the cell moves there (`motion.overviewMove`) with the picture it
  has, then takes one new one. An empty workspace says "no windows". Live budget as
  alt-tab, along the reading order. Foot: hints (`components/KeyHint`; the resize one only
  while its keys are the defaults).
- Overview input. Keys: arrows (`neighbour`, by place), Tab / Shift+Tab (reading order, wraps),
  Enter (focus or restore the selected one, close), Esc, Q (close the selected window,
  graceful), 1–9 / 0 (show workspace 1–10: switches the real workspace, the overview stays),
  Shift + 1–9 / 0 (move the selected window there, silent), Shift + ←/→ (move it to the
  strip's previous / next workspace, "new" included). Digits: by the key's name, else by
  its place (xkb keycodes 10–19, the digit row: Shift + 1 on ABNT2 is `!`). The binds `SUPER + arrows`,
  `SUPER + SHIFT + arrows` and the four resize ones act on the selected window
  (`nagi_focus`, `nagi_swap`, `nagi_resize` ask for the overview's layer; elsewhere they are Hyprland's own),
  `SUPER + ESC` closes it (`nagi_power_menu`).
- Overview pointer: hover selects, only once the pointer moves (`components/PointerGate`); click
  a window = Enter; click a strip cell = show that workspace (the overview stays); a click on
  the empty background closes. Past `Qt.styleHints.startDragDistance` a tiled window follows the pointer (a tilted
  copy, `ShaderEffectSource`), the target dashed: a strip cell = move there, a tiled window =
  swap. A floating one moves itself, and its borders pull its size. The edge between tiled windows (`overview.edgeGrab` wide)
  resizes both sides as it is dragged. Esc during a drag drops the drag only.
- Workspace labels: `js/workspaces.js` `label` (settings.json `workspaces.style`: kanji 一–十,
  numbers or the user's text) and `listed` (the bar's list layout), for QML through
  `services/WorkspaceLabels.qml` (the bar applet, its panel, the strip).
- Commands: `nagi window list [--json] [--mru] [--workspace <ws>]`, `nagi window focus
  <address>` (`Windows.activate`: a minimized one is restored by `restore`, as from the
  dock; no shell: `hyprctl dispatch` focus, a minimized one refused), `nagi window move <address> <ws>` (silent, `follow = false`;
  `<ws>`: id, `name:`, `special:`, `current`, `new`; a minimized one is unparked there),
  `nagi alttab [open|next|prev|commit|cancel|close|release|status] [--workspace] [--app]` (`next` /
  `prev` open it), `nagi overview [open|close|toggle|status]`, `next` / `prev` / `release` (its key),
  `select left|right|up|down|next|prev|<address>`,
  `commit`, `workspace <ws>`, `move <ws>` (the selected window), `swap left|right|up|down|<address>`,
  `resize narrower|wider|shorter|taller|<dx> <dy>`, `edge left|right|top|bottom <px>`, `place <x> <y> [<w> <h>]`
  (floating), `close-window` (`<ws>`: id,
  `name:`, `new`, `next` / `prev` along the strip). `Windows.goTo(ws)` focuses a workspace. IPC `windowList`,
  `windowFocus`, `windowMove`, `altTab <action> <filters>`, `altTabStatus`, `overview <action> <arg>`, `overviewStatus`. Keys
  (`default/hypr/bindings.lua`): `ALT + TAB`, `ALT + SHIFT + TAB`,
  `ALT + (SHIFT +) code:49` (this app only: the physical key left of 1),
  `SUPER + (SHIFT +) TAB` (overview; nested's default mode: `SUPER + CTRL + ALT + TAB`). Log lines start with `alttab:` / `overview:`.
- Minimize (`shell/services/Windows.qml`, task 18; logic in `services/js/windows.js`): a
  minimized window is parked on `special:minimized` (Hyprland has no minimize); the list is
  derived live from `HyprlandState.toplevels`. Minimize records the origin workspace in
  `$NAGI_STATE_DIR/minimized.json` (kept across shell restarts, dropped when the window
  closes and, on start, for windows that are gone), moves the window silently and, if it had
  focus, focuses the most recently focused window of the same workspace (never another one;
  none left: no focused window). Restore moves it to `restoreTo`'s workspace and focuses it
  there. Both run as one Lua function on Hyprland's dispatch socket (no process) with `cursor.no_warps` on: the pointer never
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
  the same function) parks it and takes the tag off (its own opacity comes back;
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
- A window that changes size ends its capture: Hyprland refuses the frame waited for, and Quickshell drops the
  context and the picture (`ScreencopyView` never emits its `stopped`: watch `hasContent`). `WindowThumbnail` makes it
  again, and with `hold` (the overview) shows the last picture until the next one.
- A capture asked for a window Hyprland has just closed ends the shell's connection, and the shell (0.57.2: it
  makes no frame object, then the frame's `destroy` is "invalid object"; found in 52c). So the
  gate answers from a turn of its own, after the waiting events were read, and a window told to
  close (`Windows.closing`) is `paused`: no new frame. What is left: a window that closes by itself
  within the same millisecond as a live frame (2 in 300 with windows that repaint without end).
- Scale changes (task 18b): Hyprland 0.56.2 gives a new scale only to xdg surfaces; a mapped
  layer surface (bar, dock, toasts, dim) keeps its old one and is scaled (soft). `ScaleFix`
  maps such a window again when `ScaleWatch` (`hyprctl -j monitors` every 3 s) sees its
  monitor's scale differ from the window's (`scale:` log line). `nagi monitor scale-changed`
  (IPC `scaleRefresh`) reads at once: call it after changing a scale. A panel or menu open
  on the bar or dock closes when it maps again.

## Floating or tiling per app

The choice of how an app opens (`nagi app mode`, the launcher's ctrl T) is Hyprland window rules:
`hypr.md`, "Floating or tiling per app". `SUPER + T` stays for the open window only and is not
remembered. The shell (`services/AppModes.qml`) reads the choices for the launcher and records a
chosen app's new window class; the rules work with the shell stopped.
- **A click on a notification** (58b; the card, the bell's list, `nagi notify open <id>`: `Notifications.activate`,
  `services/NotificationClick.qml`) goes to the app. A window's app is found in one place for this and for an
  app's key (`services/AppWindows.qml`); here an app already in front stays as it is, no next window.
  - Which app (`services/js/senders.js`): the `desktop-entry` hint; without one, the name sent, equal to the id, the
    StartupWMClass or the Name of one installed app. Never a part of a name; two apps of one name, a
    `notify-send` script, a terminal program (its window can't be told from the others') or Nagi: only dismissed, as before.
  - No `default` action (or an old one of the history, whose actions are gone): its last used window, on any
    workspace, minimized too; no window: the app opens.
  - With one: it is invoked, then for `motion.notificationWait` the window the app opens, or asks attention for,
    gets the focus; else one that was already asking, else the last used. Nothing is opened for it. Taking
    another window or workspace meanwhile ends the wait.
  - `misc.focus_on_activate` stays off: Hyprland only marks a window that asks as urgent (its `urgent` event;
    none again while it is urgent). Only a click brings one to the front.
  - The pointer goes with the focus: `follow_mouse = 1` would give it to the window under the pointer at the mouse's
    next pixel. After the focus, in the same Lua chunk (`Windows.activate(address, true)`, `W.followLua`), a pointer
    that is over the app's window stays; else it goes to its middle, on any monitor. A floating window over that
    spot: to the nearest point of the app that can be seen; a floating app is raised. **Limit**: an app covered
    whole by floating windows has no such point, and the focus goes at the next motion. Only for a click of the mouse (card,
    list): for an app the click opens and for `nagi notify open` the pointer stays; so it does for an app's key, the
    dock and `nagi window focus`, which still have that problem.
  - The card or the panel going away makes Hyprland focus the window under the pointer: changes in the first
    150 ms are taken for that, and the focus goes back where it belongs.
  - Two quick clicks are one: for the system's double click interval an invisible layer
    on every screen (`shell/notifications/ClickGuard.qml`, `nagi-click-guard`) takes the second, which would land on
    the window or the card below, or inside the app when the pointer went to it. Its going is the same as the card's (the 40 ms after its `closelayer`).
  - Web apps: one installed by Chromium itself notifies with its own desktop entry. A `--app=` window (Nagi's web apps)
    notifies as the browser, with the site first in the body: an installed web app of that very site is the one
    meant when it has a window; else the browser is focused. **Limits**: a tab of that site in the browser
    can't be told from its web app, nor two web apps of one site (the last used); Firefox doesn't say the site.
