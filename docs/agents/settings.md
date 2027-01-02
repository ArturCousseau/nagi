**Read when** the task adds or changes a behaviour option, `settings.json`, `Settings.qml`, how user config files are merged, `nagi settings`, or a settings page.

# Settings

## Settings

Behaviour options (not design: design is tokens) live in `settings.json`, read by the
`Settings` singleton (`shell/Settings.qml`): `default/nagi/settings.json` from the repo,
then `<config>/settings.json` on top, object by object at any depth (`{"osd": {"capsLock": true}}`
overrides only that key, `{"idle": {"battery": {"dim": 60}}}` only that time; arrays and plain
values replace). Live reload; missing user file = defaults; invalid JSON = warning, defaults.
`<config>` is `$NAGI_CONFIG_DIR` when set (tests), else `${XDG_CONFIG_HOME:-~/.config}/nagi`,
for `bar.json` and `applets/` too, in the shell and in `bin/nagi`.

| Key | Default | Use |
|---|---|---|
| `wallpaper` | `"nagi-horizon-ocean"` | a path, or the name of one of Nagi's; `""` is the theme's background color. In the user's file: the older place of the wallpaper, read only while `theme.json` has no `wallpaper` (`nagi theme wallpaper`, `theme.md`). The default is the last fallback, after the active theme's own |
| `appearance.surfaceBorders` | `true` | the thin border on panels, the menu, the dock, dialogs, toasts and the OSD (`Settings.surfaceBorders`, token `border.surface`, `components/SurfaceBorder`); Settings > Appearance > Surface borders |
| `appearance.accents` | none | the accent chosen for each theme that offers a list (53a): `{ "<theme>": "<accent>" }`. Set by `nagi theme accent set` / Settings › Appearance › Accent; read by `Theme.qml`, `look.lua` and `nagi theme` |
| `appearance.auto` | `{ "on": false, "light": "07:00", "dark": "19:00" }` | light and dark by the clock (63a, `theme.md`): `HH:MM`, 24 hours, not the same; a wrong one: nothing switches. Settings › Appearance or `nagi theme auto`; read by `ThemeAuto.qml` and `nagi-theme-auto.mjs` |
| `osd.workspace` | `false` | Workspace OSD (44d): the focused workspace's label, name and window count, shown when it changes. Off = only `nagi osd workspace` shows it |
| `osd.capsLock` | `false` | Caps Lock OSD. Off = no LED poll at all (`CapsLock` doesn't list or read the LEDs); `nagi osd caps` still works |
| `idle.ac` | `dim 240, lock 300, screenOff 360, suspend 0` | idle stages on AC, seconds since the last activity, `0` = off (see Idle in `lock-idle.md`). Not a number ≥ 0: warning, the default |
| `idle.battery` | `dim 120, lock 180, screenOff 240, suspend 600` | the same on battery (UPower `onBattery`); a change of power source switches sets live |
| `brightness.minPercent` | `5` | `nagi brightness` never goes below this % of the backlight's maximum (converted to brightnessctl's raw value, rounded up; 1 raw step is the absolute floor). Not 0–100: warning, 5. Read by `bin/nagi` (jq), not by the shell |
| `workspaces.style` | `"kanji"` | the workspace labels (bar, panel, alt-tab, overview): `"kanji"`, `"numbers"`, `"custom"` (`workspaces.labels`; none: the number) |
| `workspaces.layout` | `"monitors"` | the bar: one square per monitor, or `"list"` (1…`shown`, then any above in use) |
| `workspaces.shown` | `5` | the list's workspaces always there, 1–10 |
| `workspaces.ids` | none (1–10) | the workspaces there are, when not 1–10 (whole ids 1–99). Set by `nagi workspace add` / `remove` |
| `displays.primary` | `""` | the main display (task 41b, `monitors.md`): `"desc:<make model serial>"`, or a port for an output without a description. Set by `nagi display primary` / Settings › Displays › Main display, never by hand. Local only: it holds the serial, never in the repo, a test or a report |
| `displays.primaryWorkspaces` | `[1, 2, 3, 4, 5]` | the main workspaces (whole ids 1–99): on the main display. Personal ones (e.g. Q = 6, W = 7) go in the user's file |
| `displays.workspaceMonitors` | `{}` | each workspace's monitor (47c, `monitors.md`): `{ "<id>": "main" \| "second" \| { "monitor": "desc:…" or a port, "port", "model" } }`, over `primaryWorkspaces`. Set by `nagi workspace monitor` |
| `workspaces.labels` | `{}` | `{ "<id>": "<text>" }`, ids 1–10, up to 32 characters. With `style` `"custom"` they are also written to `<config>/hypr/settings.lua` as workspace `default_name`s |
| `clock.format` | `"auto"` | every clock: bar, lock, notifications, the launcher's dates, and the greeter from its copy (49d): `"24h"` (`14:00`), `"12h"` (`2:00 pm`) or `"auto"`: the system locale's (`LC_TIME`, else `LANG`), by its country (`shell/js/clock.js`); C, POSIX, none, or no country: 24h. Read by `Settings.clock.hour12` (applets/clock); the lock screen, the greeter and the notifications' times are always 24h |
| `clock.weekStart` | `"auto"` | the calendar's first column: `"sunday"`, `"monday"` or `"auto"`, as above (Saturday and Friday too; no locale: Monday). `Settings.clock.firstDay`, 0 = Sunday. `nagi locale clock\|week-start [--json]` says what Automatic is |
| `update.dotfiles` | `""` | a dotfiles repo of the user's (a path, `~` too): `nagi update` notes its commit and warns about uncommitted changes (`system.md`). `""`: none, nothing is looked at. `NAGI_DOTFILES` wins over it. Read by `bin/nagi-update`, not by the shell |
| `kit.preview` | `"on"` | whether an agent shows `nagi theme preview` / `nagi applet preview` before making a theme or an applet: `"on"`, `"off"` or `"ask"` (`theme.md`, 54a). Set by `nagi kit preview`; read by `bin/nagi`, not by the shell |
| `apps.terminal` | (none) | a terminal's desktop id (`nagi default-app set terminal`); none: the first found (`system.md`) |
| `thumbnails.maxLive` | `4` | live window captures (a copy on every frame) running at once, for every part of the shell (`ThumbnailGate`); one more is refused (the thumbnail stays still). The dock uses none (still frames only) |

The dock's `dock.json` (same merge) is in `dock.md`.

## The settings app

QML inside the shell, written from scratch (task 27a: the base; 27b the window; 27c monitors' data and commands; 27d the Displays page; 27e-a the system pages; 27e-b the Network and Bluetooth lists; 46a the redesign: grouped sidebar, the common pieces, General, Appearance, Date & time; 46b Network, Bluetooth, Sound, Power, Displays; 46c Shortcuts; 46d Keyboard & input, Default apps, Notifications). omarchy-settings-manager is only a reference for which
pages exist: nothing of it is copied.

### Files

| File | What |
|---|---|
| `default/nagi/settings-pages/<id>.json` | the shipped pages, one per file |
| `<config>/settings-pages/*.json` | the user's, merged on top by id |
| `shell/settings/js/pages.js` | merge, checks, lookup (pure, `tests/settings/`) |
| `shell/settings/js/values.js` | values, key paths, the Hyprland file (pure) |
| `shell/settings/js/nav.js` | sidebar, page path, search, keys, a row's `nagi` line (pure) |
| `shell/js/wifi.js` | the rules of the Wi-Fi model (`services/Wifi.qml`) shared by this page and the bar's Wi-Fi panel (41c, 47a): the live network over the last list, sections, order, 5 saved out of range + "Show all (N)", the headline's network (pure, `tests/shell/wifi.test.mjs`) |
| `shell/js/bluetooth.js` | the same for Bluetooth: groups, a device's state, the headline's device (pure, `tests/components/panel-rows.test.mjs`) |
| `shell/js/battery.js` | the battery's words, the panel's and the Power page's (pure, `tests/shell/battery.test.mjs`) |
| `shell/settings/js/xkb.js` | the keyboard layouts: `evdev.lst`, pairs, the `grp:` option, the picker's search (pure, `tests/settings/xkb.test.mjs`) |
| `shell/settings/js/lists.js` | the Network and Bluetooth lists: order, a line's state, its commands (pure, `tests/settings/lists.test.mjs`) |
| `shell/settings/js/applets.js` | the Bar page's lists: order, where an applet can go, why one doesn't load (pure, `tests/settings/applets.test.mjs`) |
| `shell/settings/*.qml` | the window (below) |
| `bin/nagi-settings.mjs` | files and commands behind `nagi settings` (needs node) |

### Commands

- `nagi settings open [page]`: opens the window (shell IPC `settings open`), or brings it to
  the workspace in view, focuses it and shows the page. No page: the one shown last (first time: General). An
  unknown page warns and opens anyway (exit 0). `nagi about` (no argument) is `settings
  open about`.
- `nagi settings close`; `nagi settings status [--json]`: open, page, path, search, the
  page's values and refused changes.
- `nagi settings values <page>`: JSON, every row of the page that holds or shows a value:
  `{ "<row>": { value } | { value: null } (not set) | { error } | { unavailable: "<cmd>" } }`
  (command rows run at once, in parallel); a row with `detailCommand` also gets `detail` (its
  output's first line, when it printed one); a button with a `detailCommand` is read too
  (its state, e.g. Apply Nagi colors to apps). A select also gets `options` when they come from
  its `optionsCommand` (an empty list stays `[]`), or when its value isn't one of them (the
  list plus `{ value, label: "<value> (current)" }`); a failing `optionsCommand`:
  `optionsError` and `options: []`. The window reads a page with this one call.
- `nagi settings pages [--json]`: the merged, checked pages (`--json`: the whole definitions).
- `nagi settings get <name>`: stdout is the value as it applies (default + user): toggles
  `on|off`, lists and objects as JSON. A key nobody set and with no default: empty stdout,
  "is not set" on stderr. `get` reads any key of the known files; `set` only a row's.
- `nagi settings set <name> <value>`: checked against the row, then written (or the row's
  `set` command run). Refused with the reason, exit 1.
- `nagi settings reset <name|page>`: the keys leave the user's file (objects that empty go
  too), so the default applies; a command row runs `set` with its `default`, and is left
  alone without one. It doesn't ask: a window offering it must.

`<name>` is a key (`dock.autohide`, `settings.osd.capsLock`) or, for a row that runs
commands, `<page>.<row>` (`notifications.dnd`).

### A page

```json
{ "id": "dock", "title": "Dock", "kanji": "埠", "icon": "dock", "order": 51,
  "group": "shell", "tint": "blue",
  "sections": [ { "id": "behaviour", "title": "Behaviour", "rows": [
    { "id": "magnify", "type": "toggle", "label": "Magnification", "key": "dock.magnify" } ] } ] }
```

| Field | Use |
|---|---|
| `id` | lowercase letters, digits, `-`; the file's name when missing |
| `title` | required, English |
| `kanji` | optional, decoration only |
| `symbol` | `true`: no title header; the page's first section draws the Nagi symbol and the name (About, `view: "about"`) |
| `icon` | an icon name of the shell (as in `menu.json`), or `mark:<character>` (About's 凪) |
| `tint` | the icon's color: `neutral` (default), `blue`, `cyan`, `purple`, `green`, `orange`, `yellow` (`color.tint*`). No red: that is "active" |
| `group` | the sidebar's group: `system`, `shell`, `nagi` (last, after a line, no label). Missing: the end of System. A sub-page is in its parent's |
| `order` | number, ascending, inside the group (missing: 1000; ties by title) |
| `parent` | optional: the page it sits under (unknown: top level, a warning). No shipped page has one since 46a; a user's still works |
| `keywords` | optional list: more words the search finds the page by (its older names) |
| `view` | a page with its own UI: `"bar"` (BarView), `"displays"` (DisplaysView, `monitors.md`). A page with an unknown view and no rows says "This page has nothing to show." `"network"`, `"bluetooth"` (27e-b): the page's sections stay, the view is drawn at the end of the first one (below). A **section** can have `"view"`: `"wallpaper"` (Appearance), `"audio"` (Sound), `"battery"` (Power), `"layouts"` (Keyboard & input), and since 46e `"pinned"` (Dock), `"about"` and `"doctor"` (About), since 47c `"workspaceMonitors"` (Workspaces): drawn at its end; it gets the section's rows marked `inView: true` and draws them itself (their ids still answer `get` / `set`) |
| `command` | the `nagi` line shown in the header (default `nagi settings open <id>`) |
| `sections` | `[{ id, title?, requires?, when?, rows }]` (`when`: as a row's, below); a section without usable rows isn't shown. Section ids are unique in a file (a twin merges into the first). `requires` goes onto each of its rows |
| `refresh` | optional, seconds > 0: while the page is shown, the window reads its values again this often (stops on another page or when closed; skipped while a change is being written). Sound 2, Power 10, Network 5, Bluetooth 5 (their lists too) |

The sidebar (46a): **System** General 10, Appearance 20, Shortcuts 30, Keyboard & input, Displays, Network,
Bluetooth, Sound, Power, Date & time, Default apps, Notifications · **Shell** Bar & applets,
Workspaces, Dock, Capture · a line · Advanced, About. A page without rows is not shipped.
There is no System page. Since 27e-a every page has rows; their commands are in `system.md`:

| Page | Sections and rows |
|---|---|
| Bar & applets (`bar`, view bar) | the applets by part of the bar (BarView, below) |
| Workspaces | On the bar: Labels, Layout, Always in the list (`when` layout = list) · Monitors (view `workspaceMonitors`, `WorkspaceMonitorsView`: a line per workspace with its monitor and ×, its label too in the custom style, then Add workspace; reads `nagi workspace monitor --json`; its rows `label1`–`label10` are `inView`, for search and `nagi settings`) |
| Dock | Behaviour: Autohide, Magnification, Magnification size (`when` on), Monitor (`nagi dock monitors`) · Minimized windows · Pinned (view `pinned`; no rows) |
| Capture | Screenshots: Folder, Also copy to clipboard, Freeze the screen · Recordings: Folder, Also copy to clipboard, Camera window, and `when` it is on Camera (optionsCommand), First corner, Size, Mirror (`settings.capture.*`, `capture.md`) |
| Advanced (46e) | Shell: Restart the shell · Snapshots: Create snapshot (`prompt`), Btrfs Assistant (`optional`) · Updates: Dotfiles folder (`settings.update.dotfiles`) · Logs: Shell log |
| About | Version, Commit, License (view `about`) · System: Quickshell, Operating system, Kernel, Hyprland · Diagnostics (view `doctor`) · Updates: `nagi update last`, Update now · Links: Repository |
| Network (view network, refresh 5) | (requires nmcli): Wi-Fi toggle, then the list (NetworkView) · Other: Wired, Airplane mode (rfkill). Header: `nagi wifi list` |
| Bluetooth (view bluetooth, refresh 5) | (requires bluetoothctl): Bluetooth, Discoverable (detail from `nagi bluetooth visible-as`), then Connected / Paired / Available (BluetoothView). Header: `nagi bluetooth devices` |
| Sound (refresh 2) | Output / Input (view audio, `AudioView`): Volume 0–100 step 5, then Device as a list (optionsCommand, pactl), then Mute (wpctl) |
| Keyboard & input (`input`) | Layouts (view layouts, `LayoutsView`; "Keyboard layouts" below): Layouts and Layout variants (text, `kb_layout` / `kb_variant`), Keyboard options (`kb_options`; not drawn), Switch layout (`nagi keyboard switch-key`) · Keyboard: Repeat rate 10–100/5, Repeat delay 150–1000/50 · Touchpad: Natural scroll, Tap to click, Disable while typing · Pointer: Sensitivity −1–1/0.1, Acceleration (Default "" / Adaptive / Flat), Middle-click paste. All `hypr.input.*` but the last (`hypr.misc.*`) |
| Power (refresh 10) | Battery (requires upower; view battery, `BatteryView`): Level, State, Health drawn as one row · Profile: Power profile (optionsCommand, powerprofilesctl) · On power / On battery: Dim, Lock, Screen off, Suspend (`settings.idle.ac\|battery.*`: Never, 1, 2, 3, 4, 5, 6, 10, 15, 30 min) |
| Shortcuts (`view: "shortcuts"`) | every shortcut, in groups that open and close (below) |
| General | Hotkeys: Launcher, Nagi menu, Settings (`keys` with `bind`: record, ↺), All shortcuts (link) · Language: Language (LANG) · Session: Lock screen after (link to Power, detail `nagi idle lock-after`) |
| Appearance | Theme: the themes, Nagi's and the user's (`style: "themes"`, `theme.md`), Accent (only with a theme that offers a list), Apply Nagi colors to apps, Icon theme, Folder color, Surface borders · Wallpaper: WallpaperView |
| Date & time (`datetime`) | Time zone (optionsCommand, timedatectl), Clock, First day of week (`settings.clock.*`; Automatic first, the detail says what it is here: `nagi locale clock\|week-start`) |
| Default apps | Apps: Web browser, Terminal (`settings.apps.terminal`), Files, Text editor, Images, Video, Music, PDF, Mail (optionsCommand + `nagi default-app`), all `style: "menu"` with the apps' icons; the first four's detail is the key in use (`nagi keys opens <id>…`). Setup: "Set up apps…" (`nagi apps setup --terminal`), Terminal shell (detail `nagi login-shell`; "Change shell…", `nagi login-shell setup --terminal`) |
| Notifications (refresh 5) | General: Do not disturb · History: Send a test notification, Clear history (`count`: `nagi notify count`) |

### Rows

Every row: `id` (unique in its page), `type`, `label`; optional `detail`, `detailCommand` (a
`nagi …` line: its output replaces `detail` in the window; failing or empty: `detail`), and `requires:
["cmd", …]` (commands that must be in `PATH`; one missing: the row shows, off, detail
"Needs <cmd>", no control; `values` gives `{ unavailable }`, `get` / `set` refuse it). With
`optional: true` a row whose command is missing isn't on the page at all (Btrfs Assistant).
`hardware: "battery" | "bluetooth" | "wifi" | "camera"` (51a; a row, a section or a page): not in the window on a machine without it (read
from `/sys`, `NAGI_SYSROOT` in tests); a page's `view` and `command` go with its first section.
`when: { row: "<id>", is: [<value>…] }` (46e, a row or a section): shown only while that row of the
page has one of those values. Hidden isn't gone: `get` / `set` take it, its value stays, and search
finds it: it lands on the row that would show it (`Nav.shows`, `Nav.landing`).
`enabledWhen: { row, is }` (63a; Light from, Dark from): the same test, but the row stays, dimmed and not to be used
(`Nav.enabled`); `set` still takes it. A toggle's values are `"on"` and `"off"`.

| `type` | Holds a value | Fields |
|---|---|---|
| `toggle` | yes | `key`, or `get` + `set`. Takes `on|off|true|false` |
| `select` | yes | the same, and `options: [{ value, label }]` (string, number or boolean), or `optionsCommand`: a `nagi …` line printing that list as JSON (read with the values; `set` checks against it). Optional `emptyLabel`: shown when the list is empty (the row is off). `hideEmpty: true` (53a; Accent): with an empty list the row isn't there. `style: "themes"`: drawn as miniatures (ThemesControl); `"menu"`: always a box with a menu. An option of an `optionsCommand` may have an `icon` (icon theme name or path, "" = the generic one): shown before its label (`AppIcon` through `AppIcons`, as the dock). `automaticCommand` (47d; Terminal): a `nagi …` line printing what applies while nothing is chosen, shown as "foot (automatic)" (`values` gives it as `automatic`) |
| `slider` | yes | the same, and `min`, `max`, `step` (a value must be a step from `min`; with `fine`, 53b, a step of that: what a drag on a smooth level bar sets, while the keys and the wheel go by `step`). `themeValue: "<group>.<token>"` (47d; the dock's Magnification size): the theme's value, shown while the setting is unset, and where its first step starts |
| `text` | yes | the same, and optional `allowEmpty`, `maxLength`, `pattern` (whole value) |
| `folder` | yes | as `text`; drawn as its path in the detail (`~` for the home folder) and "Change…", the system's folder picker (FolderControl). `values` gives the path as `detail`, and `absent: true` when the folder isn't there (`warning`: "not there yet, it is made when first used") |
| `link` | no | `page` (a page id) or `command` |
| `button` | no | `command`; optional `buttonLabel`, and `confirm: { title, button, detail?, destructive? }`: the window asks first. Anything destructive has one; `destructive: false` (47d; Restart the shell): it deletes nothing and doesn't end the session, so the dialog's button is the neutral main one. `count: { command, none, one, many }` (46d): `command` prints how many things it acts on; the detail says it (`{count}` in `many`), at 0 the row is dimmed and the button does nothing. `prompt: { placeholder, maxLength? }` (46e): a text box before the button; what is written is the command's `{value}` word, one argument; empty: the button is dimmed. `detached: true`: the command ends the shell, so the window doesn't wait for it |
| `keys` | read only | `command` (`nagi keys --caps <description>`: the binds with that description as lists of caps, `[["Super","Space"]]`; `HYPR` is one key only in the hyper scheme, hypr.md). None: "Not bound" With `bind: "<id>"` (46c): the control records that shortcut (`nagi keys`). |
| `info` | read only | `command` (its output) or `key` |

- `search: false`: the row isn't a search result (one its view doesn't draw).
- `key`: `<file>.<name>[.<name>…]` (a name may be a number), file `settings`, `dock` or `hypr`
  (`<config>/<file>.json` over `default/nagi/<file>.json`).
- `get` / `set` / `command`: a `nagi …` line, nothing else. Words and quotes, no shell.
  `set` has a `{value}` word, replaced by the checked value as one argument. `get` prints
  the value as `set` would take it.
- `default`: only on command rows, what `reset` sets. A key row's default is the repo file.
- A `set` on `settings.idle.*` that leaves a set (ac / battery) out of order is refused with
  the reason: the stages that are on (not 0) come dim ≤ lock ≤ screen off ≤ suspend
  (`Values.idleOrderError`). So is a `settings.appearance.auto.light` or `dark` that isn't `HH:MM` or is the other's
  (`Values.autoTimeError`).
- A new key needs its reader (`Settings.qml`, `DockConfig.qml`…) and, unless "absent" means
  something, its default in `default/nagi/<file>.json`. Never a design value: those are tokens.
- A row that doesn't pass these checks is dropped with a warning.

### User pages

Merged by id, as `menu.json`: a known page, section or row id changes that one (a row is
found in any section of its page), its fields override; `hidden: true` takes it out;
`after: "<id>"` moves it ("": first); a new id is added at the end. Giving a row a `key`
drops its `get` / `set`, and the other way round. An invalid file: a warning, ignored.

### The old page `language` (46a)

It was split into General and Date & time; `ALIASES` in `pages.js` keeps the id alive:
`nagi settings open language` opens General; `get` / `set` / `reset` take
`language.timezone` and the others, `values language` and `reset language` its four rows; a
user page with the id `language` is split the same way (its rows change the row where it is
now, `hidden` hides what came from it, a new row or section stays; its title, kanji… are ignored with a
warning); `parent: "language"` means General. To rename a page again, add an alias there.

### Writing

- Atomic (temp file in the same folder, renamed), through symlinks (a config kept in
  dotfiles stays a link). Every other key is kept; the file is re-indented (2 spaces).
- An invalid user file is never replaced: the write is refused.
- One `set` / `reset` at a time (`$XDG_RUNTIME_DIR/nagi-settings.lock`).
- The shell isn't told: whoever reads a file watches it (`Settings`, `DockConfig`).

### Hyprland overrides

Keys `hypr.<section>.<option>` live in `<config>/hypr.json`; each write regenerates
`<config>/hypr/settings.lua` (one `hl.config` table, then one `hl.workspace_rule` per custom
workspace label, then the main display's global `nagi_display` and one persistent rule per main
workspace, `displayRules`), which is never read back or edited by hand. A write to `settings.json`
regenerates it too, and writes and reloads only when the file comes out different. The user's main Hyprland config is never touched. Nagi's base config
(`default/hypr/hyprland.lua`, `hypr.md`) loads that file last, after its defaults and
`~/.config/hypr/user.lua`: the pages always win. Nested's default mode loads it too.
`nagi settings` runs `hyprctl reload` only with `NAGI_HYPR=1` (the base config sets it) or
`NAGI_NESTED=1`. The key path is the option's: `hypr.input.touchpad.natural_scroll`
is `input:touchpad:natural_scroll` (checked on 0.56 with `hyprctl getoption`).

A `hypr` key the user didn't set shows **Hyprland's live value** (`hyprctl getoption <option>
-j`, read only; `[[EMPTY]]` is ""), in `values` and `get`; `reset` takes the key out of
`hypr.json`, so the live value shows again. There is no `default/nagi/hypr.json`: no design
values for Hyprland in the repo. The Input page (27e-a) is the first with `hypr` keys. An
empty `input.accel_profile` ("Default") is left out of `settings.lua`. Its Pointer section has
"Middle-click paste" (`hypr.misc.middle_click_paste`, 35b): off in the base config
(`default/hypr/input.lua`, and nested's own), on only when the user turns it on here.

### Keyboard layouts (46d)

`nagi keyboard list|available|add|remove|move|switch-key` (`cmdKeyboard` in `nagi-settings.mjs`,
rules in `js/xkb.js`; commands in `system.md`).

- **Pairs**: `kb_layout` and `kb_variant` are always written together, one write, as many
  variants as layouts (`us,br` + `intl,`). So `nagi settings set` of either one writes both:
  new layouts keep the variant they had; more variants than layouts is refused. `reset` of
  either takes both out of `hypr.json` (then `user.lua` applies). At most 4 (XKB), never none.
- **Names**: `/usr/share/X11/xkb/rules/evdev.lst`. A variant it lacks (`br abnt2`, only in
  `symbols/br`): "Portuguese (Brazil), ABNT2"; an unknown layout, or no file: the codes.
  `add` takes what is in the rules or is a section of `symbols/<layout>`.
- **Switch key**: only the `grp:` part of `kb_options` changes, in its place. Words `none`,
  `alt+alt`, `super+space`; another `grp:` in use is offered too, by XKB's name.
  `super+space` is offered only when `nagi keys who "SUPER + SPACE"` finds nothing: with the default keys the launcher
  has it (49a). Already in use with the key taken: `nagi doctor` (`space-key`) warns.
- **The layout in use stays in use**: a new keymap starts Hyprland on its first layout, so
  after the reload `hyprctl switchxkblayout all <n>` goes back to the pair that was active
  (removed: the first).
- **Login screen**: the greeter keeps the keyboard of its installation
  (`/usr/local/share/nagi-greeter/machine.lua`); layouts different from it: one line on the page
  with `nagi greeter install` (it prints the sudo command).
- Tests: `NAGI_XKB_DIR` (`rules/evdev.lst`, `symbols/`), `NAGI_GREETER_SHARE`.

## The window

`shell/settings/`, task 27b. Redesigned in 46a in two arrangements, `layout.settings` `plain` (Shizuka) and
`akane` (`tokens.md`): the theme changes looks only, never contents, order or commands.

- **A toplevel**: Quickshell `FloatingWindow`, title "Settings", class `nagi-settings`
  (`//@ pragma AppId` in shell.qml, which names every toplevel of the shell: only this one),
  with `default/share/applications/nagi-settings.desktop` ("Nagi Settings"; `env.lua` and
  `nagi shell run` add `default/share` to `XDG_DATA_DIRS`), so it
  shows in alt-tab and the dock and can be moved, resized, tiled. Opens at
  `settings.width × height`, less where the focused monitor's free area (`hyprctl monitors`: without the bar and
  a dock that reserves room) doesn't have it, `settings.screenMargin` each side (`Nav.freeArea`,
  `fitSide`; measured once per `open`, so a resize by hand stays; the size isn't remembered).
  Never smaller than `minWidth × minHeight` (less on a monitor without that room).
  When its monitor changes while it is open (scale, size, another monitor; `SettingsWindow._fit`,
  `Nav.refit`), it goes back inside the free area, shrinking only a side that is too long. One that
  fits keeps its size and place, so it doesn't grow back; a tiled or full screen one is Hyprland's.
  `default/hypr/windows.lua` makes it float, centred (loaded by the base config and by the
  nested session).
- **One**: shell.qml loads it while `SettingsState.open`. A second `open` finds it among
  `hyprctl clients` (this process's pid and the title) and brings it
  (`Windows.bring`: moved to the workspace in view, or restored there; the view stays). Closed by the compositor (dock, killactive): the state follows.
- **Data**: pages from `nagi settings pages --json` (again on every `open`, and when
  `<config>/settings-pages/` changes); values from `nagi settings values <page>` (again
  every `refresh` seconds on a page that has it); a select's options from
  `Nav.withOptions(row, entry)`; a change is
  `nagi settings set` (shown at once; refused: the old value comes back and the reason shows
  under the row in `color.warning`); one command at a time, in order. No "Apply" button.
- **Outside changes**: while open, `<config>/settings.json`, `dock.json`, `hypr.json`,
  `bar.json` and the folder are watched; a change reloads the page's values (150 ms debounce).
  Command rows (Do not disturb) are read when the page opens and after each change.
- **Sidebar**: Search, always in view; the rest scrolls by itself, the current page kept in view.
  The user (`$USER`) and the machine (`uname -n`), read at each `open`, never stored
  (`NAGI_TEST_USER` / `NAGI_TEST_HOST`, nested only: shots without the real names). Then the groups. An icon is
  `components/TileIcon`: a square in its tint, the glyph in `color.bg`, in every theme; the akane launcher's icons are the same piece (47b).
  A sub-page keeps its parent marked; its header: ←, the parents' titles (`off`, clickable) and "›", then its title.
- **Header**: title (`settings.titleSize`), kanji superscript; at the right in `font.monoSmall`
  the `nagi` line of the hovered or focused row (`nagi settings set dock.magnify on`), else
  the page's `command`.
- **The column** (58b; `Nav.columnBox`, in `SettingsState.column` from `SettingsState.pageWidth`, the one
  place every view takes it from): up to the opening size, `settings.columnWidth` at most, `contentPaddingX`
  from the left. In a larger window what is gained goes to the column until `settings.columnMax`, while it
  slides to the centre of the page: no jump at any width. The header goes with it. The sidebar keeps its
  width, a short page stays at the top. Every page has that same column, nothing wider: themes, wallpapers, the monitors'
  arrangement and the Shortcuts table too (only the akane's lines and its About go across the page). The themes fill it
  exactly, 4 in a row; the wallpapers' thumbnails grow a little to (`Nav.tileSize`: 5 in a row at 860).
  A resize keeps the scroll and the focus; the focused control stays in view, unless it was scrolled
  away. An open menu (`SelectBox`, `LayoutPicker`) closes.
- **Page**: one column, no cards; a line between sections
  (akane: across the page). The pages read again with nothing new, or another theme, rebuild
  nothing: page, scroll and focus stay.
- **Rows**: label `color.label`, detail `settings.detailSize`. While the values are read a row's control is hidden with its place
  kept, and so is the line of a `detailCommand`: nothing moves. toggle: the pixel switch. select: a
  row of choices (`SelectSegments`) when it has ≤ 4 options of ≤ 24
  characters in all, else the value with ⌄ that opens a menu (`SelectBox`; no value: "Not set").
  keys: the launcher's caps (`components/KeyCaps`). slider: value + track + square
  knob, written on release (keys: after 400 ms). text: a box (`EntryBox`), written on Enter or leaving
  it; Esc puts the saved value back. link: the whole row, ›. button: outline Button
  labelled with `buttonLabel`, else `confirm.button`, else "Run"; `confirm` asks in the Nagi dialog
  (`Dialogs.ask`). info: the value, `item`; a failing command: "unavailable".
- **A row that can't be used** (`Nav.rowState`): `requires` missing → label `off`, detail
  "Needs <cmd>" in `warning` (as the Bar page's applets that need a tool; 27e-b), no control; an `optionsCommand` with nothing → label `off` and its
  `emptyLabel` (else "None") in `textSmall` `off` where the control goes. An
  `optionsCommand` select shows no control until its options came (`Nav.waitsForOptions`),
  so it never changes kind under the pointer; a change keeps the row's `options`.
- **Reset to defaults**: at the end of a page with a key row (or a command row with a
  `default`): asks in the Nagi dialog, then `nagi settings reset <page>`.
- **Search** (Ctrl+F or a click): every word in the page path, its `keywords`, section title, label or
  detail; results with their place ("System › Appearance · Wallpaper"; the group's name is shown, not searched); opening one flashes
  the row (`settings.flash`).
- **Keys**: ↑↓ on the sidebar change the page; Tab / Enter / → go into the page; Tab moves
  through the controls (and back to the sidebar); Space / Enter use one; ←→ change a select
  or slider; Esc: a menu closes, a sub-page goes to its parent, the page goes back to the
  sidebar, the sidebar closes the window. In search: ↑↓ pick, Enter opens, Esc clears.
- **Bar** (`view: "bar"`, `BarView`, `js/applets.js`): `nagi applet list --json` in the groups Left,
  Center, Right and, last, Extras (`status: "wip"`), in the bar's order; the ones that are off last, in
  the part they would go to. A part with nothing on it stays, with "No applets: drag one here". Not listed: the fixed ones and `example`. Each: icon (`TileIcon`, the manifest's
  `icon` and `tint`), name, description (or, `warning`, why it can't load), the switch (`nagi applet
  enable <id> <manifest section>` / `disable <id>`). Order: `nagi applet move`, by dragging
  or Move up / Move down, also into another part (47a: at the end of one, the next one). In
  Right the collapsible ones (left of ‹) are first and stay on their side. An extra moves among the extras beside
  it, one that is off doesn't move. The page is one `ReorderList` (`Applets.lines`: heads and applets, each with
  the `places` it can take). Reloads on `bar.json`.
- **Reordering** (46e): `ReorderList`, one piece for the Bar page and the dock's Pinned: drag a line (the
  others make room, `motion.dockDrag`; it goes to the nearest of its `places`; a change from outside ends
  the drag), or `MoveButtons` (Move up / Move down, in `ListItem.over`: over the end of the texts, with a fade,
  while the line is hovered or has the focus, so nothing moves and the detail has the whole width; in
  the Tab chain always; the focus follows the line, and goes to the other button at an end).
- **Workspaces** (`view: "workspaceMonitors"`): in the custom style each line has its label's field (empty:
  the bar shows the number); another style keeps them, and a line then shows the bar's name or the one
  the user's Hyprland config gives it (`default_name`). Add workspace takes the lowest free number. × has no
  dialog: a removed one keeps its label and monitor for when it comes back, and its windows.
- **Pinned** (`view: "pinned"`, `PinnedView`): the dock's pins (`DockConfig.pinned`): icon, name, Unpin (no
  dialog), order. One with no desktop entry shows its id and "Not installed: the dock leaves it out".
  "Reset to defaults" doesn't touch them.
- **Restart the shell** (Advanced): after the dialog, `nagi shell restart --settings advanced`: the new
  shell opens the window again on that page.
- **About**: `AboutView` (symbol, name, version · commit · license); `DoctorView` runs `nagi doctor --json`
  when the page is shown and by "Run again", in the background: the counts, then each failure and
  warning with its fix. `NAGI_TEST_DOCTOR` (a file with the answer) and `NAGI_TEST_ABOUT` (the versions and the
  commit), nested only: shots that are the same everywhere.
- **Displays** (`view: "displays"`, 27d): its own state and commands, all in
  `monitors.md` ("The Displays page"). It has an Apply button, unlike every other page: a
  monitor change is a preview the daemon reverts unless kept. `SelectBox` / `SelectSegments`
  take a `pick` function instead of `nagi settings set` for it.
- **Themes** (`ThemesControl`, `ThemeMini`): one miniature per theme of `nagi theme list --json`,
  drawn with the colors, wallpaper and `layout.headline` of its own `theme.json`, so a new theme shows by itself. One Tab
  stop: ←→ move, Enter / Space / a click run `nagi theme set`.
- **Wallpaper** (section `view: "wallpaper"`, 40b, `WallpaperView`): the row (the picture in use, its name,
  "Add image…" / "Add folder…"), then the grid: "Theme default" (`nagi theme wallpaper default`),
  "Plain color" (`none`), the pictures, the referenced folders (`theme.md`). One stamp: on the choice in use.
- **Shortcuts** (46c, 56b; `ShortcutsView`, `ShortcutLine`, `Shortcuts.qml`, `js/shortcuts.js`): a search field, then one
  list of two levels. Which bind is in which group is data, `GROUPS` in `js/shortcuts.js`, nowhere else: a new bind
  gets its place there (else it shows in System › Other, and a test fails). Apps is open at first; what is opened or closed
  lasts until the window closes. A big group says "2 off"; a small one has a box of three states: ✓ turns all off,
  – or empty turns on what is off, in one `nagi keys on|off <id>…`; what a conflict left off is named under it.
  - Icon and name (a default app's mark beside it, `nagi default-app in-use`; under it when narrow); the key
    (`HotkeyControl`: click / Enter records, Backspace removes, Esc cancels), ending at one point on the whole page, a
    `tableGap` before the box, on a line without one too; the box (`CheckSquare`; off keeps the key). ↺ is at the left of the
    key, on the line under the cursor or the pointer; its place is always kept, and the name is cut before it. Why a change
    was refused is under the name. Read only, no box: series, mouse, alt-tab, `user.lua`'s binds.
  - Apps is the last group, one list (no small groups): the default apps' keys first (`DEFAULTS`: the app in use, its icon, and a mark,
    "Default terminal"), then every installed app by name (`withApps`: the launcher's `appEntries`), with a key or
    "Add hotkey"; `app/<id>`, `hypr.md` "Apps". A default app has its own row only with a key of its own. An app that is gone but
    has a key: marked, × takes it out.
  - Search: names, apps, groups, keys ("super shift"); it opens what it finds and clearing it brings back what was open.
  - One Tab stop: ↑↓ lines (the cursor holds on to its line by `key` when the list is read again), ←→ close and open a group
    or go between cells, Enter / Space use one (a small group: its box), / the search. Recording (`services/KeyRecorder`)
    ends on a key, Esc, focus lost, another page or the window closed. "Reset to defaults…" last (apps' keys go too).
- **Focus ring**: a button (a row's, a device's) and a toggle show it only when reached with
  the keyboard (Tab); a click doesn't give them focus (27e-c: after a click the ring looked like a
  double border).
- **A change and a read**: a values read that was under way when a change was made is
  dropped and done again (it saw the old value). `SettingsState.busy`: a `nagi` command
  running or queued.
- **Lists** (46b): `ListSection` (the line, a title, "↻ …") and `ListItem` (name, stamp,
  description under it, things at the right; Tab, Space / Enter, click), `IconAction` (× and
  the pair icon, always shown, in the Tab chain). Used by Network, Bluetooth and Sound's devices. Whatever takes the focus in a page is scrolled into view.
- **Network** (`view: "network"`, `NetworkView`): under the Wi-Fi toggle, "Known" (the active
  network: stamp, "Connected · <security> · <IP>"; the saved ones by signal; saved and out of
  range: "Saved") and "Available" (by signal). At the right: Disconnect (the active one, while
  hovered or focused, no dialog), × (every saved one: the Nagi dialog, then `nagi wifi forget`;
  the active one is disconnected first), the lock, the signal; weak (< 30 %): greyed.
  `layout.connection` headline (Akane): the active network is not in "Known" but at the top
  (`ConnectionHeadline`, Disconnect · Forget); nothing connected: no block. A click connects
  (`nagi wifi connect <ssid>`: open or saved), or on a secured one opens the password field
  under it (dots; Enter = Connect (red), Esc = Cancel). The password goes from the field to
  the stdin of `nagi wifi connect <ssid> --password-stdin` when the process has started, the
  field is emptied: never an argument, a property kept, or a log line. A refusal stays as the
  description ("Wrong password", `warning`), the field open. 5 saved out of range (the signal icon
  empty, `border`: never a hole in the column, 47a), then "Show all (N)". Wi-Fi off: "Wi-Fi is off".
- **One Wi-Fi model** (47a, `services/Wifi.qml`; this page and the bar's panel): the current network
  (name, signal, security), the radio, the cable and the portal are live from `Quickshell.Networking`, so
  they are there in the first frame. The rest is the last `nagi wifi list`, kept in memory while the shell
  runs; it never says which network is current (`merge` in `js/wifi.js`), and its IP goes when the current one
  changes. Opening: `--no-rescan` (what NetworkManager has), then `--rescan` ("↻ searching…"); then every
  `refresh` seconds (the panel: `applet.poll`), a silent `--rescan` when the last is older than
  `applet.scan`. No list yet: the current network and "searching…".
- **Bluetooth** (`view: "bluetooth"`, `BluetoothView`): the panel's groups
  (`shell/js/bluetooth.js`): "Connected", "Paired", "Available" (unpaired with a name; a
  nameless one is not listed). Description: type · battery. A click or Enter on the line
  connects, disconnects or pairs; × (paired) forgets after the dialog; the link icon pairs.
  While pairing: "Pairing… confirm the code 482 913 on the device" and Cancel (SIGTERM to that
  `nagi bluetooth pair`). "nagi: paired" moves it up as "Connecting…" (27e-c: `pair`
  connects). A failure shows its reason, `warning`, for `settings.noticeHold` ms.
  `layout.connection` headline: one connected device at the top (the panel's rule: playing
  audio, else the last connected) with Disconnect · Forget, the rest "Also connected". While
  the page is shown, Bluetooth is on and no change is being written, `nagi bluetooth scan 20`
  runs again and again ("↻ scanning…"); leaving, closing or turning Bluetooth off sends it
  SIGTERM. Bluetooth off: "Bluetooth is off".
- **Sound** (`view: "audio"` per section, `AudioView` + `LevelControl`): the audio panel's
  `VolumeRow` (plain: the label, then number and blocks; akane: the big number, the blocks,
  the label; output and input the same size), written on release (scroll, ←→: after 400 ms) so the 2 s reading never pulls a
  drag back; muted: greyed. Then the devices (the one in use with the stamp; a click or Enter
  switches; one unplugged leaves the list at the next reading), then Mute.
- **Keyboard & input** (`view: "layouts"`, `LayoutsView`): the layouts by name, the first
  "Default", with Move up / Move down / Remove (none on the only one left; no dialog); the
  keyboard focus follows the layout moved. "Add layout…" opens `LayoutPicker` in the window's overlay
  (search, ↑↓, Enter, Esc; the ones in use left out). The list is the `layout` row's
  `detailCommand` (`nagi keyboard list --json`), so it comes with the page's values.
- **Power** battery (`BatteryView`): a "Level" row: the charge at the right, the rest ("3 h 40 min left · health 91%")
  under it, from `nagi battery info --json`, the battery panel's words, only what there is.
