**Read when** the task touches the launcher (`shell/launcher/`, `nagi launcher`,
`launcher.json`) or you write a launcher extension.

# The launcher and its extensions (45a, Shell V2)

A launcher of Nagi's own in Quickshell (MIT). oma-cast and Vicinae were read for behaviour
only; no code of theirs is in it. Since 45d it is `SUPER + SPACE` (HYPR until 49a) and replaced the old Nagi menu;
Vicinae stays installed if you want it, but nothing starts or binds it (by hand: `vicinae server &`,
then `vicinae toggle`).

Everything listed comes from an **extension**. The shell ships Apps, Downloads and Screenshots
(45b), Files (45f, below), Clipboard and Math (45c, `clipboard.md`), Emoji and the Nagi menu (45d, below); Favorites are the engine's.
The engine has no special case for any of them.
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

Read at shell start and when something in these folders changes (`nagi launcher ext list --json`; "Speed", below).

**manifest.json**

| Key | Default | |
|---|---|---|
| `name` | required | shown as the commands' subtitle and in the footer |
| `id` | folder name | if given, must equal it |
| `icon` | `apps` | an icon (below) |
| `tint` | `neutral` | the color of its icons' square (below) |
| `version`, `description` | `0.0.0`, `""` | |
| `requires` | `[]` | commands; one missing → not loaded (INFO log, `ext list`: `requires`) |
| `backend` | `backend.sh` | executable, relative to the folder. `builtin:apps`: the shell's own only |
| `commands` | required, ≥ 1 | below |
| `preferences` | `[]` | `{ id, title, description, type: text \| number \| toggle \| select \| button, default, options: [{ value, title }] }`: the Configure page's rows (below); the values come from `launcher.json` `extensions.<id>.preferences`, checked against the type, else the default |
| `secrets` | `[]` | `{ id, title, description }`: kept in the Secret Service, below |

A **command**: `{ id, name, icon, tint, mode, keywords, subtitle, search, debounceMs,
timeoutMs, minQuery, detail, placeholder, filters, root, rootMinQuery, rootLimit, recent,
actionKeys, confirm, thumbnails }`.

| Key | Default | |
|---|---|---|
| `tint` | the extension's | the color of its icon's square; its items take it too |
| `mode` | `list` | `list` \| `grid` (tiles: an item's `image`) \| `detail` (one detail view) \| `action` (no view: runs the backend with `action: "run"` and closes) |
| `search` | `local` | `local`: the backend runs once (empty query), the launcher filters. `backend`: it runs on every keystroke, `debounceMs` after the last one (150), the run before cancelled with its children: for slow, remote services |
| `minQuery` | 0 (`backend`: 1) | characters before a backend search runs |
| `timeoutMs` | 3000 | 100–30000 |
| `detail` | `false` | a list with the detail panel at its right (the item's `detail`). Never the default |
| `filters` | `[]` | `[{ id, title }]`: the chip at the search's right; Tab / shift Tab / a click change it; the backend gets `filter` (the first by default) |
| `root` | `false` | its items are searched from the root too (Apps). `local`: in "Results" with the commands; `backend`: a section of its own (named by its first item's `section`, else the command), from `minQuery` (at least 1) on |
| `rootTop` | `false` | with `root` and `search: backend`: that section comes before "Results" (Math's answer) |
| `rootMinQuery` | `minQuery`, at least 1 | characters before the root searches it (Files: 3) |
| `rootLimit` | 0 (all) | how many of its items the root shows; the backend is asked for 50 and the root orders them (Files: 5) |
| `recent` | `true`; `false` with `secrets` | `false`: what is opened from it is never kept (no frecency, not in Recent): private content (Clipboard), answers (Math), an action that must not list itself (Clear Recent) |
| `actionKeys` | `{}` | `{ "<action id>": "ctrl e" }`: the direct shortcuts of its items' actions (below) |
| `confirm` | none | an `action` command: ask first (`true` or `{ title, detail, button }`) |
| `hidden` | `false` | not listed at the root (nor searched there); reached by `nagi launcher open ext/cmd` (the Nagi menu's `capture`, `toggle`) |
| `subtitle` | the extension's name | beside the command's name in the root |
| `placeholder` | `Search <name>…` | |
| `columns` | 0 (`launcher.gridColumns`) | a grid: tiles in a row, 1 to 12 (47b; Screenshots 3) |
| `tileRatio` | none (`launcher.gridTileHeight`) | a grid: the picture frame's proportion, `"16:10"` |
| `fit` | `cover` | a grid's pictures: `cover` fills the frame, `contain` shows the whole picture |
| `thumbnails` | `false` | a grid: the launcher makes and keeps the pictures' thumbnails (47b2, "Thumbnails" below) |

**Icons**: a name in `shell/icons/icons.json` (`folder`), `mark:<one character>` (the character itself, display font: `mark:凪`), `theme:<name>` (the icon theme,
through `services/AppIcons`, the dock's resolver), or an absolute picture path.

**Tint** (47b): `neutral`, `blue`, `cyan`, `purple`, `green`, `orange` or `yellow`, the settings
pages' names (`color.tint*`; never red, the "active" color). A named icon or a mark is drawn as in
Settings (`components/TileIcon`): a square filled with the tint, the glyph dark. Pictures and the icon theme's icons
have no square. An item without `tint` has its command's, a command
its extension's, an extension `neutral`; an unknown one is ignored with a warning. **The same thing has the same color as in
Settings**: Screenshots and Capture as the Capture page (purple), Switch Theme and Change Wallpaper as Appearance
(orange), the power actions as Power (green), Settings as General (neutral). Settings > Shortcuts shows a command in its own tint too.

## The backend

**Input**: one argument, JSON (the query is data: `jq -r .query <<<"$1"`, never `eval`):

```json
{ "command": "items", "context": "root" | "command" | "action", "query": "…",
  "filter": "all", "limit": 200, "preferences": { … },
  "place": "", "action": "…", "item": "…" }
```
`place` (47b): the `enter` of the item the user went into, `""` at the command's start: list and search inside it.
A grid's request also has `"tile": { "width", "height" }` (47b): the picture frame in real pixels at the monitor's
scale, and `"store"`, where the launcher keeps this command's thumbnails (`""` without `thumbnails`, "Thumbnails" below).
`action` and `item` only with context `action` (a `backend` action, or an `action` command:
`action: "run"`, `item: ""`).

**Output** (stdout, one JSON object; `{ "error": "…" }` shows that text where the items would be, `color.warning`):
- a list or grid: `{ "items": [item, …] }` (at most `limit`);
- a detail command: `{ "detail": detail }`;
- an action: `{ "notice": "…", "close": false, "undo": { "id", "item" } }` (all optional; the
  launcher closes unless `close` is `false`, then the footer shows the notice). `undo`: the
  notice stays `motion.launcherUndo` ms with "Ctrl Z" beside it; ctrl Z or a click on it runs the
  backend action `undo.id` for `undo.item` ("Moved to trash · Undo").

A list or grid answer may also carry **`total`** (how many there are before the limit: a grid's
heading says it) and **`watch`** (an absolute folder it lists: while the command is on screen
the shell runs `inotifywait` on it and, when it changes, asks again at once, keeping the old
items until the new ones arrive; no polling). Two more for the memory (47b2, "Speed"): **`until`** (files or folders, absolute:
the answer holds until one of them changes, so opening it again starts no process) and **`all`** (with `search: "local"`: what
a search looks in when it is more than the `items` on show, as the Nagi menu's whole tree).

**`limit`** is 200 at first. A long list asks for more: when the selection gets within 12 of
the end, or the view is scrolled to its end, and the last answer was a full page, the same
request goes out with `limit` + 200 (up to 2000); a new search or filter starts at 200 again.
A backend that returns `total` > `limit` items is paged this way; sorting must be stable.

| Item field | |
|---|---|
| `id`, `title` | required; `id` unique within the answer |
| `tint` | its icon's color; default the command's |
| `subtitle`, `icon`, `section`, `keywords` | `section` groups rows ("Today"), in the order they first come |
| `accessories` | up to 3 at the right: `"text"` or `{ text, mono, keys: ["Ctrl", "V"], icon: "chevron-right" }` (`icon`: a glyph of `icons.json`, the chevron of a row that opens a list) |
| `actions` | required, ≥ 1: the first is ↵, ctrl K lists all (below) |
| `enter` | a place of the same command to go into (47b: a folder's path): Tab, or → at the end of the search, opens the command again one level down with it as `place` (the title in the search's placeholder and the footer), Backspace with an empty search or Esc comes back; ctrl K lists it ("Go Inside"). ↵ stays the first action. Works from the root too |
| `drag` | what it is dragged out as: `{ file: "/abs" }` (text/uri-list, + the path as text) \| `{ text: "…" }` \| `{ image: "/abs.png" }` (image/png + its URI) |
| `detail` | `{ text, mono, image: "/abs", metadata: [{ label, value }] }` (the side panel, a detail view) |
| `image` | a grid tile's picture (`/abs`): the original |
| `thumb` | its thumbnail, when there is one already (47b2, "Thumbnails" below); without it the tile stays neutral until the launcher has made one |
| `glyph` | a grid tile's text, drawn big (`launcher.emojiSize`) in the system's emoji font: Emoji |
| `hero` | the item as a big answer row instead of a line (45c, Math): `{ from?: side, to: side, note }`, `side = { value, unit, unitFirst, label }`: two values (display font; a long one shrinks, then wraps) with an arrow and a line between, `to` alone is centred, the note under. Selected and run like any row. Tokens `launcher.hero*` |

**Actions** (`js/actions.js`): `{ title, type, key?, icon?, confirm?, id? }` (`icon`: a name of
`icons.json` for the ctrl K panel; a default by type)

| `type` | Fields | Does |
|---|---|---|
| `run` | `argv` | closes, runs it with no shell; `argv[0]` `"nagi"` is this repo's `bin/nagi` |
| `copy` | `text` | wl-copy; stays, the footer says "Copied" |
| `open` | `target` | `nagi open` |
| `push` | `items` (+ `listTitle`) | a list inside the launcher (same item shape) |
| `command` | `command: "ext/cmd"` | opens that command |
| `backend` | `id` (required) | the backend runs again with context `action`: what needs a secret stays in the backend |

A **`button`** preference holds no value: `{ id, title, type: "button", label, action, confirm }`; on the Configure page ↵ asks (`confirm`, as an action's) and runs the backend's `action` (Clipboard: Clear history).

**Shortcuts of actions** (they work without opening the panel, which shows them at the right):
the first action is ↵; an action says its own with `key` in the answer, or the command says it for
all its items in the manifest, `"actionKeys": { "edit": "ctrl e" }` (by action `id`; it wins over
`key`); the second action gets `ctrl return` when it has none, doesn't ask to be confirmed and no
other action has it. `key`: ctrl and/or alt, optional shift, a letter, a digit or `return`;
ctrl K is the launcher's. A key of the item wins over the engine's same one (below). `confirm`: `true` or `{ title, detail, button, destructive }` (Nagi's dialog;
anything destructive sets it; `destructive: false`: it asks, but nothing is deleted or ended: the button isn't red). A bad item or action is left out alone, with a warning.

**Process and isolation**: every run is its own process under coreutils `timeout`; a crash,
a timeout, invalid JSON or the wrong shape shows that error where the command's items would
be (`color.warning`) and logs one `launcher: extension <id>: …` warning; the root and the
other extensions go on. Each command's view is its own `Loader` (a new command builds a new
one). Try a backend from the terminal: `./backend.sh '{"command":"items","query":""}' | jq`.

## Speed (47b2)

Nothing that opens waits for a process. Targets: window and content within 100 ms from the second opening on.
- **Kept answers**: each command's first answer (no query) stays in the shell's memory, never on disk. Opening
  shows it at once and asks again `LauncherExtensions.askAgainMs` later; the list changes only if the answer did, and
  only the rows that changed (`ScriptModel` by `key`). The first item selected stays the first (a new clipboard entry
  is the selected one); any other selection follows its item (`View.follow`). Nothing says "updating". With `until`
  it isn't asked again before a change. An extension with `secrets` is never kept; `nagi clipboard wipe` and an action that
  asked to be confirmed forget theirs (IPC `launcherForget <ext>`).
- **What is watched** (`LauncherWatch`, one `inotifywait` that ends with the shell; `js/watch.js`): `nagi launcher folders`
  says the folders (extensions, apps, missing `requires`, `launcher.json`, the state, every `until`). A change reads
  again only what it touches: the extension list, the app index, favorites, recents. The caps are read again when Hyprland
  reloads. Without `inotifywait` everything is read at each opening, as before.
- **The key**: Hyprland tells the shell by an event (`nagi_launcher`, `hypr.md`), not through `nagi` and `qs ipc`: 88 ms from key
  to window instead of 388 in nested.
- **Measuring**: `nagi launcher status --json` `timing`: ms since the epoch when it was told to open, of the first frame with
  the keyboard and of the first with content. `tests/nested/launcher-speed.test.mjs` fails when an opening waits again.

**Thumbnails** (a grid whose items have an `image`): `"thumbnails": true` in the command. The backend answers at once with
the originals and, when made, `thumb` (`peek`, `ready` of `lib/thumbs.mjs`; a backend in another language leaves it out). The launcher
runs `lib/thumbs.mjs serve` at low priority for the missing ones, what is on screen first; each tile stays a neutral
frame of the final size until its own is ready; a picture that can't be read shows the icon. One size per command, the sharpest
monitor's (it only grows), so another monitor makes nothing again. Store: `<cache>/thumbs/<ext>-<cmd>/`, keyed by path, size and
mtime; those whose picture is gone or changed are deleted at the end of a run. `nagi capture` makes the new picture's.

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

**Root**: no query, "Favorites", "Recent", "Commands" (every extension's command), then
"Applications", the last two by name; nothing is listed twice. A query: "Results", the commands and
the root items ranked by exact alias, match (start of the title, start of a word, middle, subtitle,
keywords), then **frecency**, then name; then a section per backend-searched root command (same
order, ties keep the backend's), below apps and commands unless `rootTop`.

**ctrl K**: the item's title; the first action, the extension's others, a line, then the engine's,
for every item alike: Add to / Remove from Favorites `ctrl shift F`, Move Up / Down, Set / Change
Alias… `ctrl shift A` (commands and apps), Configure… `ctrl shift O`, Remove from Recent
`ctrl shift X` (when it is kept). An action of the shell's own items with `last: true` comes after them, below a line
of its own: an app's Uninstall… `ctrl shift U` (48b; `nagi remove app <id> --terminal`, which asks in its window, so no `confirm`). "Search for actions…" filters them all.

**Keys**: ↑ ↓ move (round the ends; a grid: a row, and ← → a tile with an empty search) · ↵
the first action · an action's key · ctrl K the panel (↑ ↓ ↵ and its search inside) · Tab or → at the end of the
search goes into an item with `enter`, else Tab / shift Tab the filter · Backspace with an empty search, back · Esc: the panel, else back one
level, at the root close. Mouse: a pointer that moves selects, a click runs, ‹ goes back.

**Moving it** (47b): SUPER + left button over it, as a window. A layer can't be moved by `window.drag()`, so Nagi's
bind on that key (`default/hypr/bindings.lua`) is a function: over a `nagi-launcher` layer it sends the
pointer every 8 ms until the button is let go (socket2 `custom>>nagi-launcher-drag,start|move|end,x,y`; the click never
reaches the launcher), anywhere else it is `window.drag()`. `Launcher.positions` keeps the place, one per
monitor, until the shell restarts; the window stays whole on its screen (`js/place.js`). SUPER + a double click on the
search bar: back to the centre. The user's own bind on that key replaces it (then the launcher doesn't move).

**Dragging out** (task 45a spike, works): an item with `drag` is a real Wayland drag
(QML `Drag.Automatic`, `LauncherDragSource`), so any app takes it (the portal's file
transfer is added by Qt). Meanwhile the window lets go of the keyboard and its focus grab
(`Launcher.dragging`); a drag that ends over another window closes the launcher, one that
comes back stays (its `DropArea`; Qt reports the drop action as 0 here, so it can't be
used), and the grab comes back `motion.launcherRegrab` later (made again at once, Hyprland
clears it as a click outside). A picture's bytes are read while its item is selected.
A file is offered as `text/uri-list`, `x-special/gnome-copied-files` (`copy\nfile://…`) and `application/x-kde-cutselection` (`0`), a picture
as `image/png` + both lists: what Strata (a Rust + GTK 4 file manager) itself drags, and Dolphin, Thunar and Nautilus take. Copying a file to the
clipboard offers `text/uri-list` only (wl-copy takes one type); Strata falls back to it (`clipboard.md`).
Tested in nested with `dev/nested/drop-target` (`nested run qs -p dev/nested/drop-target`;
it logs each drop).

## Shortcuts

`launcher.json` (`default/nagi/launcher.json`, then `<config>/launcher.json`, same key wins,
`""`/`null` removes): `{ "shortcuts": { "apps/apps": "SUPER + A" } }`, a command (`ext` or
`ext/cmd`) → a Hyprland key combination (`HYPR` = `CTRL + ALT + SUPER`). Default: Applications
`SUPER + A`, Downloads `SUPER + D`, Screenshots `SUPER + SHIFT + S`, Clipboard `SUPER + V` (on HYPR with `nagi keys scheme hyper`, hypr.md); Emoji and Math none; one Hyprland already
binds is left out and `nagi doctor` says so. The root is not a command: `SUPER + SPACE` (`launcher toggle`), `SUPER + SHIFT + SPACE`
(the Nagi menu, `launcher toggle nagi`) and `SUPER + CTRL + C` (its Capture list) are in `default/hypr/bindings.lua`.
`SUPER + A` stays: it opens Applications alone.
`aliases` and `extensions.<id>.preferences` live in the same file (Configure, above), as does
`shortcutsOff` `{ "ext/cmd": true }` (46c): the key is kept, not bound (state `off`).
`shortcuts on|off|reset <cmd>` and `shortcuts table --json` (what `nagi keys list` reads);
`apply --if-changed`. Combinations: `shell/js/combo.js`, as `nagi keys` (hypr.md): a bare
letter or digit is refused. Settings > Shortcuts edits the same file.

`nagi launcher shortcuts apply` writes `<config>/hypr/launcher.lua` (loaded by
`default/hypr/hyprland.lua` after `user.lua`, before `settings.lua`; never `~/dotfiles`):
one `hl.bind(…, open("<cmd>"))` per shortcut (`nagi_launcher`, or `nagi launcher toggle` when it isn't there), description `Nagi launcher: <name>` (the mark of its own binds).
Left out (a comment in the file, a warning): a key Hyprland binds already (`hyprctl binds`,
the launcher's own binds aside), an unknown command, a bad key, a second name for the same
command. It reloads Hyprland only under Nagi's config or nested. `shortcuts [list] [--json]`
shows the states, `set <cmd> <keys|none>` (the Configure page's: judged first, then saved and
applied; `--json`: `{ ok, caps, state, reason }`), `check` exits 1 on a problem or a file not written since; `nagi doctor`
(`launcher-shortcuts`) warns. Tests: `NAGI_LAUNCHER_BINDS=<file>` instead of asking Hyprland.
The root shows a command's caps (`nagi launcher caps`).

## Configure (45b)

Every command has a **Configure…** page: ctrl K on the command (at the root) or on any of its
items → "Configure…" (an action the launcher adds; not an extension's). A whole page
(`LauncherConfigure`, `js/configure.js`), made from the manifest:
- **Command**: *Hotkey* (↵ records: Hyprland is put in an empty submap meanwhile (`nagi-record`, defined in
  `default/hypr/bindings.lua`; `nagi launcher submap hold`, a process the launcher runs only while it records:
  it leaves the submap on a TERM, when the shell is gone, or after 60 s; the recorder itself is
  `shell/services/KeyRecorder`, shared with Settings), so a key Hyprland binds reaches the
  launcher and the check below names it; the next key with HYPR / Ctrl / Alt / Super held is the
  combination, Esc cancels, Backspace removes it; `nagi launcher shortcuts set <cmd> <keys>`
  checks it first, as the shortcuts' doctor does, so a key Hyprland already binds, or another
  command's, is refused on the spot with the reason in the row and the old key stays; else it is
  saved in `launcher.json` and applied) and *Alias* (↵ edits it in the search field; saved now as
  `aliases["ext/cmd"]` in `launcher.json`, one per command, `[a-z0-9_-]{1,16}`; the search uses it
  from 45f).
- The extension's **preferences**, a group named after it: text / number (↵ edits in the search
  field, ↵ saves, Esc cancels), select (↵ or ← → goes to the next option), toggle (↵ or a click).
  Written with `nagi launcher config pref <ext> <id> <json>` (checked against the type); the
  next run of the backend gets it in `preferences`.
The search filters the rows by title ("Search options…"). The shell watches `launcher.json`.

## Downloads and Screenshots (45b, native, `backend.mjs`, Node)

`shell/launcher/lib/files.mjs` is what they share (listing, mime type and its icon name in the
icon theme, "3 h ago", the day label, the clipboard, the trash).
- **Downloads** (`downloads/downloads`, SUPER+D): a list with the detail panel, a backend
  search (every keystroke, over the whole folder), filters All / Images / Documents / Archives /
  Audio & Video. The folder: `NAGI_DOWNLOADS_DIR` (tests, nested), else the `folder` preference,
  else `xdg-user-dir DOWNLOAD`. Sections Today / This week / This month / Older, newest first;
  hidden files and `.part` / `.crdownload` are left out. Actions: Open File (↵), Show in Folder
  (ctrl ↵), Copy File (ctrl C: `text/uri-list` to wl-copy), Copy Path (ctrl shift C), Move to
  Trash (ctrl X). Drag: the file.
- **Screenshots** (`screenshots/screenshots`, SUPER+SHIFT+S): a grid, no detail; pictures (png,
  jpg, webp) of the folder `nagi capture config get folder` says (`NAGI_CAPTURES_DIR` in tests).
  Recordings are not listed. Filter by name or date ("yesterday", "12-18"). Actions: Copy to
  Clipboard (↵, ctrl C), Open (ctrl O), Edit (ctrl E: `nagi capture edit`, the notification's
  satty), Show in Folder (ctrl ↵), Move to Trash (ctrl X). Drag: as image (png) or file.
  Three to a row, 16:10, the whole picture (47b).
  Thumbnails ("Thumbnails" above; vips, else magick) go to `$NAGI_THUMBNAIL_DIR` or `~/.cache/nagi/launcher`, never bigger than the picture.
- **Trash**: `nagi trash put` (`gio trash`, `$NAGI_TRASH_DIR` in tests): never a delete, no
  confirmation, "Moved to trash · Undo" for 5 s. Undo reads the `.trashinfo` of the home trash and
  moves the file back (never over an existing one).
- Tests: `tests/launcher/files.test.mjs` (the real backends against test folders, a fake
  `wl-copy` first in PATH, a private trash). In nested: `NAGI_DOWNLOADS_DIR`, `NAGI_CAPTURES_DIR`,
  `NAGI_THUMBNAIL_DIR` on `nested shell-restart`, files on any disk; `NAGI_LAUNCHER_BINDS=<file>`
  there makes a key "taken" (Hyprland would take a bound key before the launcher sees it, so a
  real bind can't be recorded).

## Emoji (45d, native, `backend.mjs`, Node)

`emoji/emoji`: a **grid** (`glyph` tiles), a backend search (every keystroke, over the whole set: 1923 emoji of Unicode
Emoji 18.0 in `data.json`, built by `dev/emoji/build.mjs` from `emoji-test.txt` and CLDR 49's English annotations;
licence and versions in `THIRD_PARTY.md`, the licence text in the folder). Search: every word must match; a name's first
word beats a later one, a word start beats the middle, the name beats a CLDR keyword, a shorter name first ("cat", "cat face"),
the recent ones nudged up. Filters (Tab): All and the nine Unicode groups. Empty search: the recent ones first (the
`recents` preference, default 4: one row of the grid), then the order of Unicode. Skin tone is a preference
(Configure…): the tile, the paste and the copy use that tone for every emoji that has the five single-tone variants (two-tone
ones are not in the set). Actions: Paste Emoji (↵), Copy Emoji (ctrl C), Copy Name (ctrl shift C); drag: the emoji as text.
Paste is the Clipboard's way (`lib/clipboard.mjs` `pasteSoon`: wl-copy, then Ctrl+V a moment later) and follows the
Clipboard's **Close after pasting**. Recent ones: `<state>/emoji/recent.json`. The pictures are the system's emoji font;
`nagi doctor` (`emoji-font`) warns without one and names `noto-fonts-emoji`. No shortcut by default.

## The Nagi menu (45d, native, `backend.mjs`, Node)

`nagi/nagi` ("Nagi Menu", `nagi launcher open nagi`, SUPER+SHIFT+SPACE): the menu's tree, `default/nagi/menu.json` with
the user's `<config>/menu.json` merged over it by id (`hidden`, `after`, new nodes; `js/merge.js`, `js/tree.js` in the
extension's folder, `shell/js/command.js` shared with Settings). A category opens a list (a `push` action), a command
runs (`run`, the `nagi …` line as an argv, no shell; ctrl C copies it). A node's keys `hint` (dim text after a category's
name) and `tint` (its icon's color, above; a node without one takes its category's) are in `menu.json`. A search looks in the whole tree (name, keywords, hint, path) and says where each result lives.
The backend gives the whole tree once (`all`, `until` its two files): the launcher searches it (`Search.deep`), no process per key (47b2).
`nagi/capture` and `nagi/toggle` are hidden commands: the same tree opened on that category (`SUPER + CTRL + C`, the
Toggles applet's right click). `nagi menu [open|close|toggle] [capture|toggle]` still works and goes there.

**The tree since 45d2** (nothing the rest of Nagi already offers is repeated): Capture (Open Capture Bar, Record…,
Screenshots, Recordings Folder, Capture Settings: each one a command the capture already has), Settings (`nagi settings
open`), Install (Package, AUR Package, TUI, Web App), Remove (Package, TUI, Web App), Update (System, AUR Packages,
Firmware), Toggles. Install, Remove and Update run `nagi install|remove|update … --terminal`: a floating terminal
(48a; `system.md`, "Installers"). No Apps (the root searches apps), no Style / Configure (Settings), no System
(power is SUPER+ESC). The same extension has **root commands** (not in the tree, searched by name): *Switch Theme*
(`nagi theme list`, ↵ `nagi theme set`, the one in use has a ■), *Change Wallpaper* (Use Theme Default, then Nagi's
pictures and the user's, `nagi theme wallpaper`), and the actions *Lock*, *Suspend*, *Restart*, *Shut Down*, *Log Out*
(what the power menu runs, so the same confirmation dialogs; `ACTIONS` in `backend.mjs`) and *About Nagi*. The command's
icon is the mark `mark:凪` (an icon spec: one character in the display font, in the glyph's tile).
Not carried over from the old menu: menu extensions (the launcher's own format replaced them; the shipped example,
Downloads, is a native extension), favorites of an item *inside* the menu (Favorites are for root items), and the
app "Uninstall" action (it only logged "not implemented").

## Aliases, frecency and Recent (45f, the engine's)

**Aliases**: `aliases` in `launcher.json`, a command (`ext/cmd`) or a root item's key
(`apps/apps/<desktop id>`) → alias, never twice the same (`nagi launcher config alias`; the shell
says so while it is typed and keeps the old one). Set on the Configure page or ctrl K → Set Alias…
(the search field is the editor; empty removes it). The exact alias puts the item first, also in a
command's own local list; a row shows it, dim, before its accessories.

**Frecency** (`js/frecency.js`): running an item's first action adds a point, halved every
`halfLifeDays`. Kept in `<state>/launcher-recent.json` (0600); a backend's item is kept whole
(without `detail` / `hero`, up to 16 kB) so it can be listed and run again; one whose dragged file
is gone is not listed. A command with `recent: false` keeps nothing of its items.
**Recent**: with an empty search, below the Favorites, the last opened first. `launcher.json`
`recent`: `{ "halfLifeDays": 7, "count": 5, "exclude": [] }` (`exclude`: commands whose items stay
out of the section, e.g. `"files/files"`; they still rank). `nagi launcher recent list [--json] |
remove <key> | clear`; the root command **Clear Recent** (`nagi` extension) asks first.

## Files (45f, 47b, native, `backend.mjs`, Node)

`files/files`: files and folders by name or path, a list with the detail panel; from the root after 3
letters, 5 of them, under apps and commands. `fd` (`.gitignore` respected also outside git, hidden
ones left out), cancelled with the run. Preferences: **Folders** (comma separated, empty: the home),
**Excluded** (folders or names), **Show hidden files**, **Recent files** (how many before anything is
typed, 20), **Search with** fd | plocate (its index: faster, as old as its last update, `.gitignore`
not applied).
- **Search** (47b, `search.mjs`, pure): every word is in the name or in a folder above it (at least one in
  the name), case and accents aside; `nagi/docs` in that order, `docs/` folders only; `~/Dev`, `/etc/fst` complete a
  path (any case; `~/.con` finds hidden ones; outside the searched folders only what is right there).
  Order: more words in the name, the name itself, its start or a word's start, a folder before a file, the
  folders above, then the shallower, then by name.
- **Never missing**: what is right inside a searched folder is found even when an ignore file names it, and a
  linked folder there (`~/Documents` on another disk) is searched too (fd doesn't follow links).
- **Nothing typed**: "Folders" (the home's, by name) and "Recent files": what apps opened
  (`recently-used.xbel`) and what changed lately (fd `--changed-within`, 1, 7, then 30 days; at most 3 of a folder).
- **A folder** is entered with Tab (`enter`): its whole contents, folders first, `.gitignore` or not, and
  the search is inside it; `watch`ed. Move to Trash is offered only inside the searched folders.

Actions: Open File / Folder, Show in Folder, Copy File, Copy Path, Move to Trash (Undo); drag: the
file (the types below). Without `fd` it says how to install it (`nagi doctor`: `launcher-files`).
Env (tests): `NAGI_FILES_DIR`. Tests: `tests/launcher/search-files.test.mjs`, `recent.test.mjs`.

## Favorites (45d, the engine's)

ctrl K on any item of the root (a command or an app; not a backend's answer such as Math's) → **Add to Favorites** /
**Remove from Favorites**; a favorite also has **Move Up** / **Move Down** (with an empty search). With an empty search
the root shows "Favorites" on top, in that order, and not again below. Kept in `<state>/launcher.json`
(`{ "version": 1, "favorites": [keys] }`, a key is `command:ext/cmd` or `apps/apps/<desktop id>`): `nagi launcher
favorite add|remove|up|down <key>` and `favorite list [--json]`; a favorite whose app is gone is skipped and kept (Move skips it too: `up|down <key> --visible <json list>`, 45d2).
`js/favorites.js` is the pure part (tests: `tests/nagi-menu/command.test.mjs`).

## State and tests (45d)

Every state or cache folder goes through `lib/paths.mjs` (`stateDir`, `cacheDir`; `NAGI_STATE_DIR` first, then
`XDG_STATE_HOME`). `tests/env-guard.mjs` sets `NAGI_TEST_GUARD=1`; under it a folder that resolves inside the **real**
home (the passwd entry) throws, so a test that forgot to redirect one fails (`tests/launcher/isolation.test.mjs`).
Pass `NAGI_STATE_DIR`, `XDG_*`, `HOME` and `NAGI_QALC_DATA` temporary in a test that spawns a backend.

## Commands and code

`nagi launcher [open|close|toggle] [ext[/cmd]]` (toggle on another command goes there) ·
`status [--json]` (tests: open, focused, dragging, level, kind, mode, query, filter, place, selected,
items, titles, sections, actions, position, drag, pending, error, errorKind, detail, notice, undo, total,
configure, panel, extensions, apps, caps, thumbnails, timing) · `folders [<path>…]` (what the shell watches) · `ext list [--json] | new <name> | secret set|clear|status <ext> <id>` ·
`shortcuts [list|apply|check|set]` · `favorite add|remove|up|down <key> | list [--json]` · `recent list|remove|clear` · `config pref <ext> <id> <json> | alias <cmd|key> <alias|none>` · `submap hold [seconds]` (the key recorder's). IPC: `launcher`, `launcherStatus`, `launcherForget`. `nagi app index`: the
desktop files and the ids whose entry says `Hidden=true` (Quickshell's DesktopEntry has no
such property).

- `shell/launcher/`: `Launcher` (state), `LauncherExtensions` (scan, preferences, runs),
  `LauncherWatch`, `LauncherThumbs`, `LauncherRun`, `LauncherProcess`, `LauncherWindow`, `LauncherList`, `LauncherGrid`,
  `LauncherRow`, `LauncherTile`, `LauncherDetail`, `LauncherActions`, `LauncherIcon`,
  `KeyCap(s)`, `LauncherField`, `LauncherMarked`, `LauncherDragSource`,
  `LauncherConfigure`, `LauncherHero`, `LauncherHeroSide`; `js/` pure: manifest, actions, items, search, nav, view, configure, favorites, frecency, place, watch
  (tests: `tests/launcher/`).
  `bin/nagi-launcher.mjs` loads `js/manifest.js` too (one set of rules).
- `extensions/apps/`: Apps (builtin): DesktopEntries minus NoDisplay and Hidden, the first
  of each id (the user's folder first), icons through `AppIcons`, opened with `nagi app
  launch` (uwsm app, as the dock). Actions: Open Application, Show in Folder (ctrl ↵), Pin to
  Dock (ctrl P), Copy Desktop File Path (ctrl shift C); dragging one gives its .desktop file.
- Test extensions: `tests/launcher/extensions/` (copy them into a test `NAGI_CONFIG_DIR`,
  never `t-secret` into nested).
