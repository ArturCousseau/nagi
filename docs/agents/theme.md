**Read when** the task touches the kit (`kit/`, `nagi kit`), `nagi theme preview`, `nagi applet preview`, `nagi applet check`, the icon theme or folder color (`nagi theme icons`), the apps' colors (`nagi theme apps`), the wallpaper (`nagi theme wallpaper`), `theme.json`, or those rows of the Appearance page.

# The kit and the preview (54a)

- `kit/` ships in the release: `kit/AGENTS.md` (for an agent, ≤ 110 lines), `kit/themes.md` and `kit/applets.md` (one guide
  each, for both). Hama (a theme in `~/.config/nagi/themes`, an applet in `~/.config/nagi/applets`) and Oki (code in `shell/`, guide still to come) are its names. **A new token, arrangement
  value or screen a theme changes goes into `kit/themes.md` too**; `tests/kit/` checks its examples, names and commands.
- `nagi kit` (where it is, a line for an agent) · `nagi kit setup` (`<config>/AGENTS.md` and `CLAUDE.md`, asks, never
  overwrites an edited one; nothing on install; `--show` only prints) · `nagi kit preview [on|off|ask]` (`settings.json` `kit.preview`: only guides an agent).
- `nagi theme preview <theme|folder|file.json>… [--out f.html] [--open]` (`bin/nagi-theme-preview.mjs`): one HTML file, no
  network or script, each theme as `themes.js` resolves it with its accent. It draws in its own code, not QML: **a change to
  how a drawn piece looks, or a new arrangement value (`LAYOUTS`), is made there too** (the pieces it shares with the applet
  preview, the bar, the fonts and pictures: `bin/nagi-preview-lib.mjs`); compare with nested shots
  (`tests/visual/shots.sh`). Fonts are cut to the characters used (`bin/nagi-theme-font.mjs`; CFF and variable ones whole, up
  to 4 MB). A theme's text is escaped; a font or picture that leads out of the theme's folder is not embedded.
- `nagi applet preview <draft.json>… [--theme <id>]… [--out f.html] [--open]` (65a, `bin/nagi-applet-preview.mjs`): an applet drawn from
  a description of it, before its code: the bar near it and its panel, at 1:1, up to 6 drawings (drafts × themes). The draft's
  fields and rows are the tables `PIECES` and `ROWS` there; the guide's tables name the same ones (tested both ways). **A new
  part for the panels, or a change to how one looks, goes there and into `kit/applets.md`.** Only writes the HTML. The draft's
  own `icons` are data: `pathProblem` lets through only a path's commands with their numbers.
- **`kit setup` and an old `AGENTS.md`** (66a): a file that is, byte for byte, a text Nagi wrote (`kit_agents_text <version>`, for
  any install folder) and isn't today's is offered the new one; an edited one stays. **Changing that text after a release: keep the
  released one in `kit_agents_text` and in `KIT_TEXTS`** (`tests/kit/setup.test.mjs`).
- `nagi applet check <id|folder>` (66a, `bin/nagi-applet-check.mjs` + `shell/applet-check.qml`): the real applet, unlike the preview. It
  reads the manifest, runs the backend once as `AppletSlot` does, and loads the QML in a second Quickshell, offscreen, without data
  and then with it, a run for each theme. What counts as the applet's is decided in `readLog` (by the file the message names);
  the rest is noise. The QML has a home, runtime folder and config in `/tmp` and no bus; the backend has the user's environment.
  Every process carries `NAGI_APPLET_CHECK=<token>` and is ended by it, whatever group it is in. **`applet-check.qml` imports the
  modules `shell.qml` does** (tested): an applet can import only what its entry does. **A change to what `AppletSlot` or `PanelHost`
  gives an applet is made there too.** Offscreen Qt draws by software, where a `MultiEffect` draws nothing and takes its source with
  it: a component with one needs a plain way (`GraphicsInfo.api`: `ValueText`, `PixelSwitch`, `StampMark`).
- The recipes of `kit/applets.md` are whole applets: `tests/kit/applets.test.mjs` takes them out of the guide and checks them,
  `tests/nested/kit-applets.test.mjs` (opt-in) puts them on a nested bar.

- 54b: the screens less seen go under "More screens" (a `<details>`). `SCREENS` ties each figure to the rows of the guide's
  table marked "preview" (tested both ways). The login screen is drawn with the theme's own values, and for a draft with a
  picture of its folder in `greeter.wallpaper` (the shell itself takes only Nagi's); its caption says what the real one shows.

# From a user's theme to one of Nagi's

1. Draft it as a user's theme and choose with `nagi theme preview <folder> nagi-shizuka nagi-akane`.
2. **The whole file** (in a worktree, not a plain copy of the folder: `greeter-install.test.mjs` asks git for the commit): the draft in `<dir>/themes/<id>/` of a temporary `NAGI_CONFIG_DIR=<dir>` (`resolve` takes
   an id, not a folder), then `NAGI_PATH=$PWD bin/nagi theme resolve <id> | jq . > themes/nagi-<name>/theme.json` (it prints one
   line). It has every token, resolved.
   By hand: `name`; the pictures (a picture of the folder comes out as a full path: `wallpaper`, `lock.wallpaper`,
   `greeter.wallpaper` must be names); fonts of the folder (Nagi's themes use bundled or installed families);
   `accents` only if the theme offers a choice (`color.active` is then the first one). Read through the colors `themes.js`
   derived: they are now choices.
3. **Pictures:** the art in `default/wallpapers/src/`, then `nagi-dev wallpapers <name>` for `<name>/`, `lock/<name>/` and
   `greeter/<name>/` in 1920x1080, 2560x1440 and 3440x1440. A new SVG concept needs its anchor in `dev/wallpapers.mjs`. `lock/` and
   `greeter/` only with those arrangements in `akane`.
4. **Where it is registered:** the release (`dev/release/files.txt`), the greeter's copy, the CLI and Settings take
   `themes/*/theme.json` and `default/wallpapers/**/nagi-*` by themselves. By hand: `tests/theme/select.test.mjs` (the list, the same
   tokens as Shizuka, its rendered pictures), `tests/theme/user.test.mjs` (the list), with new pictures the counts in
   `tests/theme/wallpapers.test.mjs` and `tests/system/wallpaper.test.mjs`, `README.md`, `default/wallpapers/README.md`,
   `kit/themes.md` (the bases, the wallpapers' names), `AGENTS.md` (map), `tokens.md`.
   The preview needs nothing, unless there is a new `layout` value.
5. **Look:** `THEME=nagi-<name> tests/visual/shots.sh <dir>` in nested beside the preview, `nested greeter` for the login
   screen; `tests/visual/compare.sh` proves Shizuka and Akane didn't change. Then `nagi theme check` and `nagi-dev check`.

# Your own theme (task 47c)

A folder in `~/.config/nagi/themes/<id>/` with a `theme.json` that holds a `base` (a theme of
Nagi's) and only what changes. Everything else comes from the base, so a token Nagi adds later
never breaks an old theme.

```sh
nagi theme new "My Green" --from nagi-akane   # writes ~/.config/nagi/themes/my-green/theme.json
nagi theme set my-green                       # or Settings › Appearance, or Switch Theme
```

```json
{
  "name": "My Green",
  "base": "nagi-akane",
  "wallpaper": "leaves.jpg",
  "color": { "bg": "#102018", "bgAlt": "#163024", "active": "#40c060" }
}
```

- `new` writes the main colors, `scheme`, `font`, the level bar's `style`, `window` and the source's `accents`: a short file that shows where each is.
- Saving the file changes the shell at once (Hyprland's borders and windows, GTK and Qt: at the next `nagi theme set` or
  Hyprland reload, as with Nagi's themes).
- `base` missing: `nagi-shizuka`. `name` missing: the folder's name. Any token of `theme.json`
  (`tokens.md`) can be changed, group by group. Colors are `#rrggbb` or `#aarrggbb`.
- A color left out follows the one it belongs to when that one is set (47d, `FOLLOWS` in `themes.js`): `raised`
  the `surface`, `item` and `label` the `fg`, the greys (`fgMuted`, `fgSubtle`, `off`…) between `fg` and
  `bgAlt`, `line` the `border`, `activeText` the `active`… So a file with only the main colors, light or dark, is legible.
- **`scheme`** (53a): `"dark"` or `"light"`; missing, the base's. A light theme over a dark base: `themes.js` `turn` makes what
  the file leaves out read on its background (`warning`, `charging`, `danger*`, `off`, `tint*`: darker, same hue), the overview's
  cover light and puts `lock.veil` over the lock's picture. GTK and Qt go light with it.
- **`accents`** (53a): `[{ "id", "name", "active", "activeText"?, "activeFg"? }]`, the first the default. What is left out is made
  legible. `nagi theme accent list|get|set`, Settings › Appearance › Accent; kept per theme in `settings.json`
  `appearance.accents`. One that is gone: the default, with a warning. No list (Nagi's two): nothing is offered. A file that
  sets `color.active` and no list drops its base's.
- **`window`** (53a): Hyprland's windows, with limits (`tokens.md`); outside them, the base's value. After an edit: `nagi theme
  set <id>` again (it reloads Hyprland and writes GTK and Qt).
- **Danger isn't the accent**: a file that changes only `active` keeps the base's `danger`.
- `nagi theme check`: errors (a value not used) and warnings (`level` in `--json`: it works, but text under 4.5:1, a colored word
  or mark under 3:1, a background that isn't what `scheme` says). `nagi doctor` repeats both.
- `wallpaper`: a name of Nagi's (`nagi-sun-akane`) or a png / jpg / webp inside the theme's
  folder.
- **`font`** (53b), below. **`meter`** (53b): `style` `blocks` | `bar` | `slider`, and the smooth ones' sizes (`tokens.md`).
- **`lock.wallpaper`** (53b): the lock screen's picture, by the same rule: a name in `default/wallpapers/lock/` or a picture
  of the folder; `""`: none. It shows **only with `layout.lock` `akane`**: the `plain` one has no picture, so a theme over
  Shizuka also sets `"layout": { "lock": "akane" }`. A picture of the folder wins over the wallpaper the
  user chose, on the lock screen only; a name of Nagi's, or a picture that is missing, gives way to it. Text over a busy or
  pale picture: `lock.veil` (0–1).
- A folder named as a theme of Nagi's is ignored. Broken (not JSON, a bad color, a value of the
  wrong kind, an unknown base, a missing picture, the folder deleted while in use): the base's
  value, or `nagi-shizuka`, with a warning in the log, `nagi theme check` and `nagi doctor`.
- The login screen never reads the home folder: with a theme of yours it takes the base.
- The rule is `shell/js/themes.js`, run by the shell and by `nagi theme resolve <id>` (which
  Hyprland's `look.lua` reads); the greeter only needs the base (`install/greeter-files.sh`).

## A theme's fonts (53b)

Four roles in `font`: `display` (numbers, kanji, the time), `text`, `mono`, `monoSmall` (key caps, commands). Each is one of:

| Written | Is |
|---|---|
| `"Shippori Mincho"`, `"Zen Kaku Gothic New"`, `"Departure Mono"`, `"JetBrains Mono"` | Nagi's own, always there |
| `"Cantarell"` | a family installed on this machine (`fc-list : family`), in any case |
| `"fonts/Inter.ttf"` | a ttf / otf of the theme's folder |
| `["fonts/Inter-Regular.ttf", "fonts/Inter-Bold.ttf"]` | the files of one family: its weights |

```json
{ "base": "nagi-shizuka", "font": { "display": "Cantarell", "displayWeight": 600, "text": ["fonts/Inter-Regular.ttf", "fonts/Inter-Medium.ttf"] } }
```

- **A theme made before 53b that has `font.*` now gets it:** until then the shell ignored it. Not wanted: take the line out.
- Weights: `displayWeight`, `displayBoldWeight`, `textWeight`, `textMediumWeight` (100–900). A font without that weight draws
  the nearest it has. `renderType`: `native` | `qt`.
- **Never outside the folder:** an absolute path, a `..` or a link that leads out is refused. The folder itself may be a link
  (a dotfiles repo): link the folder, not the files.
- Can't be had (not installed, missing, broken, refused): the base's font, a warning in the log and in `check`. In a list, the
  good files are used.
- A glyph the font hasn't (kanji, arrows) comes from another: Nagi's four are always loaded, so kanji never needs one installed.
- `mono` draws nothing today: the block bars are always Departure Mono (`Theme.font.blocks`), whatever the theme says.
- Sizes are the theme's: a wide font may want smaller ones (`size.text`, `applet.*Size`…). Text too long for its place elides.
- Give a theme only fonts whose license lets you (OFL, for one), with the license beside them.
- A file changed in place (same name) needs a shell restart to be sure: Qt keeps the old one too. So does a font installed
  while the shell runs. A width of an installed family (a Condensed file of one you also have) may give the installed one.

How (`Theme.qml` `_draw`): `themes.js` `combine` says what is asked for (`fonts`), `fontProbe` where each file really leads, a
`FontLoader` reads it at once, and tokens and families change together (`drawn`): until the answer comes the theme before
stays, so no frame has the wrong font. At a start, `Theme.ready` holds the bar and the dock those few ms; only with font files.

## Light and dark by the clock (63a)

`nagi theme auto on|off`, `nagi theme auto times 07:00 19:00`, `nagi theme auto status [--json|--line]`; Settings › Appearance.
Off by default. At each time the theme turns into its pair; no location, no network, no systemd timer.

- **`pair`** in `theme.json`: the id of a theme of the other `scheme`, Nagi's or the user's. Nagi's four are two pairs. A theme of the
  user's **never has its base's**: no `pair`, no pair. `nagi theme new` doesn't copy it. Not installed, itself or of the same scheme: a
  problem in `nagi theme check`, and it counts as none (`themes.js` `pairProblem`, `nagi-theme-user.mjs` `glance`).
- **One side is enough:** the switch remembers the theme it left (`back`) and, while Nagi is in the one it went to by itself, returns
  to it, even if that one's own `pair` says another. Once back, the `pair` of the theme in use counts again. Another theme set by
  hand forgets it. `back` only counts while its `theme` is in use; going, it is written before the switch, returning, deleted
  after it, so a write that fails never loses the origin.
- **When** (`shell/js/themeauto.js` `decide`): a time is due if it came since the last one handled (`mark`), never by counting. So
  after a suspend, days off, a shell restart or a new clock it is applied once. `nagi theme set` marks what has come as handled: the
  choice stays until the next time. Turned on, or other times: at once.
  - The clock back by an hour or less is a correction: nothing. By more, or another time zone: switched only if it is now the other
    side of the day.
- **Who:** `nagi theme auto check` switches, as `nagi theme set` does (Hyprland, GTK and Qt where applied). `nagi shell run` runs it
  before the shell, only with the option on (some 75 ms); then `services/ThemeAuto.qml` when the next time comes, the setting
  changes, the computer wakes, the clock goes back or `/etc/localtime` changes. Between: two numbers compared once a minute.
- **Waits** for the capture layer, its countdown and a recording to end. Locked: switches, stays locked, what was typed stays.
- **Where:** the choice in `settings.json` (`appearance.auto`), `mark` and `back` in `<state>/theme-auto.json`, out of a dotfiles repo.
  `appearance.theme` is still the theme in use: a `settings.json` in a repo shows each switch as a change.
- The wallpaper the user chose stays in both; with none, each theme's. The accent is each theme's own.
- **The login screen doesn't switch:** it keeps the theme of its last installation (`nagi greeter install`).
- Tests: `NAGI_THEME_CLOCK=<file>`, the epoch seconds to take for now; only with `NAGI_NESTED=1` or the tests' guard. In nested:
  `date -d '2026-12-16 19:00' +%s > <file>`, `nested shell-restart NAGI_THEME_CLOCK=<file>`, then write the file again to move the
  clock. `tests/theme/auto.test.mjs`. Never the system's clock.

# Icon theme

One command writes every place that draws icons: `nagi theme icons [<name>] [--folders <color>] [--json]`
(`bin/nagi-theme.mjs`; `list [--json]`, `get`, `folders [list|get|<color>]`). No name: shows the theme in each place
(`--json`: `consistent` says whether they agree).

## Why the dock did not follow `gsettings` (40a)

`gsettings … icon-theme` reaches GTK apps only. The shell is Qt: `Quickshell.iconPath` (dock, menu, notifications,
alt-tab) asks Qt's `QIcon`, and Quickshell sets that theme **once, at start**, from `QS_ICON_THEME` if set, else from
qt6ct's `icon_theme` (`QT_QPA_PLATFORMTHEME=qt6ct`). So the dock took Papirus from `~/.config/qt6ct/qt6ct.conf`,
or a stale `QS_ICON_THEME` kept in the systemd user environment (`set-environment`). There is no resolver of
its own (nothing from omadock), and Quickshell 0.3.2 has no way to change the theme while running: a **shell restart**
applies it (`nagi shell restart`; the command prints that, it never restarts the shell by itself).

## Where it is written

| Place | What | Read by |
|---|---|---|
| Nagi state | `<config>/theme.json` `{ "iconTheme", "folderColor" }` | `nagi shell run`, the nested shell |
| GTK | `gsettings … icon-theme`, `gtk-3.0` and `gtk-4.0` `settings.ini` (`gtk-icon-theme-name`) | GTK apps, portal |
| qt6ct | `qt6ct/qt6ct.conf` `[Appearance] icon_theme` | Qt apps, the shell when no state |
| The shell | `nagi shell run` exports `QS_ICON_THEME` from `theme.json` (overriding a stale inherited one); none: unset, qt6ct's | Quickshell at start |

The unit needs no line for it (`shell run` does it), so there is no unit drift. `nagi doctor` (`icon-theme`) warns when
GTK, qt6ct and the state differ, and when the running shell (`/proc/<pid>/environ`) uses another theme than the state.
A theme is a folder in the icon dirs with an `index.theme` that has `Directories=` (not hicolor, not a cursor theme).

## Folder color

Gruvbox Plus only, with no root and no script: a user theme **`Nagi-Gruvbox`** in `~/.local/share/icons/`.
`nagi theme icons Gruvbox-Plus-Dark --folders blue` builds it and applies it in every place above;
`--folders default` removes it and goes back to the package's theme. `theme.json`: `iconTheme: "Nagi-Gruvbox"`,
`iconBase`, `folderColor`. `get` and the Settings list show the base; `Nagi-Gruvbox` is never offered.

- `index.theme`: `Inherits=<base>,breeze-dark,hicolor` (the base, then what the base inherits), `places/*` only.
  First line `# generated by nagi theme icons — do not edit`; a folder without it is never touched.
- **Which files:** in `places/scalable`, every name whose link chain ends in the theme's own color
  (`folder.svg` → `folder-plasma.svg`: `plasma`) gets a link to the same file of the chosen color
  (`folder-blue*.svg`, `user-blue-desktop.svg`). `places/16` has only the plain folder in color. Trash icons are
  left alone. Size aliases (`32 -> scalable`) are copied as aliases.
- Colors listed: those with `folder-<c>.svg` and `folder-<c>-documents.svg`.
- Another theme: the overlay goes, the color is remembered for the next Gruvbox.
- Package updates: the links point into the package, so they follow it. A renamed file leaves a link to nothing:
  `nagi doctor` `icon-overlay` warns; the same command rebuilds.

## Apps' colors (`nagi theme apps`)

**What Nagi themes (rule, 40b2):** the toolkits (GTK 3 and 4, Qt). **Never an individual app**
(Ghostty, a browser, an editor, any other): each keeps its own theme. No target, token or Settings row for one.

`bin/nagi-theme-apps.mjs`. One source: the theme in use, over its base and with its accent (`color.*`, `ansi.*`, `scheme`; 53a, before
it was always Shizuka). No color is written in the code. **`nagi theme set` and `accent set` write it again** (`refreshApps`) only
where it was applied and is still as we left it; never applied, `--reset`, or a line the user changed or took out: left alone. `nagi theme apps` generates and applies; `--reset` takes out; `status [--json|--line]` reads.

| Target | Generated | The user's file gets |
|---|---|---|
| GTK 3 | `~/.config/gtk-3.0/nagi.css` | `@import` at the top of `gtk.css`; `gtk-theme(-name)=adw-gtk3-dark`, or `adw-gtk3` (light; the same package) |
| GTK 4 | `~/.config/gtk-4.0/nagi.css` (named colors and libadwaita's variables) | `@import` at the top of `gtk.css`; `color-scheme prefer-dark` or `prefer-light` |
| Qt | `~/.config/qt6ct/colors/nagi.conf` | `color_scheme_path`, `custom_palette=true` in `qt6ct.conf` |

- Beside each app on purpose: the include is relative, so a config kept in a dotfiles repo gets no machine path.
- Every generated file starts with `generated by nagi theme apps — don't edit`; a file without it is never replaced
  (`blocked`). Those made before 57a say it in Portuguese (`OLD_HEADER`): still ours, `applied`, and in English once written again.
- `theme.json` `apps.edits` records exactly what was inserted or replaced: `--reset` gives the user's files back
  byte for byte, however many themes came between: a new value over our own keeps the record of the user's. What the user
  changed since stays.
- Writes go **through links**: a config kept in `~/dotfiles` stays a link, the line shows there as a change.
- **40b's Ghostty theme is taken out** by `apps` and `apps --reset`: `~/.config/ghostty/nagi-theme` (only with
  Nagi's header) and the `config-file = ?nagi-theme` line, byte for byte with the record. A `nagi-theme` of the
  user's own (no header, no record) stays, and so does its line.
- Accent and selection are `color.active`; destructive and error `color.danger`. A color with alpha is laid over `bg`.
- States: `applied`, `off`, `outdated` (tokens changed), `incomplete` (the line is gone),
  `blocked`, `unavailable`. `nagi doctor` `theme-apps` warns about any but `applied` once it was applied.

## Wallpaper (`nagi theme wallpaper`)

`bin/nagi-theme-wallpaper.mjs`; the shell draws it (`shell/wallpaper/`). State: `theme.json` `wallpaper` (`""`:
the plain color; no key: the active theme's own, `themes/<id>/theme.json` `wallpaper` (`nagi theme wallpaper default` goes back to it), else `nagi-horizon-ocean` of `default/nagi/settings.json`), watched by `Settings.qml`, so it applies at once and at login, and `wallpaperRefs`
(`[{ "path", "folder" }]`). `settings.json` `wallpaper` is read only while `theme.json` has none, and dropped on
the first set.

**Rule (40b2): never a wallpaper folder in the home or in Pictures.** Nagi makes none, looks in none by itself,
and never copies, moves or deletes a picture.

| Origin | Where |
|---|---|
| `nagi` | `default/wallpapers/<name>/<W>x<H>.png` (the repo's; listed once, by its 1920x1080) |
| `custom` | `~/.local/share/nagi/wallpapers/`, for whoever wants to drop files in: read if the user made it |
| `reference` | files and folders from anywhere, `--add` / `--remove` (paths only; a folder: its own pictures, not subfolders) |

- **Per screen:** the setting is one path; for one of Nagi's, `source.js` `sized()` draws the size of the screen's
  ratio (the smallest that covers it, else the largest). The user's own pictures are one file for every screen.
- **Art:** `default/wallpapers/src/*.svg`; `dev/bin/nagi-dev wallpapers` renders the PNGs (versioned; needs `rsvg-convert`, package
  `librsvg`: only for development, not in `packages.txt`). Wider: the
  full-width pieces span it, the rest keeps its size at the same fraction of the width (anchors in
  `dev/wallpapers.mjs`). License: `branding/LICENSE`.
- The one in use is listed wherever it is. `--list [--json]`: `origin`, `folder`, `missing`, `removable`.
- `--remove` takes an entry of the user's list; a picture of a referenced folder goes with the folder. Removing
  the one in use keeps it set, unless its file is gone (then the plain color).
- Thumbnails: `thumbs` (ffmpeg, 288x162, three at a time) into `~/.cache/nagi/wallpapers/`, named by a hash of
  path, mtime and size. `--list` never makes one, so it is quick.
- Appearance page, the Wallpaper section's `view: "wallpaper"` (`WallpaperView.qml`): the picture in use, Theme default, Plain color, then the grid (× on a removable one, Delete with the
  keyboard; a gone file is dashed, "Missing"), the referenced folders, "Add image…" / "Add folder…"
  (`QtQuick.Dialogs`, the portal's through qt6ct's `standard_dialogs=xdgdesktopportal`).
- `nagi doctor` `wallpaper`: warns when the one in use points to a file that is gone.

## Tests

`tests/theme/icons.test.mjs` (a small fake Gruvbox), `tests/theme/fonts.test.mjs` (fonts, `meter`, the lock's picture), `tests/theme/accent.test.mjs` (accents, scheme, windows, check, new; the light themes of `tests/visual/themes`), `tests/theme/apps.test.mjs` (hashes there and back, through many switches; 40b's
Ghostty theme taken out), `tests/system/wallpaper.test.mjs`, `tests/theme/wallpapers.test.mjs` (the renderer). Fake gsettings
(`tests/fake-bin`), `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, `NAGI_CONFIG_DIR` and `HOME` temporary;
`NAGI_THEME_FILE` for other tokens. Never the real gsettings, qt6ct, gtk.css or Ghostty.
By hand: set `NAGI_PATH` to the checkout (the session exports the main one).

**In nested** the shell has the real `HOME`: `nagi theme icons|apps` refuse to write the real `~/.config` or
`~/.local/share` there (`NAGI_NESTED=1`). Restart it with test folders:
`nested shell-restart HOME=<t> XDG_CONFIG_HOME=<t>/.config XDG_DATA_HOME=<t>/.local/share XDG_CACHE_HOME=<t>/.cache`.
A GTK app that should see them: also `GSETTINGS_BACKEND=keyfile GDK_DEBUG=no-portals ADW_DISABLE_PORTAL=1`, and
set `icon-theme` with `/usr/bin/gsettings` under the same variables.
