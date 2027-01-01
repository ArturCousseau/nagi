**Read when** the task touches `default/hypr/`, a keybind, `nagi keys`, `nagi launch` /
`nagi media`, how the session's Hyprland config is loaded, or `nested start --base`.

# Hyprland base config

`default/hypr/`: the whole config of a Nagi session, plain `hl.*` calls, one subject per
file. This is what the real session loads; changes are tested first with
`Hyprland --verify-config` and in nested `--base`.

## Loading

The user's main config (`~/.config/hypr/hyprland.lua`, written by `install.sh`, `install.md`) is
one line: `dofile("<repo>/default/hypr/hyprland.lua")`, by full path. **A file, not a
symlink**: the entry point finds the repo from the path it was loaded by, and hyprmoncfgd
adds its include line to the main config, which must never be a file of the repo.

Order:

1. `env`, `monitors`, `displays`, `input`, `look`, `animations`, `windows`, `bindings`, `autostart`
2. `~/.config/hypr/user.lua` (personal), if there: what the Settings pages don't cover
   (binds, rules)
3. `<config>/hypr/app-modes.lua` (`nagi app mode`, "Floating or tiling per app" below), if there:
   after `user.lua`, so a choice isn't undone by an older rule there
4. `<config>/hypr/settings.lua` (`nagi settings`), if there: **last, the pages always win**

2 to 4 run under `pcall`: an error prints a line, shows a Hyprland notification and stops
only the rest of that file. `<config>` is `$NAGI_CONFIG_DIR`, else `~/.config/nagi`.
`$NAGI_HYPR_USER_DIR` replaces `~/.config/hypr` (for `user.lua` and
`hyprmoncfg-monitors.lua`): tests only.

**Rule: the repo never edits `~/.config/hypr/user.lua`.** `install.sh` copies
`user-template.lua` there only when there is none.

**A change here counts only after `hyprctl reload`** (or a new session): Hyprland keeps running what it read. A merge or an
update that touches `default/hypr/` needs one; until then the old binds stay, silently (47b's drag "did not work" for
that alone). `hyprland.lua` notes when it was read (`nagi_loaded`); `nagi doctor` (`hypr-loaded`) compares it with the files.

## What goes where

| File | What |
|---|---|
| `hyprland.lua` | entry point: finds the repo (global `nagi_path`), the load order |
| `space.lua` | keeps the bar's and dock's space while the shell restarts ("The shell restarts", below); first, as it notes the config's workspace rules |
| `env.lua` | session variables: `NAGI_PATH`, `NAGI_HYPR=1`, `bin/` in `PATH`, `default/share` in `XDG_DATA_DIRS`, cursor, Wayland for Qt / GTK / SDL / Mozilla / Electron; XWayland unscaled; the graphics card's ("Graphics card", below) |
| `monitors.lua` | any screen preferred / auto; then `hyprmoncfg-monitors.lua` if there |
| `displays.lua` | where workspaces go (tasks 41b, 47c, `monitors.md`): keeps the main ones on the main display and the others with a monitor on theirs, else on the next monitor; keeps the focus through a monitor change; the first focus at login |
| `input.lua` | neutral defaults (layout `us`) of the options the Input page shows; `misc.middle_click_paste = false` (35b: the middle button pastes nothing, selecting still fills the primary selection; Settings › Input turns it on; `nagi doctor` says so when it is on) |
| `look.lua` | the theme's windows ("The theme's windows", below), native borders (active = theme `color.active` or its accent, read from the active theme's `theme.json`, `appearance.theme` of settings.json; `nagi theme set` reloads; missing: magenta), layout, `decoration`, `misc`, `ecosystem` |
| `animations.lua` | animations (the shell's layers fade in and out with them, some 200 ms; the `selection` layer doesn't), the minimize fade rule (`windows.md`); nested's default mode loads it too |
| `windows.lua` | window rules (the settings window, the installers' terminal and the floating TUIs float), the dialog tag and `nagi_app_float` ("Floating or tiling per app"); nested's default mode loads it too |
| `bindings.lua` | every bind, each with a `description`; each action Nagi has is a `nagi` command |
| `autostart.lua` | the session's environment, the polkit agent, the shell, the clipboard, a check that `hyprmoncfgd` runs ("Session", below). Lock before sleep: `bin/nagi-logind`, a child of the shell |
| `fallback.lua` | emergency config for the TTY, depends on nothing else: terminal, close, leave, workspaces 1–4 |
| `user-template.lua` | the commented model of `user.lua` |

## The shell restarts

`space.lua` (52d): from the end of one shell to the next one on the screen, no window moves, on any monitor. It is on
Hyprland's side, so it is the same for `nagi shell restart`, a crash and a KILL.

- A `nagi-bar` or `nagi-dock` layer closes: `layer.closed` comes before Hyprland takes the space back, and what that monitor
  had there becomes wider outer gaps (a workspace rule per monitor, selector `m[X]m[X]`, and one more for each rule of the
  config that has gaps of its own). No monitor rule is touched.
- The new one opens: its edge is let go in the same round of events (the dock's on every monitor), so the two never add up.
  Another size or mode: the windows adjust once, then.
- **The shell's half**: the bar and the dock ask for their space with their first picture (`exclusiveZone` is 0 until
  Hyprland gives the window its width). Asked for before, Hyprland reserves it at once and with no event. A new layer that
  reserves space on those edges does the same, and goes into `EDGE`.
- Let go: the new bar and dock, 10 s with no shell (`LIMIT`), `nagi shell stop` (`nagi_space_release()`), a reload (Hyprland
  drops the rules), a monitor that goes, the end of the session. `systemctl --user stop nagi-shell` by hand: after the 10 s.
- The focus: a shell that ended with a view open (launcher, overview) had the keyboard; the window that had the focus gets it back.
  Only then, the window under the pointer may end up next in the Alt+Tab order (Hyprland focused it for a moment).
- Locked: `misc.lockdead_screen_delay` is 0 from the shell's end to 2 s after the new bar. With Hyprland's 1 s, the windows
  showed for some 200 ms between the new shell asking for the lock and its first picture.
- Not covered: the config's gap rules for named workspaces; a hidden workspace with a fullscreen window is laid out when shown.
- `tests/nested/restart.test.mjs` (opt-in) reads the windows every few ms through restarts, kills, stops and reloads.

## Graphics card

`gpu.lua` returns the variables an NVIDIA card needs, `env.lua` sets them (and `autostart.lua` hands them to D-Bus and systemd). Read from
`/sys` each time the session opens, no process: a card can be swapped. Before `user.lua`, which wins. The greeter's Hyprland has
its own copy (`greeter-files.sh`). No NVIDIA driver in use (AMD, Intel, nouveau, a virtual machine): no variable at all.

| Variable | When | Why |
|---|---|---|
| `GSK_RENDERER=gl` | the nvidia driver is in use | GTK 4's Vulkan picks the NVIDIA card first: blank windows, and on a hybrid laptop a card that never sleeps |
| `LIBVA_DRIVER_NAME=nvidia` | the screen is on the NVIDIA card | video decoding (`libva-nvidia-driver`) |
| `__GLX_VENDOR_LIBRARY_NAME=nvidia` | the same | OpenGL of XWayland apps |

"The screen is on it": no connected screen on any other card; no screen seen anywhere: the card the machine started with. `NVD_BACKEND` is
left out: `direct` is its default. Hyprland's wiki names no variable any more (Dec 2026); these come from the drivers' own docs. More than
one card: Hyprland chooses (`AQ_DRM_DEVICES` in `user.lua` changes it).

## Session

Started once, by `autostart.lua`:

**A command given to Hyprland (`hl.exec_cmd`, `hl.dsp.exec_cmd`) never begins with `[`**: it takes that for window rules (`[float] kitty`), cuts
up to the first `]` and logs nothing (61a). Use `test …` or `if [ …`; a test that runs one passes it through `tests/hypr-exec.mjs`.

| Piece | How |
|---|---|
| environment | `dbus-update-activation-environment --systemd`: D-Bus and the user's systemd get Nagi's variables with the display's (Hyprland and uwsm hand over only the latter). Nested (`NAGI_NESTED=1`): without `--systemd`, its private bus only. Done before the units below |
| polkit | `hyprpolkitagent.service` (enabled by `install.sh`, started here too): the fallback; the shell of `nagi-shell.service` takes over and stops it (`polkit.md`). Never nested |
| shell | `nagi-shell.service`, else directly (`install.md`) |
| portals | D-Bus activated, no line here. The choice: `default/xdg-desktop-portal/hyprland-portals.conf` (Hyprland's: screen sharing, screenshots; GTK's: the rest, and the file chooser until `nagi default-app set files` changes it, `system.md`; secrets: gnome-keyring) |
| keyring | `gnome-keyring-daemon.socket` (user unit, enabled by `install.sh`); PAM opens it at login (root step) |
| clipboard | `wl-clip-persist --clipboard regular` keeps a copy after its app closes. History: `nagi-clipboard.service` (`clipboard.md`); never nested (it would replace the outer one) |
| wallpaper | the shell's own background layer (`shell/wallpaper/`, `nagi theme wallpaper`, `theme.json`), only with `NAGI_HYPR=1` or `NAGI_NESTED=1` |

## Keys

`SUPER + SPACE`: `nagi launcher toggle` (the launcher's root);
`SUPER + SHIFT + SPACE`: the Nagi menu (`launcher toggle nagi`), `SUPER + CTRL + C` its Capture list; `SUPER + A`, `V`, `D`,
`SUPER + SHIFT + S`: the launcher's Applications, Clipboard, Downloads, Screenshots; `SUPER + TAB`: overview; `ALT + TAB`: alt-tab.
**HYPR = `CTRL + ALT + SUPER`** on one key (a remapped Caps Lock) is optional: no default uses it (49a, "Schemes" below). Written and read everywhere ("HYPR + X"), but
drawn as one key cap only while the hyper scheme is in use: one of its six is on its HYPR key (`usesHyper`); else the three keys (49b).
The launcher's keys go through the global `nagi_launcher("<ext[/cmd]>")` (47b2): an event on Hyprland's socket (`nagi-launcher,toggle,<key>`),
no process. With no `nagi-*` layer (the shell is stopped) it runs the command and, if that fails, a Hyprland notification says so.
Alt-tab's and the overview's keys go the same way (52c, `default/hypr/switcher.lua`, loaded by `bindings.lua`; `windows.md`). Its globals, also for `user.lua`:
`nagi_alttab(back, app)`, `nagi_overview(keys, back)`, `nagi_focus("l")`, `nagi_swap("l")`, `nagi_resize(dx, dy)`, `nagi_power_menu()`: a bind of yours
that focuses, swaps or resizes acts on the overview's selected window only through them. No timer is made while the config loads (`--verify-config` dumps core on one).

Three ids have no key by default (49b): `browser-alt`, `window.close-alt`, `window.pseudo`.

`docs/keys.md` is generated from the defaults (`nagi keys --markdown --defaults`; a test
compares them): regenerate it after changing a description or a bind. `nagi keys [--json|--markdown|--caps <description>]` reads `hyprctl binds -j`
(`shell/services/js/keys.js`, `bin/nagi-keys.mjs`). Binds by `code:` come back from
Hyprland with a `keycode` and no key (0.56.2: neither): the description must name the key. Digits are bound by
keysym (`SUPER + 1`) so they show.

Commands the binds use that exist for them: `nagi launch terminal|browser|files|editor|apps`,
`nagi media play-pause|next|previous` (MPRIS over `busctl`), `nagi record toggle`.

## The theme's windows (53a)

`look.lua` reads the `window` group of the theme in use (`tokens.md`); `nagi theme set` and `accent set` reload.

- A theme of Nagi's: read in Lua (its accents too), no process, so the login waits for nothing. A user's: `nagi theme resolve`
  (one node, some 60 ms). Broken, gone or without the group: Nagi's values.
- `user.lua` and the Settings pages load later and win: a `rounding` in `user.lua` hides the theme's.
- `blur` is one number: `size` is it, `passes` 1, 2 from 4, 3 from 7.
- `fullscreen_opacity` is 1, and the settings and camera windows are always whole (`nagi-opaque`). That rule is in `look.lua`,
  before `animations.lua`: the last opacity rule wins, and the minimize fade (`0 override`) must.
- `space.lua` reads the gaps from Hyprland, so any `gapsOut` is kept through a shell restart.

## Testing

- `Hyprland --verify-config -c "$PWD/default/hypr/hyprland.lua"` (and `fallback.lua`,
  `user-template.lua`), with `NAGI_HYPR_USER_DIR` and `NAGI_CONFIG_DIR` set to test folders:
  without them it reads yours. No screens there: no timers (0.56.2 segfaults on one).
- `dev/bin/nagi-dev nested start --base` (`nested.md`).

## Appearance

Dark by default (task 31): `env.lua` sets `QT_QPA_PLATFORMTHEME=qt6ct` (passed to D-Bus and
systemd by `autostart.lua`, and set by `nagi shell run` without it); GTK comes from gsettings
and `~/.config/gtk-*` (`install.md`). `input.accel_profile` is never set to `""`: Hyprland
rejects it (`HYPR_UNSET_WHEN_EMPTY`, `shell/settings/js/values.js`).

## Floating or tiling per app

`auto` (no entry: the app, Hyprland or Nagi's rules decide), `float` or `tile`, per desktop id, in
`<config>/app-modes.json`; format and logic in `shell/services/js/appmodes.js`:

```json
{ "apps": { "org.example.App": "float", "other": { "mode": "float", "size": "1000x700", "classes": ["Odd"] } },
  "classes": { "a-window-with-no-desktop-file": "tile" } }
```

`bin/nagi-app-mode.mjs` (`nagi app mode|modes`, one writer at a time) writes `<config>/hypr/app-modes.lua`
from it and runs it in the running Hyprland (`hyprctl eval`): **never a reload**, which
redraws every window. The file turns its earlier rules off before registering the new ones. A hand edit: `nagi app modes apply` (the shell runs it when the file
changes). A broken file changes nothing and nothing can be chosen until it is fixed; it and an
unknown mode are a `nagi doctor` warning (`app-modes`).

**The rules.** The whole class, any capitals, escaped. `match.float = false` in each: it is asked
before the rules act, so a window Hyprland floats by itself (a parent, a fixed size) matches neither
`float` nor `tile`: dialogs keep their size and place, and **an app of fixed size can't be tiled**.
`float`: centred, the size the app asks for, at least 360×240, at most the monitor less 80×120
(`size` in the file instead, under the same cap), with `persistent_size` (Hyprland remembers the size by
class and title, **in memory**: until the session ends).

**Which classes.** Open windows the entry owns, the learned ones, `StartupWMClass`, the desktop id; a web
app with no `StartupWMClass`: the class Chromium gives its `--app` URL, and never a browser's. An entry
owns a window only by its whole id or `StartupWMClass` (never a part of a name). Another listed app with
one of the classes gets the same choice, and the command names it. `nagi app mode --active` takes the
focused window's app and stores its class; no entry owns it: the id in the process's uwsm scope
(`app-Hyprland-<id>-<hex>.scope`), if that app has no window under its own class; else the class alone.

**Not offered:** `Terminal=true` (its window is the terminal's: `nagi install tui`) and Nagi's own
windows. Nagi's floating TUIs are normally `float`, so their choice is `tile`.

**Open windows** change at once, except full screen, maximized, minimized, pinned and, for `tile`, the
dialogs (`windows.lua` tags them `nagi-dialog` as they open). Focus and workspace stay.

## The user's keys (46c)

Every bind of `bindings.lua` goes through `bind(id, keys, action, opts)`: the action is written
there only. An id (`launcher`, `window.close`, `volume.up`) is stable: never rename one, a
user's `keys.json` names it. `false` as id: read only (mouse, alt-tab, the grouped workspaces
and arrows). Keys `""`: no key until the user gives it one. SUPER + left button is a function (47b): over the launcher it drags the launcher
(`launcher-extensions.md`), elsewhere it is `window.drag()`. A new editable bind: a new id, a description, under its `category`.

- `<config>/keys.json`: `{ "<id>": { "keys": "SUPER + X" | "" (none), "on": false } }`. Only what
  differs from the default.
- A bind that follows another (`follows` in `nagi_binds`): the overview's key with SHIFT. It has no id, goes where
  `overview` goes, and gives way to anything else on that key (`bindings.lua`'s end, `follow` in `bin/nagi-keys.mjs`).
- **One system (49b)**: the launcher's commands are binds like the others, id `ext/cmd`. Nagi's own are in
  `bindings.lua`, section LAUNCHER, with the manifest's name (a test compares them; a new command: a line there).
  One of another extension (the user's, an extra's) has no default and is only in `keys.json`; `keys.lua` then
  has its `name` and `file` (the manifest) too, and `bindings.lua` binds it at its end while that file is
  there: an extension removed leaves no dead bind after a reload, `nagi doctor` says so and `nagi keys reset <id>` takes it out.
- `nagi keys set|on|off|reset|apply` writes `<config>/hypr/keys.lua` (`return { [id] = { keys, off } }`)
  and reloads Hyprland (only with `NAGI_HYPR=1` or `NAGI_NESTED=1`). `reset --all`: the launcher's commands too. `bindings.lua` reads it **before** binding (no `unbind`), in
  an empty environment. A missing or broken file, a wrong entry or an unknown id: the default is
  bound, `nagi doctor` (`keys`) says so.
- **A key the user chose wins over a default on it**, also a default that comes with an update, with only a reload:
  `bindings.lua` leaves the default out (it is bound after all if the user's bind could not be), and `resolve()` in
  `nagi-keys.mjs` mirrors it for the list and the doctor. Two of the user's on one key (only by hand): the second goes back to its default.
- A bind of `user.lua` on a default's key: both fire. `nagi doctor` (`keys`) names both and `nagi keys off <id>`.
- `nagi keys list [--json]`: Nagi's binds, the launcher's commands and `user.lua`'s binds, as
  they really are (`hyprctl binds -j`): a bind `user.lua` removed or replaced shows so, read only.
- Defaults as data: `lua bin/nagi-binds.lua <repo>` runs `bindings.lua` with a stand-in `hl`.
- `nagi keys caps`: the launcher commands' caps for its root, from the files alone (asked as soon as `keys.json` changes, before Hyprland reloads).
- Conflicts look at all three sources; combinations are `shell/js/combo.js` (one rule: a letter,
  digit or common key needs Ctrl, Alt or Super; F1–F24, Print, XF86 may stand alone).
- The repo never writes `user.lua`.
- `on` / `off` take several ids: one write, one reload; a key taken meanwhile stays off and is named (exit 1;
  `--json`: `{ ok, changed, refused: [{ id, name, reason }] }`).

**Apps (56b)**: id `app/<desktop id>` (`nagi keys set app/obsidian 'HYPR + O'`), only for an app that is installed (a
hidden entry isn't). `keys.lua` has its `name` and `file` (the .desktop), and the bind is made while that file is there.
- The bind is `nagi_app(id)`: Hyprland's event `nagi-app,<id, percent-escaped>`, read by `shell/services/AppKeys.qml`:
  no process on the way to a window. Shell stopped: `nagi app launch '<id>'`, which only opens. Id and name are
  data everywhere: `%q` in `keys.lua`, escaped in the event, quoted in the command (`tests/keys/apps.test.mjs`).
- What it does (`js/appmodes.js` `keyTarget`): no window, open; else its last used one, on any workspace, minimized too; one
  of its windows already focused, the next, in a steady order. `Terminal=true`: always opens.
- Whose window it is (`owns`): the class is the entry's id, its StartupWMClass, a class the "Floating or tiling" choices
  learned, a web app's own (`webClass`), or the entries' lookup gives that id. Never part of a name; a web app never takes its
  browser's window. An app whose class matches none always opens another window.
- An app removed: no bind, the row marked "Not installed" with a way out (`reset`), `nagi doctor` says so. `AppKeys` runs
  `nagi keys apply --changed` (writes and reloads only when `keys.lua` would differ) 3 s after a keyed app comes or goes.
- No key left: no entry, no row. An extension can't be called `app` (`js/manifest.js` `RESERVED_IDS`).

### Schemes (49a)

Six keys have two sets: `super` (the defaults) and `hyper` (`HYPER` in `bin/nagi-keys.mjs`), for who has HYPR.

| | `super` | `hyper` |
|---|---|---|
| Launcher (`launcher`) | `SUPER + SPACE` | `HYPR + SPACE` |
| Nagi menu (`nagi-menu`) | `SUPER + SHIFT + SPACE` | `HYPR + SHIFT + SPACE` |
| Applications (`apps/apps`) | `SUPER + A` | `HYPR + A` |
| Clipboard (`clipboard/clipboard`) | `SUPER + V` | `HYPR + SHIFT + V` |
| Downloads (`downloads/downloads`) | `SUPER + D` | `HYPR + SHIFT + D` |
| Screenshots (`screenshots/screenshots`) | `SUPER + SHIFT + S` | `HYPR + SHIFT + S` |

- `nagi keys scheme`: `super`, `hyper` or `custom` (then the six, one per line). No state of its own: it
  is read from the keys. `nagi keys scheme hyper|super` writes the usual `keys.json`;
  `super` only takes entries out. Twice changes nothing.
- Only a key that is on the other scheme's moves. One changed, removed or turned off by hand, or set in
  `user.lua`, stays and is listed. One whose new key is taken stays, is named on stderr, the others
  move, exit 1. A broken `keys.json`: nothing is written.
- Hyprland still on an older config (an update): it is reloaded first, else the old keys would look like `user.lua`'s.
- Super + Space as the layout switch key (`grp:win_space_toggle`) with a bind on it: `nagi doctor` (`space-key`)
  warns; the Input page doesn't offer it while the key is taken (`settings.md`).

### The older launcher.json (49b)

Until 49b the launcher's keys were `shortcuts` / `shortcutsOff` in `launcher.json`, bound by a generated
`<config>/hypr/launcher.lua`. `nagi keys migrate [--dry-run]` moves them to `keys.json`; `install.sh`, `nagi update` and the first
`nagi keys` that writes run it, `nagi doctor` (`keys`) says it is pending. Order: a copy of the four files in
`~/.local/state/nagi/keys-migration/<date>/`, `keys.json`, `keys.lua`, `launcher.json` without the two, `launcher.lua` removed, one
reload: stopped anywhere, the next run finishes it. The two files disagreeing on a command, or one broken:
nothing is touched, exit 1, and until it is fixed no launcher key can be written (`set ext/cmd`, `scheme`, `reset --all`).

## Workspace names (35a)

With `workspaces.style` `custom`, `settings.lua` also has one `hl.workspace_rule` per label
(`default_name`). It loads after `user.lua`, so it wins over a `default_name` there. A
workspace that already exists keeps its name until it is created again (a persistent one:
the next session); the bar's labels don't depend on the name.

## `Hyprland --verify-config` and timers (41b)

On 0.57.2 any `hl.timer` made while the config loads crashes `Hyprland --verify-config` (core
dump), also one made in a `config.reloaded` handler (verify fires it). The real start is fine.
So a timer is made at first use (`bindings.lua`'s ALT watch) or skipped when there is no
monitor (`displays.lua`'s `later`). Check with `Hyprland --verify-config -c <a file that
dofile()s default/hypr/hyprland.lua>` after touching any timer.
