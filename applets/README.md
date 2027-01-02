# Applets

Everything on the Nagi bar is an applet, `凪` included (`applets/system`, drawn by the bar
itself at its left edge). An applet is a folder:

```
applets/<id>/
├── manifest.json   required
├── Widget.qml      required: what shows on the bar
├── Panel.qml       optional: popup on click (see "Panel.qml")
└── backend.sh      optional: prints JSON (see "Backend")
```

- **Where applets live:** the repo's applets are in `applets/`. Your own go in
  `~/.config/nagi/applets/<id>/`, and they win when the id is the same.
- **Where they show:** `~/.config/nagi/bar.json` says which applets appear and
  where. When that file is missing, the bar uses `default/nagi/bar.json`.
- **Live reload:** the shell watches both `bar.json` files and both applet folders, and, of each
  applet on the bar, `manifest.json`, `Widget.qml`, `Panel.qml` and `backend.sh` (a `stream` is
  ended and started again). A change reloads the bar while it runs. Not watched: `js/` and other
  QML files of an applet (the engine keeps what it read: `nagi shell restart`, also for a `.qml`
  added after the applet loaded), other scripts.
- **Making one:** [`kit/applets.md`](../kit/applets.md) is the guide, with recipes; this file is
  the reference.

```json
{ "left": ["workspaces"], "center": ["clock", "toggles"],
  "right": ["audio", "battery", "bluetooth", "network", "notifications"] }
```

An entry is an id, or an object with an id plus settings for that applet:
`{ "id": "battery", "showPercent": false }`. The order in each list is the order on the bar.
In the center, two applets that show get a divider between them (the date │ the toggles).
One spacing on the whole bar: `bar.gap` (14) between applets, `bar.iconGap` (6) icon ↔
number inside one, icons `size.icon` (14), text `size.text` (13).
`"collapsible": true|false` in an entry overrides the manifest. In the right section the
collapsible applets always sit together left of `‹`, keeping their relative order.

## manifest.json

| Field | Meaning |
|---|---|
| `id` | same as the folder name |
| `name`, `version` | for humans |
| `description` | one short line, for Settings › Bar & applets |
| `icon`, `tint` | its icon there: a name of `shell/icons/icons.json` and a `color.tint*` (`neutral`, `blue`, `cyan`, `purple`, `green`, `orange`, `yellow`; never red). Missing: a plain one |
| `requires` | commands that must be in `PATH` (the shell also looks in `~/.local/bin`). If one is missing, the applet doesn't load (INFO in the log, `requires` in `nagi applet list`) |
| `mode` | `none` (no backend), `poll` or `stream` |
| `interval` | seconds between runs, `poll` only |
| `section` | suggested section: `left`, `center` or `right` |
| `collapsible` | `true`: on the right, it sits left of `‹`, which hides and shows these applets |
| `fixed` | `true`: the bar draws it itself, never from `bar.json`; `nagi applet enable/move/disable/collapsible` refuse it (`system`, the 凪; `recording`, the chip shown first on the right while recording) |
| `status` | optional, `"wip"`: work in progress. `nagi applet list` and Settings say so; `enable` warns. The extra applets but GitHub are `wip`; none is in the default `bar.json` |
| `settings` | default settings, merged under the `bar.json` entry's own settings (`{}` with none) |

Every manifest has the same fields: `id`, `name`, `description`, `icon`, `tint`, `version`, `requires`, `mode`, `section`,
`collapsible`, `settings`; `interval` with `poll` only, `fixed` only when true
([`tests/components/applets.test.mjs`](https://github.com/ArturCousseau/nagi/blob/main/tests/components/applets.test.mjs)).

## The Widget.qml contract

The root is an **`AppletWidget`** (`import qs.components`), an `Item` that declares what the
host sets. The host sets **exactly these five properties**; don't redeclare them:

```qml
property var backendData: null   // last valid JSON from backend.sh, or null
property var settings: ({})      // manifest "settings" + the bar.json entry
property var theme: null         // the Theme singleton: theme.color.fg, theme.size.text…
property var screen: null        // ShellScreen of the bar this widget is on
property bool panelOpen: false   // true while this applet's panel is open
```

Set `implicitWidth` / `implicitHeight` from your content (a `Row` goes inside). They are set
before the widget's own bindings run, so `theme` is never null inside the widget.

- **Why `backendData` and not `data`:** every QML `Item` already has a `data`
  property, which is where its children go. A widget that declares
  `property var data` loses its children.
- **Optional output:** `hidden` (an `AppletWidget` property, `false`). When it's `true`
  the bar leaves the applet out. Example: battery on a machine without a battery.
- **Rules:**
  - Colors, fonts and sizes come only from `theme`. No literals.
    `rg -n '#[0-9a-fA-F]{6}' applets/` must print nothing.
  - Quickshell modules are fine (`Quickshell.Services.UPower`,
    `Quickshell.Bluetooth`, `Quickshell.Networking`, `Quickshell.Hyprland`, …).
  - From the shell, import only the shared component library: `import qs.components`
    (`Icon { name: "bell" }` draws an icon from `shell/icons/icons.json` at
    `theme.size.icon`, `Icon { path: "M5 12 H19" }` a drawing of the applet's own, SVG path data in
    the same 24×24 box and with the same stroke; `BatteryIcon`; `Label`; `Button` for panel actions;
    `PanelSection` and `IconButton` for panel lists, see Bluetooth / Wi-Fi). All text
    is a `Label`, never a bare `Text`: it follows the theme's `font.renderType`. `qs.services` (`Audio`) is used by the system
    applets.
  - Don't import `qs` to reach `Theme`: use the `theme` property.
  - The widget must not stretch.

**Isolation:** each applet loads in its own Loader. If `Widget.qml` fails to load
(syntax error, missing import), only that applet disappears, with a WARN in the log.
The rest of the bar keeps working.

## Panel.qml

Optional. When an applet has one, a click on the applet opens it in a popup just under
the bar, its left edge on the applet, slid back inside the screen. Applets in the
`center` section open their panel centred on the screen. One panel is open at
a time. It closes on:
- Esc (after a click on the bar or the panel: the bar takes the keyboard only on demand);
- a click outside;
- a click on the applet again.

While it's open the applet sits on a `surfaceAlt` chip and gets `panelOpen: true`.
A click on an applet without a panel just closes the open one.

- **Contract:** the root is an **`AppletPanel`** (`import qs.components`): `PanelBody` plus
  the same five properties as `Widget.qml` (`panelOpen` is always `true`).
  It loads when the panel opens and unloads when it closes.
- **What `AppletPanel` brings** (35b: one grammar for every panel,
  tokens `applet.*`):
  - background, `applet.width` (340; `bodyWidth` overrides it: Notifications 380), padding
    24 / 26 / 22, no borders; header, body and footer `applet.zoneGap` (20) apart;
  - header (`PanelHeader`): `title` (17), a superscript `kanji` (10), and a `PixelSwitch`
    (`switchChecked`, `onSwitchToggled`, `switchVisible`); `headerContent` items left of it
    (state text: `Searching` "↻ searching…", Notifications' "Do not disturb");
  - body: your items stacked with no gap of their own. Use `PanelSection` (`label`, `divider`,
    `dimmed`): the label (12, `off`), then the rows `applet.itemGap` (12) apart; `divider:
    true` draws the 1 px line between sections with 18 above and below;
  - items: `PanelItem` (`text` 15, `chosen` → the 8 px stamp after the name, `meta` 12 on the
    right, `dimmed`, `clickable`, `onClicked` = the main action on the name; trailing items
    in its default property, `below` for a second line, `leading` for a cell or icon);
    `PanelSlot` for fixed icon columns at the right (`clickable`, `destructive`);
    `VolumeRow` for the big value (44 + blocks at 22);
  - footer (`PanelFooter`): the light action on the LEFT (`footerContent`: `FooterLink`, 12,
    underlined) and the settings link `settingsLabel` (13) on the RIGHT, shown when
    `settingsPage` names a Settings page (a click closes the panel and runs
    `nagi settings open <page>`; no page, no link); `footerVisible: false` drops the footer;
  - `dimmed` greys the title; off (the switch) = the whole panel greys: pass `dimmed` to the
    sections and items too.
- **Rules:** a click on an item's name does its main action; × on the right forgets (asks
  first: `Dialogs.ask`, `qs.dialogs`, for the system applets); state actions as icon
  buttons; outline `Button`s only where there is no item to click; no keyboard shortcuts
  shown. All text a `Label`, sizes and colors from `theme`.
- **Live reload:** edits to `Panel.qml` reload the bar like `Widget.qml`.
- **Isolation:** if it fails to load, the panel closes, with a WARN in the log.

`applets/audio/Panel.qml` is the reference.

- **More parts (36a):** `PanelList` (a body that scrolls past `applet.listMax`),
  `PanelNote` (one line of state or error), `NagiAction` (runs `nagi …` and keeps each
  item's "…ing" / error text), `PanelItem.centered` (meta and buttons centred on a
  two-line item), `externalLabel` + `externalClicked` (a footer link of the panel's own).

## Backend

`backend.sh` runs with `bash` from the applet folder. Its output becomes
`backendData`.

It gets the applet's settings in **`NAGI_APPLET_SETTINGS`**, as one JSON object: the manifest's
`settings` with the `bar.json` entry over them, what `Widget.qml` has as `settings`. An entry changed
in `bar.json` ends the backend and starts it with the new ones. Run by hand there is no such
variable: `${NAGI_APPLET_SETTINGS:-$(jq -c .settings manifest.json)}`. Never a secret: `bar.json` is
a plain file.

- **`poll`:** the host runs it every `interval` seconds, and it prints **one** JSON
  object per run. `settings.batteryFactor` multiplies the interval on battery. It also
  runs when the panel opens and on the IPC `appletRefresh <id>`.
  - Exit code ≠ 0: WARN, last value kept.
  - 3 failures in a row: the applet is hidden until the backend answers again.
- **`stream`:** a long-running process that prints **one JSON object per line**, one
  line per event.
  - If it dies, the host restarts it after 1 s, 2 s, 4 s, at most 3 times a minute.
  - Past that, the applet is hidden (WARN) and the host tries again when the minute is
    over.
- **Invalid JSON:** WARN in the log; the widget keeps the last good value.

`applets/example/` is the reference: a `poll` backend (CPU usage every 5 s) with the
`stream` variant in a comment.

## Toggles

`applets/toggles` (center, after the date; 35b) shows first the keyboard layout ("BR",
UPPERCASE; only with 2+ layouts) and then one icon per menu toggle that is on: `layout`,
`stay-awake`, `mic-mute` (`settings.show`, in order); it hides itself when there is nothing
to show (the divider before it goes too). Click on the layout: `nagi keyboard layout next`;
on an icon: turns it off; right click: the menu's Toggle. Do not disturb is not a toggle:
the bell shows it (`bell-off`). `settings.simulate` (`{ "layouts": ["us", "br"], "layout":
"br", "on": ["stay-awake"] }`) draws a state without reading or changing anything.

## Simulated states (tests, screenshots)

`settings.simulate` in a `bar.json` entry draws a state instead of the real one, and the
panel's clicks only log: audio `{ "muted": true, "volume": 0.64 }` (widget and panel),
battery `{ "percent": 12, "charging": false }`, bluetooth `{ "on": false }`, network
`{ "state": "connected" | "disconnected" | "off" | "wired" | "portal" }`, toggles (above);
notifications: `"hasNew": true`, `"dnd": true`.

## Command line

```
nagi applet list [--json]                     id, section, state (loaded / error / requires / missing / backend-dead / disabled)
                                              (--json also: name, description, icon, tint, defaultSection, position, collapsible, fixed, wip, detail, source, dir)
nagi applet enable <id> <left|center|right>   add it at the end of the section (keeps its settings)
nagi applet move <id> <left|center|right> [n] move it to position n (1 = first; default: last)
nagi applet disable <id>                      take it off the bar
nagi applet collapsible <id> on|off|default   override the manifest's collapsible
nagi applet new <name>                        copy applets/example (widget, panel, backend) to ~/.config/nagi/applets/<name>
nagi applet preview <draft.json>… [--theme <id>]… [--out <file.html>] [--open]
                                              draw an applet from a description of it, before its code (kit/applets.md)
nagi applet check <id|folder> [--settings <json>] [--data <file.json>] [--theme <id>]… [--out <file.png>]
                                              the manifest, the backend run once, and Widget.qml / Panel.qml loaded with no
                                              screen, without data and with it: each problem with its file and line, a PNG of
                                              both, exit 1 with an error. Runs the applet's code; clicks on nothing
nagi bar edit                                 open bar.json in $EDITOR (reloads live on save)
nagi panel open|close|toggle <id>             an applet's panel (focused screen); fails if it has none
nagi system info                              user, host, version (JSON; the system panel reads it on open)
nagi system lock|suspend                      lock: the shell's lock screen (shell/lock)
nagi system logout|reboot|poweroff            for now only print "would run: …" (confirmation dialog later)
nagi workspace go <id|name>                   focus a workspace (the workspaces panel calls these)
nagi workspace style kanji|numbers|custom     the labels (settings.json workspaces.style)
nagi workspace layout monitors|list           one square per monitor, or every workspace
nagi workspace shown <1-10>                   list: the workspaces always there
nagi workspace label <1-10> [text]            a custom label (no text: clear)
nagi workspace rename <id> [name]             custom name in the workspaces panel (bar.json "names"; no name: clear)
nagi window focus <address>                   focus a window (address 0x… from hyprctl clients)
nagi monitor focus <name>                     focus a monitor
```

These edit `~/.config/nagi/bar.json` (created from the default when missing) and ask the
running shell to reload.
