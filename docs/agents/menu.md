**Read when** the task touches the Nagi menu (the launcher): `shell/menu/`, `menu.json`, `nagi menu`, its search, actions or favorites, **or you are writing a menu extension** ("Extensions").

# The Nagi menu

The new launcher (`launcher-extensions.md`, 45a) will replace it once it covers it all (45b–45d); until then both live, and this one stays as it is.

Hierarchical menu in one column, Raycast layout, and the base for Raycast-like extensions. Looks follow the shell's rules: square corners, everything from
`Theme`, text through `Label`.
"Ask agent" is **not** part of it (deferred): no item, screen, `agents.json` or `nagi agent`.

## Sources and items

Everything listed comes from a **source** and is an **item with actions** (`js/items.js`).
Internal sources: the tree (`menu.json`) and the installed apps. External: the extensions.
An item's first action is ↵ (its title is the action bar's primary label); ctrl K lists them
all. Default actions:

| Item | Actions (key) |
|---|---|
| menu command | Run Command · Copy Command (ctrl C) · Add / Remove Favorite (ctrl D) |
| category | Open (enters) · Copy Command, `nagi menu open <id>` (ctrl C) · favorite (ctrl D) |
| app | Open · Pin to Dock (ctrl shift P) · Copy Desktop File Path (ctrl C) · favorite (ctrl D) · Uninstall, asks, `nagi pkg remove` only logs for now (ctrl shift X) |
| file | Open · Open in Editor (ctrl E) · Show in Folder (ctrl O) · Copy Path (ctrl C) · Move to Trash, asks (ctrl shift D) |

## Actions

`js/actions.js`. `{ "title": "…", "type": …, "key"?: "ctrl e", "confirm"?: …, "id"?: "…" }`:

| `type` | Fields | Does |
|---|---|---|
| `run` | `argv`: list of strings | closes the menu, runs it, **no shell**; `argv[0]` `"nagi"` = this repo's `bin/nagi`. Output goes to the shell log |
| `copy` | `text` | wl-copy; the menu stays, the action bar says "Copied" for `motion.menuCopied` |
| `open` | `target`: file path or URL | `nagi open` (gio open, else xdg-open) |
| `push` | `level`: a category id, or `items` (+ `listTitle`) | enters it; a list of `items` (same shape as an extension's) filters by title, subtitle, keywords |
| `favorite` | | add / remove (tree items and apps only: dropped from extensions' items) |

`key`: ctrl and/or alt, optional shift, one letter or digit; ctrl K / N / P are the menu's.
`confirm`: `true` or `{ "title", "detail", "button" }`: the menu closes and Nagi's dialog
asks (`Dialogs.ask`, focus on Cancel, no countdown). Anything destructive must set it.

## The tree

`default/nagi/menu.json`, then `<config>/menu.json` merged **by `id`** (`js/merge.js`), live:
- a known id changes that node wherever it is (write it flat at the top level, or nested):
  its fields override; giving `command`, `source` or `children` replaces what it was;
- a new id is added to the level it is written in, at the end;
- `"hidden": true` removes it; `"after": "<id>"` moves it right after that node (`""`: first
  of its level).

```json
{ "items": [
  { "id": "capture.region", "hidden": true },
  { "id": "system", "after": "apps" },
  { "id": "notes", "label": "Notes", "icon": "pencil", "command": "nagi open ~/notes", "after": "capture" }
] }
```

A node: `id` (unique in the tree, no spaces or `/`; by convention `parent.child`), `label`,
`icon` (a name in `shell/icons/icons.json`), optional `section`, `detail` (at the right
instead of the command), `keywords` (searched, not shown), and exactly one of `children`,
`command` or `source` (`"apps"` or an extension's id). `command` is always a `nagi …`
command (words and quotes, `~` expanded, no shell); one that doesn't exist yet only logs
"not implemented yet". A broken node is left out with a warning.

Apps: `DesktopEntries` without `NoDisplay`, by name; id `app:<desktop-id>`. Their `.desktop`
paths come from `nagi app paths`.

## Extensions

A folder `<id>/` (lowercase letters, digits, `-`) with `manifest.json` and an executable
backend. Looked up in `default/nagi/menu/extensions/` (repo), then
`~/.local/share/nagi/menu/extensions/`, then `<config>/menu/extensions/`; a later one with
the same id wins whole. Read at shell start and every time the menu opens.
`nagi menu extension new <id>` writes a working skeleton; `extension list [--json]` shows
state. Shipped example: `downloads` (read it first).

Each extension gets a category at the end of the root (its level lists the backend's items
for the query, empty query included). To move, rename or hide it: a user `menu.json` entry
with `"id": "<id>"`.

**manifest.json**

| Key | Default | |
|---|---|---|
| `title` | required | category and section name |
| `id` | folder name | if given, must equal it |
| `icon` | `apps` | a name in `shell/icons/icons.json` |
| `requires` | `[]` | commands; one missing → not loaded (INFO log) |
| `backend` | `backend.sh` | executable, relative to the folder |
| `rootSearch` | `false` | also searched from the root, in its own section after Commands and Apps |
| `minQuery` | 2 | characters before the root runs it (never on an empty search) |
| `timeoutMs` | 2000 | 100–10000 |
| `view` | — | reserved: a screen of its own in QML. Not read yet |

**Input**: one argument, JSON: `{"query": "rep", "context": "root" | "list", "limit": 50}`.
The backend filters; the menu underlines what matches in the titles.

**Output** (stdout): `{"items": [item, …]}`, at most `limit`.

| Item field | |
|---|---|
| `id`, `title` | required; `id` unique within the answer |
| `subtitle`, `icon`, `section`, `keywords` | optional; `section` groups inside the extension's level |
| `detail` / `accessory` | text at the right (`detail` in mono) |
| `kind: "file"` + `path` (absolute) | gets the file actions when it names none |
| `actions` | see "Actions"; required for items that aren't files |

**Process**: each run is its own process under `timeout`, started `motion.menuDebounce`
after the last keystroke and cancelled (its process group) when the query changes. Non-zero
exit (first stderr line), timeout, invalid JSON or the wrong shape: that section disappears
and one `menu: extension <id>: …` warning is logged. Bad items or actions are dropped alone.
No shell is involved: the query is data (`jq -r .query <<<"$1"`), never `eval`.

**Minimal example**

```sh
# manifest.json: {"title":"Hello","requires":["jq"],"rootSearch":true}
#!/usr/bin/env bash
set -euo pipefail
q=$(jq -r .query <<<"$1")
jq -nc --arg q "$q" '{items: [{id: "hi", title: ("Hello " + $q),
  actions: [{title: "Copy", type: "copy", text: $q}]}]}'
```

Test a backend from the terminal:
`NAGI_DOWNLOADS_DIR=/tmp/x default/nagi/menu/extensions/downloads/backend.sh '{"query":""}' | jq`.
Downloads reads `NAGI_DOWNLOADS_DIR`, else `XDG_DOWNLOAD_DIR` / `xdg-user-dir`; tests and
nested (`$XDG_RUNTIME_DIR/nagi-dev/nested/downloads`) use a test folder, never the real one.

## Window and layout

`MenuWindow`: a layer window `menu.width` × `menu.height` (namespace `nagi-menu`, overlay
layer, exclusive keyboard focus) on the focused monitor, centred, top at `menu.topFraction`.
Fixed height: the list scrolls. A click outside closes it (focus grab). Closing gives focus
back to the window behind. Top to bottom:
- **Search** (`menu.searchHeight`). In a submenu: ← button, a tag with the path
  ("Capture", "Configure › Display"), placeholder "Search Capture…". With a query: "N results".
- **List**: section labels (`font.monoSmall`, uppercase), rows of `menu.rowHeight`: icon, title,
  dim subtitle; at the right the command (mono), count + › (category), "Application" or an
  extension's `detail` / `accessory`.
  Focus is a background only. Matched text is underlined in `active`.
- **Action bar** (`menu.footerHeight`): 凪 + path (or "Copied"); the first action + ↵;
  "Actions ctrl K".
- **ctrl K panel**: over the list (dimmed), above the bar at the right: the item's name, its
  actions with keys (scrolls past `menu.panelListHeight`), and its own search.

Empty query: the root shows "Favorites" (when there are any) then "Categories"; a submenu
shows its children under their `section` labels.

## Keyboard and mouse

| Key | Does |
|---|---|
| ↑ ↓, ctrl N / P | move (round the ends) |
| ↵ | the first action |
| → | enter a category (cursor at the end of the search) |
| ← or Backspace, search empty | back one level (its search and selection return) |
| Esc | panel open: close it. Else clear the search, else back, at the root close |
| ctrl K | the action panel |
| an action's key | runs it (ctrl C only with no text selected in the field) |

Mouse: a pointer that **moves** over a row selects it (one resting where a list appears
doesn't: `Menu.pointerMoved`), a click runs its first action, the wheel scrolls; ←, the primary action and
"Actions" are clickable.

## Search

`js/search.js`: substring, case and accent insensitive; every word of the query must match.
At the root: all levels and the apps, in "Commands" (categories too, when their name
matches) and "Apps", then a section per `rootSearch` extension; the subtitle is the origin ("Capture", "Configure › Display"), for an
app its matched generic name or keyword. In a submenu: only it and below. A word may match
a category on the way if another matches the item itself; keywords and generic names match
only at the start of a word. Best first: start of the label, start of a word, middle,
keywords, path; ties in tree order.

## Favorites

`$NAGI_STATE_DIR/menu.json` (default `${XDG_STATE_HOME:-~/.local/state}/nagi/menu.json`):
`{"version": 1, "favorites": [ids]}`, in the order added, written atomically by the shell,
watched. Any item can be one (actions, categories, apps). Ids gone from the tree aren't
shown (and stay in the file). Nested uses its own `NAGI_STATE_DIR`.

## Commands and code

`nagi menu [open|close|toggle] [path]` (default toggle; path: a category id, or names joined
by `/`) · `nagi menu favorite add|remove <id>` · `favorite list` · `copy <id>` (that item's
copy action) · `extension list [--json] | new <id>` · `status [--json]` (tests: open,
focused, path, query, selected, items, sections, actions, panel, notice, extensions,
favorites). Used by actions: `nagi app path <id> | paths`, `nagi open --editor|--folder
<path>` (`--folder`: `FileManager1.ShowItems`, the file selected; no answer: opens the parent), `nagi trash put <path>` (honours `NAGI_TRASH_DIR`; nested refuses the real trash),
`nagi pkg remove <id>` (stub). IPC: `menu`, `menuStatus`, `menuFavorite`, `menuCopy`.
Keybinds (`default/hypr/bindings.lua`): `HYPR + SHIFT + SPACE`; `HYPR + SPACE` is `nagi
launch apps` (Vicinae, else Apps; nested: always Apps); `SUPER + CTRL + C` Capture. Nested's default mode: `SUPER + ALT + SPACE` for the menu.

Logic is pure JS in `shell/menu/js/` (tests: `tests/menu/`); `Menu.qml` holds the state,
`MenuExtensions.qml` the extensions and their runs.
The delegates of a list with a JS array model get **copies** of the rows: use `row.at`,
never `indexOf(modelData)`. `right`, `left`, `top`… are `Item` anchor lines: not property names. A QML method can't be named after a JS global (`escape`).
