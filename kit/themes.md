# Make your own Nagi theme

This guide is for a person and for an agent. It covers **Hama** (浜, the shore): a theme of
your own in `~/.config/nagi/themes`, built from what Nagi already offers. It survives
`nagi update`. What needs new code is **Oki** (沖, the open sea): see the end.

Nagi's own themes are next to this folder: `../themes/nagi-shizuka/theme.json` (quiet, plain
arrangement) and `../themes/nagi-akane/theme.json` (its own palette, wallpaper and
arrangement), and their light ones, `nagi-shizuka-light` and `nagi-akane-light`. `nagi kit`
prints where this folder is.

## In 5 minutes

Note the theme you use now, then paste:

```sh
nagi theme get
mkdir -p ~/.config/nagi/themes/my-sea
cat > ~/.config/nagi/themes/my-sea/theme.json <<'EOF'
{
  "name": "My Sea",
  "base": "nagi-shizuka",
  "color": {
    "bg": "#0e1a1f", "bgAlt": "#12232a", "surface": "#1a313a",
    "fg": "#cfe6e4", "active": "#e8a33d"
  }
}
EOF
nagi theme set my-sea
```

The shell changes at once. Back: `nagi theme set nagi-shizuka` (or the id you noted).

To start from a file with more of the values written out:

```sh
nagi theme new "My Green" --from nagi-akane   # ~/.config/nagi/themes/my-green/theme.json
nagi theme set my-green
```

## How a theme works

A theme is a folder with a `theme.json`. It names a `base` (one of Nagi's) and holds only
what changes. Everything else comes from the base, so a value Nagi adds later never breaks it.

- The folder's name is the theme's id (letters, digits, `.` `_` `-`). `nagi-…` names of
  Nagi's are taken. `name` is what Settings shows.
- `base` left out: `nagi-shizuka`.
- Change any value of the base's `theme.json`, group by group: `{ "size": { "bar": 40 } }`.
- Keep each value's kind: a number stays a number, a color is `#rrggbb` or `#aarrggbb`
  (alpha **first**).
- A misspelled name is ignored in silence in most groups. Copy names from the base's file.
- When you save the file, the shell changes at once. Hyprland's windows, GTK and Qt change at
  the next `nagi theme set <id>`.

The values that matter most:

| Value | What it paints |
|---|---|
| `color.bg` / `bgAlt` / `surface` / `surfaceAlt` | desktop; bar, panels and dock; cards and menus; the highlighted row |
| `color.fg` / `fgMuted` / `fgSubtle` / `off` | text, from strongest to turned off |
| `color.border` / `line` / `barLine` | frames and empty blocks; dividers and panel edges; the line under the bar |
| `color.active` / `activeFg` / `activeText` | what is selected or on; text on that fill; it as text |
| `color.danger` / `dangerText` / `dangerFg` | what deletes, ends or failed |
| `color.warning` / `charging` | needs attention; charging |
| `color.tintBlue` … `tintYellow` | the icons of Settings and the launcher |
| `scheme` | `"dark"` or `"light"` |
| `font.display` / `text` / `monoSmall` | numbers, clock and kanji; text; commands and key caps |
| `size.bar` / `text` / `textSmall` / `icon` | the bar's height; text sizes; icon size |
| `radius.chip` / `panel` | corners of small squares and of panels (0: square) |
| `bar.gap` / `iconGap` / `edge` | the bar's spacing |
| `dock.iconSize` / `radius` | the dock's icons and corners |
| `meter.style` | level bars: `blocks`, `bar` or `slider` |
| `window.*` | Hyprland's windows |
| `wallpaper`, `lock.wallpaper` | the pictures |
| `layout.*` | how the pieces are arranged |

For every other value, read the base's `theme.json`.

## Colors

For a theme of your own colors, give at least `bg`, `bgAlt`, `surface`, `border`, `fg` and
`active`. A color you leave out follows the one it belongs to, **when you set that one**:

| Set | These follow, unless you set them |
|---|---|
| `bg` | `bgAlt`, then `surface`, `surfaceAlt`, `border`, the lines |
| `fg` | `fgStrong`, `item`, `label`, the big numbers, the greys (`fgMuted`, `fgSubtle`, `off`…) |
| `border` | `line`, then `barLine` |
| `active` | `activeText` (and `selection`, in a theme over Shizuka) |

The greys are mixed between your `fg` and `bgAlt`. Any other color keeps the base's value.

### Light and dark

Take the base of the scheme you want: `nagi-shizuka` or `nagi-akane` for a dark theme,
`nagi-shizuka-light` or `nagi-akane-light` for a light one. The arrangement is the same in each
pair; the wallpaper, the icons' tints, the key caps, the glows and GTK and Qt already fit:

```json
{
  "name": "Paper",
  "base": "nagi-shizuka-light",
  "color": {
    "bg": "#eceae4", "bgAlt": "#f6f4ef", "surface": "#e0ddd4",
    "border": "#b9b4a7", "fg": "#23252d", "active": "#2f5fae"
  }
}
```

`scheme` is the base's. Setting the other one (`"scheme": "light"` over a dark base) also works:
Nagi darkens the warning, danger, greys and tints you left out until they read. The wallpaper,
the glows and Akane's key caps (`keyTop`, `keyBottom`) stay as made for the dark one: set them too.

### A light and a dark one that take turns

Nagi can switch between light and dark at two times of the day (Settings › Appearance, or
`nagi theme auto on`). `pair` says which theme yours turns into: the id of one of the other
`scheme`, yours or Nagi's.

```json
{
  "name": "Paper",
  "base": "nagi-shizuka-light",
  "pair": "nagi-shizuka"
}
```

- With two of your own, say it in both or only in one: Nagi goes back to the theme it came from.
- The base's pair isn't yours: without `pair`, your theme stays day and night.
- `nagi theme check` says when it can't be used: not installed, itself, or of the same scheme.
- `nagi theme auto status` shows the pair in use and what comes next.

### Accent and danger

`active` is the one accent: selected, on, today, unread, focus, the active window's border.
`danger` is apart and stays red when you change `active`. Don't make one stand for the other.

A theme may offer a choice of accents. The first is the default:

```json
{
  "base": "nagi-shizuka",
  "accents": [
    { "id": "amber", "name": "Amber", "active": "#e8a33d" },
    { "id": "moss", "name": "Moss", "active": "#8fbf6a" }
  ]
}
```

Choose with `nagi theme accent set moss` or in Settings › Appearance. `activeText` and
`activeFg` may be given per accent; left out, they are made legible.

## Fonts

Four roles: `display` (numbers, kanji, the time), `text`, `mono`, `monoSmall` (commands, key
caps). `mono` draws nothing today: the block bars are always Departure Mono.

| Written | Is |
|---|---|
| `"Shippori Mincho"`, `"Zen Kaku Gothic New"`, `"Departure Mono"`, `"JetBrains Mono"` | Nagi's own, always there |
| `"Cantarell"` | a family installed on this machine (`fc-list : family`) |
| `"fonts/Inter.ttf"` | a ttf or otf in the theme's folder |
| `["fonts/Inter-Regular.ttf", "fonts/Inter-Medium.ttf"]` | the files of one family: its weights |

```json
{ "base": "nagi-shizuka", "font": { "display": "Cantarell", "displayWeight": 600 } }
```

- Weights: `displayWeight`, `displayBoldWeight`, `textWeight`, `textMediumWeight` (100–900).
- Files must stay inside the theme's folder. To keep a theme in a dotfiles repo, link the folder.
- A font that can't be had: the base's, and `nagi theme check` says why.
- Kanji come from Nagi's fonts when yours has none.
- A wide font may want smaller sizes (`size.text`, `applet.itemSize`).
- Ship only fonts whose license allows it (OFL, for one), with the license beside them.
- A font file replaced under the same name, or a font installed while Nagi runs, needs
  `nagi shell restart`.

## The bar

A theme sets its height (`size.bar`), bottom line (`size.barBorder`, `color.barLine`), text and
icon sizes (`size.text`, `size.icon`), squares (`size.chip`, `radius.chip`), spacing (`bar.*`)
and colors (`color.bgAlt`, `fg`, `active`). Which applets it shows, and their order, are not the
theme's: Settings › Bar & applets, or `nagi applet`.

## Windows

```json
{ "base": "nagi-akane", "window": { "border": 2, "radius": 10, "gapsIn": 6, "gapsOut": 12, "inactiveOpacity": 0.9, "blur": 4 } }
```

| Value | Range | Is |
|---|---|---|
| `border` / `radius` | 0–10 / 0–30 px | the border (`color.active` focused, `color.border` others) and corners |
| `gapsIn` / `gapsOut` | 0–50 / 0–100 px | around each window / to the screen's edge |
| `opacity` / `inactiveOpacity` | 0.5–1 / 0.3–1 | the focused window / the others |
| `blur` | 0–10 | behind a see-through window |

After an edit: `nagi theme set <id>`. What your own `~/.config/hypr/user.lua` sets wins over
the theme.

GTK and Qt apps take the theme's colors only if you turned that on (`nagi theme apps status`;
`nagi theme apps` turns it on and edits their config files, `--reset` puts them back). Other
apps (terminals, launchers of your own) keep their own theme.

## Wallpaper and lock screen

`wallpaper` is a png, jpg or webp inside the theme's folder (`"sea.jpg"`), or one of Nagi's:
`nagi-emblem-`, `nagi-horizon-`, `nagi-minimal-` or `nagi-quiet-` with `dusk`, `night` or
`ocean`; `nagi-quiet-stamp`; `nagi-sun-akane`; for a light theme, `nagi-horizon-day` and `nagi-sun-dawn`.

A wallpaper you chose yourself stays on your desktop. `nagi theme wallpaper default` goes back
to the theme's.

The lock screen has a picture only with `layout.lock` `akane`:

```json
{
  "base": "nagi-shizuka",
  "layout": { "lock": "akane" },
  "lock": { "wallpaper": "nagi-sun-akane", "veil": 0.3 }
}
```

`lock.wallpaper` is a picture of the folder, `nagi-sun-akane` or `nagi-sun-dawn`. `lock.veil` (0–1)
lays `color.bg` over it so text reads. `greeter.wallpaper` is the same for the login screen, with
`layout.greeter` `akane`; only the preview shows a picture of yours there (see the limits).

## Arrangements

`layout.*`: the first value is Shizuka's, the second Akane's, dark or light. You may mix them.

| Value | First | Second |
|---|---|---|
| `headline` | `inline`: a panel's number beside its meter | `stacked`: a big number on top, the meter under it |
| `meter` | `fixed`: 14 blocks at most | `full`: the meter spans the panel |
| `divider` | `space`: dividers stop at the padding | `line`: dividers go edge to edge |
| `connection` | `row`: the current Wi-Fi or Bluetooth is a list row | `headline`: it is shown big on top, with its buttons |
| `focus` | `marker`: a square after the chosen item, a band on hover | `square`: the square and a brighter name, no band |
| `feedback` | `plain`: simple notifications and OSD | `akane`: underlined actions, a red glow on critical; a framed OSD |
| `dialog` | `plain`: compact confirmations | `akane`: more space, a big countdown, larger buttons |
| `lock` | `plain`: flat, the hint under the field | `akane`: a picture, a graded time, the hint in the field |
| `switcher` | `plain`: Alt+Tab and Super+Tab | `akane`: glowing selection, framed cells |
| `dock` | `plain`: soft edge, short dividers | `akane`: thin line edge, full-height dividers, a glowing mark |
| `capture` | `plain`: compact capture bar | `akane`: a taller bar, a big size label |
| `greeter` | `plain`: the emblem behind | `akane`: a picture, centered people and field |
| `launcher` | `plain`: outlined key caps | `akane`: filled key caps, quieter text |
| `settings` | `plain`: boxed search, a band on the current page | `akane`: lines between rows, a line under search |

`lined` power menu tiles need `divider` `line` and `focus` `square` together. The greeter's
arrangement shows only with one of Nagi's themes; the preview draws yours.

## Every screen a theme changes

Look at them after `nagi theme set`. "Preview" means `nagi theme preview` draws it (the
less seen ones under "More screens").

| Screen | Values | Arrangement | Open it |
|---|---|---|---|
| Top bar | `size`, `bar`, `workspace` | — | always there; preview |
| Applet panels | `applet`, `panel`, `meter` | `headline`, `meter`, `divider`, `connection`, `focus` | `nagi panel open audio` (`battery`, `network`, `bluetooth`, `clock`); `nagi panel close audio`; preview |
| Notifications | `notification` | `feedback` | `nagi notify test` (`critical`); preview |
| OSD | `osd` | `feedback` | `nagi osd volume 60` (changes no volume); preview |
| Launcher | `launcher` | `launcher`, `focus` | `nagi launcher open`; `nagi launcher close`; preview |
| 凪 menu | `launcher` | `launcher`, `focus` | `nagi launcher open nagi` |
| Settings | `settings`, `color.label`, `tint*` | `settings`, `connection` | `nagi settings open appearance`; `nagi settings close`; preview |
| Dock | `dock` | `dock` | bottom edge of the screen; preview |
| Alt+Tab | `alttab` | `switcher` | `nagi alttab open`; `nagi alttab cancel`; preview |
| Super+Tab | `overview`, `color.backdrop` | `switcher` | `nagi overview open`; `nagi overview close`; preview |
| Screen capture | `capture`, `color.selection`, `scrim*` | `capture` | `nagi capture ui region`, then Esc; preview |
| Recording | `recording` | `headline` | only while you record; preview |
| Confirmations | `dialog`, `button` | `dialog` | preview. Don't open one to look: its countdown acts |
| Power menu | `power` | `divider`, `focus` | `nagi power menu`, then Esc; preview |
| Password request | `polkit`, `dialog`, `lock` | `dialog`, `lock` | `nagi polkit demo`, then Esc (type nothing); preview |
| Lock screen | `lock` | `lock` | preview. The real one is Super+Ctrl+L, and takes your password to leave |
| Wallpaper | `wallpaper` | — | an empty workspace; preview |
| Windows | `window`, `color.active`, `border` | — | any window; preview |
| GTK and Qt | `color`, `scheme` | — | a GTK app, with `nagi theme apps` on |
| Login screen (greeter) | `greeter` | `greeter` | `nagi greeter demo`, Esc to leave (see the limits); preview |

## Check

```sh
nagi theme preview my-sea nagi-shizuka --open   # side by side, in your browser
nagi theme check                                # errors, and text that is hard to read
```

`nagi theme preview` takes a theme's id, a folder with a `theme.json` or a `.json` file, so a
draft anywhere works without installing it. It writes one HTML file (`--out file.html`) with
everything inside, which you can send to someone. It is an approximation: its footer says what
it doesn't draw. It also lists the contrast of the main colors.

`nagi theme check` reads the themes in `~/.config/nagi/themes` and the one in use. An error
means a value is not used. A warning means it works but is hard to read (text under 4.5:1, a
colored mark under 3:1).

## Undo

- `nagi theme set nagi-shizuka` (or the theme you had).
- A theme of yours is only its folder. Move or delete it, after choosing another.
- `nagi theme wallpaper default`, `nagi theme apps --reset`.

## Common mistakes

| You see | Why |
|---|---|
| The theme isn't in the list | no `theme.json` in the folder, or the folder has a name of Nagi's |
| All of it looks like the base | the JSON doesn't parse (a trailing comma?): `nagi theme check` |
| One value doesn't change | a misspelled name, a wrong kind (`"8"` for 8) or out of range |
| A color is wrong | `#abc` isn't accepted; with alpha it is `#aarrggbb`, not `#rrggbbaa` |
| Windows or GTK apps kept the old colors | run `nagi theme set <id>` again |
| `layout.…` does nothing | a value that isn't in the table above is read as the first |
| The wallpaper didn't change | you chose one before: `nagi theme wallpaper default` |

## Limits today

- The login screen never reads your home folder: with a theme of yours it shows the base. The
  preview draws it with your theme all the same, and says so.
- Nagi's own icons can't be replaced by a theme. App and folder icons come from the icon
  theme (`nagi theme icons`), which is not part of a theme.
- There is no transparency value for the bar, the dock or the panels.
- Alt+Tab and Super+Tab thumbnails don't follow the theme's window corners or opacity.
- Your `user.lua` wins over the theme.

## When it is Oki

If no value or arrangement above gives what you want (a new arrangement, another widget,
something moved, a new effect), it needs a change to the code in `shell/`. An update would
overwrite an edit of the installed files, so work in a full clone:

```sh
nagi dev setup          # clones Nagi's repository; installs nothing
```

Then read the `AGENTS.md` of the clone. A guide for Oki comes later.
