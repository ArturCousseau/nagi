**Read when** the task touches the launcher (`shell/launcher/`, `nagi launcher`,
`launcher.json`) or you write a launcher extension.

# The launcher and its extensions (45a, Shell V2)

A launcher of Nagi's own in Quickshell (MIT). oma-cast and Vicinae were read for behaviour
only; no code of theirs is in it. It will replace the Nagi menu (`menu.md`) and Vicinae on
`HYPR + SPACE` (45d); until then the three live side by side, and nothing here touches them.

Everything listed comes from an **extension**. The shell ships Apps; Downloads, Screenshots,
Clipboard, Math, Emoji, the 凪 menu and Favorites come in 45b–45d with this same format.
The theme changes how the pieces look and where they sit, never content, order, actions or
commands (`layout.launcher`, `tokens.md`).

## An extension

A folder `<id>/` (lowercase letters, digits, `-`) with `manifest.json` and an executable
backend. No QML in v1: the launcher draws everything from the backend's data.

**Where** (a later one with the same id wins whole; `ext list` warns):
1. `shell/launcher/extensions/` the shell's own (native);
2. `<extra>/launcher/extensions/` of every extra folder `bin/nagi` knows (the repo's
   `extras/*`, then `~/.local/share/nagi/extras/*`): an extra registers its own, the shell
   never names it (`tests/extras/boundary.test.mjs`);
3. `<config>/launcher/extensions/` the user's (`~/.config/nagi/…`): may override a native one.

Read at shell start and every time the launcher opens (`nagi launcher ext list --json`).

**manifest.json**

| Key | Default | |
|---|---|---|
| `name` | required | shown as the commands' subtitle and in the footer |
| `id` | folder name | if given, must equal it |
| `icon` | `apps` | an icon (below) |
| `version`, `description` | `0.0.0`, `""` | |
| `requires` | `[]` | commands; one missing → not loaded (INFO log, `ext list`: `requires`) |
| `backend` | `backend.sh` | executable, relative to the folder. `builtin:apps`: the shell's own only |
| `commands` | required, ≥ 1 | below |
| `preferences` | `[]` | `{ id, title, description, type: text \| number \| toggle \| select, default, options: [{ value, title }] }`: for the Configure page (45b); the values come from `launcher.json` `extensions.<id>.preferences`, checked against the type, else the default |
| `secrets` | `[]` | `{ id, title, description }`: kept in the Secret Service, below |

A **command**: `{ id, name, icon, mode, keywords, subtitle, search, debounceMs,
timeoutMs, minQuery, detail, placeholder, filters, root }`.

| Key | Default | |
|---|---|---|
| `mode` | `list` | `list` \| `grid` (tiles: an item's `image`) \| `detail` (one detail view) \| `action` (no view: runs the backend with `action: "run"` and closes) |
| `search` | `local` | `local`: the backend runs once (empty query), the launcher filters. `backend`: it runs on every keystroke, `debounceMs` after the last one (150), the run before cancelled with its children: for slow, remote services |
| `minQuery` | 0 (`backend`: 1) | characters before a backend search runs |
| `timeoutMs` | 3000 | 100–30000 |
| `detail` | `false` | a list with the detail panel at its right (the item's `detail`). Never the default |
| `filters` | `[]` | `[{ id, title }]`: the chip at the search's right; Tab / shift Tab / a click change it; the backend gets `filter` (the first by default) |
| `root` | `false` | its items are searched from the root too (Apps). `local`: in "Results" with the commands; `backend`: a section of its own, from `minQuery` on |
| `subtitle` | the extension's name | beside the command's name in the root |
| `placeholder` | `Search <name>…` | |

**Icons**: a name in `shell/icons/icons.json` (`folder`), `theme:<name>` (the icon theme,
through `services/AppIcons`, the dock's resolver), or an absolute picture path.

## The backend

**Input**: one argument, JSON (the query is data: `jq -r .query <<<"$1"`, never `eval`):

```json
{ "command": "items", "context": "root" | "command" | "action", "query": "…",
  "filter": "all", "limit": 200, "preferences": { … },
  "action": "…", "item": "…" }
```
`action` and `item` only with context `action` (a `backend` action, or an `action` command:
`action: "run"`, `item: ""`).

**Output** (stdout, one JSON object):
- a list or grid: `{ "items": [item, …] }` (at most `limit`);
- a detail command: `{ "detail": detail }`;
- an action: `{ "notice": "…", "close": false }` (both optional; the launcher closes unless
  `close` is `false`, then the footer shows the notice).

| Item field | |
|---|---|
| `id`, `title` | required; `id` unique within the answer |
| `subtitle`, `icon`, `section`, `keywords` | `section` groups rows ("Today"), in the order they first come |
| `accessories` | up to 3 at the right: `"text"` or `{ text, mono, keys: ["Ctrl", "V"] }` |
| `actions` | required, ≥ 1: the first is ↵, ctrl K lists all (below) |
| `drag` | what it is dragged out as: `{ file: "/abs" }` (text/uri-list, + the path as text) \| `{ text: "…" }` \| `{ image: "/abs.png" }` (image/png + its URI) |
| `detail` | `{ text, mono, image: "/abs", metadata: [{ label, value }] }` (the side panel, a detail view) |
| `image` | a grid tile's picture (`/abs`) |

**Actions** (`js/actions.js`): `{ title, type, key?, confirm?, id? }`

| `type` | Fields | Does |
|---|---|---|
| `run` | `argv` | closes, runs it with no shell; `argv[0]` `"nagi"` is this repo's `bin/nagi` |
| `copy` | `text` | wl-copy; stays, the footer says "Copied" |
| `open` | `target` | `nagi open` |
| `push` | `items` (+ `listTitle`) | a list inside the launcher (same item shape) |
| `command` | `command: "ext/cmd"` | opens that command |
| `backend` | `id` (required) | the backend runs again with context `action`: what needs a secret stays in the backend |

`key`: ctrl and/or alt, optional shift, a letter, a digit or `return` (`"ctrl return"`);
ctrl K is the launcher's. `confirm`: `true` or `{ title, detail, button }` (Nagi's dialog;
anything destructive sets it). A bad item or action is left out alone, with a warning.

**Process and isolation**: every run is its own process under coreutils `timeout`; a crash,
a timeout, invalid JSON or the wrong shape shows that error where the command's items would
be (`color.warning`) and logs one `launcher: extension <id>: …` warning; the root and the
other extensions go on. Each command's view is its own `Loader` (a new command builds a new
one). Try a backend from the terminal: `./backend.sh '{"command":"items","query":""}' | jq`.

## Secrets

Declared in the manifest, stored in the Secret Service (`secret-tool`, attributes
`nagi-launcher=<ext> secret=<id>`): `nagi launcher ext secret set <ext> <id>` (secret-tool
asks for the value itself) · `clear` · `status` (set / not set / no Secret Service; never
the value). An extension with secrets runs through `bin/nagi-launcher-run`, which looks them
up and execs the backend with `NAGI_SECRET_<ID>` (upper case, `-` → `_`) in its environment:
never in an argv, a JSON, the shell, a log or a report. A secret not set: the command says
how to set it (exit 3); no Secret Service (or no `secret-tool`): it says so and the backend
never starts (exit 4). The runner's own messages start with `nagi-launcher-run:`, so a
backend exiting 3 or 4 is just a failure.
Tests: a gnome-keyring on a private bus with its own `HOME` and `XDG_RUNTIME_DIR`
(`tests/launcher/secrets.test.mjs`). **Not in nested**: its private bus can activate
gnome-keyring with the real `HOME`.

## The window

`LauncherWindow`: a layer window `launcher.width` × `launcher.height` (760 × 480, the
Akane canvas, the same in both themes), namespace `nagi-launcher`, overlay, exclusive
keyboard focus, centred on the focused monitor, top at `launcher.topFraction`. A click
outside closes it. Top to bottom:
- **search** (`launcher.searchHeight`): akane, 凪 in a stamp-red square; ‹ inside a command;
  the field; the command's filter chip.
- **body**: the list on the whole width (no sidebar at the root), a grid, a list + detail
  panel (`detailListWidth`), or a detail view. Empty: "Searching…", "No results", the error.
- **footer**: the place (the command's icon and "Name, Extension", or 凪 Nagi) or a notice;
  the first action ↵ · Actions Ctrl K.
- **ctrl K panel**: above the footer at the right, `color.raised`: the item's title, its
  actions with key caps, "Search for actions…".

The focused item follows the theme's rule (`layout.focus`): square (Akane) the stamp after
the title and the title in `fgStrong`; marker (Shizuka) a `surfaceAlt` band.

**Root**: no query, "Commands" (every extension's command) then "Applications", each by
name. A query: "Results", the commands and the root items ranked by match (start of the
title, start of a word, middle, subtitle, keywords), then by name (no frecency yet), then a
section per backend-searched root command.

**Keys**: ↑ ↓ move (round the ends; a grid: a row, and ← → a tile with an empty search) · ↵
the first action · an action's key · ctrl K the panel (↑ ↓ ↵ and its search inside) · Tab /
shift Tab the filter · Backspace with an empty search, back · Esc: the panel, else back one
level, at the root close. Mouse: a pointer that moves selects, a click runs, ‹ goes back.

**Dragging out** (task 45a spike, works): an item with `drag` is a real Wayland drag
(QML `Drag.Automatic`, `LauncherDragSource`), so any app takes it (the portal's file
transfer is added by Qt). Meanwhile the window lets go of the keyboard and its focus grab
(`Launcher.dragging`); a drag that ends over another window closes the launcher, one that
comes back stays (its `DropArea`; Qt reports the drop action as 0 here, so it can't be
used), and the grab comes back `motion.launcherRegrab` later (made again at once, Hyprland
clears it as a click outside). A picture's bytes are read while its item is selected.
Tested in nested with `dev/nested/drop-target` (`nested run qs -p dev/nested/drop-target`;
it logs each drop).

## Shortcuts

`launcher.json` (`default/nagi/launcher.json`, then `<config>/launcher.json`, same key wins,
`""`/`null` removes): `{ "shortcuts": { "apps/apps": "HYPR + A" } }`, a command (`ext` or
`ext/cmd`) → a Hyprland key combination (`HYPR` = `CTRL + ALT + SUPER`). Default: only
Applications, `HYPR + A`. Nothing on `HYPR + SPACE` (Vicinae's until 45d).

`nagi launcher shortcuts apply` writes `<config>/hypr/launcher.lua` (loaded by
`default/hypr/hyprland.lua` after `user.lua`, before `settings.lua`; never `~/dotfiles`):
one `hl.bind(…, "launcher toggle <cmd>")` per shortcut, description `Nagi launcher: <name>` (the mark of its own binds: the base has a "Launcher: Vicinae…" one).
Left out (a comment in the file, a warning): a key Hyprland binds already (`hyprctl binds`,
the launcher's own binds aside), an unknown command, a bad key, a second name for the same
command. It reloads Hyprland only under Nagi's config or nested. `shortcuts [list] [--json]`
shows the states, `check` exits 1 on a problem or a file not written since; `nagi doctor`
(`launcher-shortcuts`) warns. Tests: `NAGI_LAUNCHER_BINDS=<file>` instead of asking Hyprland.
The root shows a command's caps (`nagi launcher caps`).

## Commands and code

`nagi launcher [open|close|toggle] [ext[/cmd]]` (toggle on another command goes there) ·
`status [--json]` (tests: open, focused, dragging, level, kind, mode, query, filter, selected,
items, titles, sections, actions, drag, pending, error, errorKind, detail, notice, panel,
extensions, apps) · `ext list [--json] | new <name> | secret set|clear|status <ext> <id>` ·
`shortcuts [list|apply|check]`. IPC: `launcher`, `launcherStatus`. `nagi app index`: the
desktop files and the ids whose entry says `Hidden=true` (Quickshell's DesktopEntry has no
such property).

- `shell/launcher/`: `Launcher` (state), `LauncherExtensions` (scan, preferences, runs),
  `LauncherRun`, `LauncherProcess`, `LauncherWindow`, `LauncherList`, `LauncherGrid`,
  `LauncherRow`, `LauncherTile`, `LauncherDetail`, `LauncherActions`, `LauncherIcon`,
  `LauncherKeycap(s)`, `LauncherField`, `LauncherMarked`, `LauncherDragSource`;
  `js/` pure: manifest, actions, items, search, nav, view (tests: `tests/launcher/`).
  `bin/nagi-launcher.mjs` loads `js/manifest.js` too (one set of rules).
- `extensions/apps/`: Apps (builtin): DesktopEntries minus NoDisplay and Hidden, the first
  of each id (the user's folder first), icons through `AppIcons`, opened with `nagi app
  launch` (uwsm app, as the dock). Actions: Open Application, Show in Folder (ctrl ↵), Pin to
  Dock (ctrl P), Copy Desktop File Path (ctrl shift C); dragging one gives its .desktop file.
- Test extensions: `tests/launcher/extensions/` (copy them into a test `NAGI_CONFIG_DIR`,
  never `t-secret` into nested).
