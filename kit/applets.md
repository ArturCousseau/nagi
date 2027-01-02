# Make your own Nagi applet

This guide is for a person and for an agent. Everything on the bar is an applet. One of your
own is **Hama** (浜, the shore): a folder in `~/.config/nagi/applets`, built from the parts Nagi
already has. It survives `nagi update`. What needs new code in the shell is **Oki** (沖, the open
sea): see the end.

The technical reference is `../applets/README.md` (every manifest field, the contract, the
backend's rules): this guide shows the way and doesn't repeat its tables. Applets to read:
`../applets/audio/Panel.qml` for a panel, `../applets/example/` for the template. `nagi kit`
prints where this folder is.

## In 5 minutes

An applet that shows how busy the machine is. Paste:

```sh
mkdir -p ~/.config/nagi/applets/my-load
cat > ~/.config/nagi/applets/my-load/manifest.json <<'EOF'
{
  "id": "my-load", "name": "Load", "description": "How busy this computer is",
  "icon": "gauge", "tint": "blue", "version": "0.1.0", "requires": [],
  "mode": "poll", "interval": 5, "section": "right", "collapsible": true, "settings": {}
}
EOF
cat > ~/.config/nagi/applets/my-load/backend.sh <<'EOF'
read -r load _ < /proc/loadavg
printf '{"load": "%s"}\n' "$load"
EOF
cat > ~/.config/nagi/applets/my-load/Widget.qml <<'EOF'
import QtQuick
import qs.components

AppletWidget {
  id: root
  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: root.theme.bar.iconGap

    Icon { anchors.verticalCenter: parent.verticalCenter; name: "gauge" }
    Label {
      anchors.verticalCenter: parent.verticalCenter
      text: root.backendData ? root.backendData.load : "–"
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
    }
  }
}
EOF
nagi applet enable my-load right
```

It shows on the bar at once, left of the `‹`. To take it off and delete it:

```sh
nagi applet disable my-load
rm -r ~/.config/nagi/applets/my-load
```

To start from files with more in them, a panel included: `nagi applet new my-thing`. It copies
the template to `~/.config/nagi/applets/my-thing` and refuses a name that exists.

## How an applet works

An applet is a folder. Its name is the applet's id (lowercase letters, digits and `-`).

| File | Is |
|---|---|
| `manifest.json` | what it is called, what it needs, how its backend runs |
| `Widget.qml` | what shows on the bar; the root is an `AppletWidget` |
| `Panel.qml` | optional: what a click opens; the root is an `AppletPanel` |
| `backend.sh` | optional: prints JSON, which the other two get as `backendData` |

- The bar's file, `~/.config/nagi/bar.json`, says which applets show and where. `nagi applet`
  edits it: a folder alone changes nothing on the bar.
- An entry there may carry settings of yours, over the manifest's `settings`:
  `{ "id": "my-load", "collapsible": false }`. The QML reads them as `settings`.
- An applet of yours with the id of one of Nagi's takes its place. Use an id of your own.
- An applet is a program: it runs with your user's permissions, outside any sandbox. Read one
  somebody else made before you enable it.

What reloads by itself, for an applet on the bar:

| You save | The bar |
|---|---|
| `manifest.json`, `Widget.qml`, `Panel.qml`, `backend.sh` | reloads at once; a running backend is ended and started again |
| a file in `js/`, or another `.qml` of yours | doesn't change: the shell keeps what it read. `nagi shell restart` |
| another script, a data file | isn't watched; a script is read again each time it runs |

A `.qml` file that wasn't there when the applet first loaded (a `Panel.qml` added later) fails with
"File name case mismatch" until `nagi shell restart`: write all the files, then enable. To use a
`.qml` of your own in another: `import "." as Own`, then `Own.Part {}`.

## Draft and preview

Before any code, describe the applet in a JSON file and look at it:

```sh
nagi applet preview draft.json --open                      # in the theme in use
nagi applet preview a.json b.json --theme nagi-akane       # variations side by side
nagi applet preview draft.json --theme nagi-shizuka --theme my-sea --out look.html
```

It writes one HTML file, with nothing from the network, and prints where. Up to 6 drawings a page
(drafts × themes). `--theme` takes what `nagi theme preview` takes: an id, yours included, a
folder or a file. It is a drawing made with the theme's values, not the applet: the draft only
says what to draw, nothing in it runs, and no applet or config is touched.

```json
{
  "name": "System monitor",
  "bar": { "icon": "gauge", "text": "37%" },
  "panel": {
    "title": "System", "kanji": "機",
    "sections": [
      { "label": "cpu", "rows": [{ "value": "37", "unit": "%", "meter": 0.37 }] },
      { "label": "memory", "rows": [{ "value": "62", "unit": "%", "meter": 0.62 }] },
      { "label": "disk", "rows": [{ "text": "Home", "meta": "212 GB free", "meter": 0.55 }] }
    ],
    "footer": "About this computer"
  }
}
```

Every field may be left out. Without `panel`, only the bar is drawn.

| In | Field | Is | In the applet |
|---|---|---|---|
| draft | `name` | the drawing's title | `name` in the manifest |
| `bar` | `icon` | a name of `../shell/icons/icons.json` | `Icon` |
| | `text` | the value beside it | `Label` in `font.display` |
| | `tone` | `off`, `active`, `warning` or `danger` | `color.off`, `activeText`, `warning`, `dangerText` |
| | `section` | `left`, `center` or `right` (the default) | `section` in the manifest |
| `panel` | `title`, `kanji` | the header | `AppletPanel` `title`, `kanji` |
| | `status` | a small text at the header's right | a `Label` in `headerContent` |
| | `switch` | `true` or `false`: a switch, on or off | `switchChecked` (none: `switchVisible: false`) |
| | `sections` | the body, a list | `PanelSection` |
| | `action` | a link at the footer's left | `FooterLink` in `footerContent` |
| | `footer` | a link at the footer's right | `settingsLabel` + `settingsPage`, or `externalLabel` |
| a section | `label` | its small title | `label` |
| | `divider` | the line above it; `false`: none | `divider` (the preview draws one from the second on) |
| | `rows` | its rows, a list | its children |

A row is one of these, told by its first field:

| Row | Its other fields | In the applet |
|---|---|---|
| `value`: a big number | `unit`, `meter`, `caption`, `settable`, `tone` | `VolumeRow`, `interactive: false` unless `settable` |
| `text`: an item | `meta` (right), `below` (second line), `icon`, `chosen`, `tone`, `switch`, `icons` (a list), `button`, `meter` (under the name) | `PanelItem`: `leading`, `chosen`, `tint`; inside it a small `PixelSwitch`, `IconButton`s, a `Button`; `BlockMeter` in `below` |
| `note`: a line of text | `error` | `PanelNote` |
| `buttons`: a list of them | none | a `Row` of `Button`s |
| `meter`: a level alone | `settable`, `tone` | `BlockMeter` |

- `meter` goes from 0 to 1. `switch`, `chosen`, `settable` and `error` are `true` or `false`.
- A button is a text, or `{ "text": "Delete", "variant": "destructive" }` (`normal`, `primary`,
  `destructive`, `warning`).
- `VolumeRow` writes the level itself, 0 to 100. For another number ("12.4 GB") use a `Label` in
  `font.display` over a `BlockMeter`.
- In a theme with `layout.headline` `stacked`, the section's label moves beside its first number.
  In the applet: `labelInHeadline: true` on the section and the same text as the `VolumeRow`'s
  `caption`. From the second number on, `secondary: true`.
- An unknown field, an icon that isn't there or a value of the wrong kind is said on the page and
  in the terminal, and the rest is drawn. A name too long is cut, as in a panel.

## none, poll or stream

`mode`, in the manifest, says how `backend.sh` runs:

| Mode | When | Costs |
|---|---|---|
| `none` | the applet only opens something, or reads a Quickshell service (battery, Bluetooth) | nothing; no `backend.sh` |
| `poll` | a value you can ask for: a level, a count, a page | a run every `interval` seconds, and one when the panel opens |
| `stream` | something that says when it changes, or that must show at once | one process, always there |

Start with `poll`, with the longest `interval` that still feels right: 5 s for a level, 60 s or
more for the network. `"settings": { "batteryFactor": 3 }` makes it three times longer on battery.

Run a backend by itself before it goes on the bar. A `poll` prints one JSON object and ends well:

```sh
cd ~/.config/nagi/applets/my-load && bash backend.sh | jq .
```

- It runs with `bash`, from the applet's folder: `./other.sh` and `data.txt` are found there.
- `~/.local/bin` counts for `requires` but may not be in the backend's `PATH`: call such a tool
  by its full path, `"$HOME/.local/bin/tool"`.
- Build JSON that holds text from elsewhere with `jq`, never by pasting strings together.
- A `stream` prints one object per line, and must **end with the shell**. One that only writes now
  and then would stay behind when the shell ends. Begin it with this line:

```sh
[[ ${1:-} == run ]] || exec setpriv --pdeathsig TERM -- bash "$0" run
```

**Secrets** (a token, a password) never go in `bar.json`, the manifest, the JSON a backend prints
or a message: the first two end up in dotfiles and the others may end up in the shell's log. Use
the tool's own sign-in (`gh auth login`) or the keyring (`secret-tool lookup …`) inside
`backend.sh`, and print only the result.

## Recipes

Each one starts with `nagi applet new <id>`; then the files below replace the template's. Nothing
shows until `nagi applet enable <id> right`.

### An icon that does something

Opens the emoji list. `nagi applet new my-emoji`, then delete its `Panel.qml` and `backend.sh`.

```json
{ "name": "Emoji", "bar": { "icon": "smile" } }
```

`my-emoji/manifest.json`

```json
{
  "id": "my-emoji",
  "name": "Emoji",
  "description": "Opens the emoji list",
  "icon": "smile",
  "tint": "yellow",
  "version": "0.1.0",
  "requires": [],
  "mode": "none",
  "section": "right",
  "collapsible": true,
  "settings": {}
}
```

`my-emoji/Widget.qml`

```qml
import QtQuick
import qs.components

AppletWidget {
  id: root
  implicitWidth: face.implicitWidth
  implicitHeight: face.implicitHeight

  Icon {
    id: face
    name: "smile"
  }

  // runs `nagi …`. For another program: import Quickshell, Quickshell.execDetached(["program", "argument"])
  NagiAction { id: actions; name: "my-emoji" }

  MouseArea {
    anchors.fill: parent
    anchors.margins: -root.theme.space.sm
    cursorShape: Qt.PointingHandCursor
    onClicked: actions.launch(["launcher", "open", "emoji"])
  }
}
```

### A value with a panel

The system monitor of the draft above. `nagi applet new my-system`.

`my-system/manifest.json`

```json
{
  "id": "my-system",
  "name": "System monitor",
  "description": "Processor, memory and disk in use",
  "icon": "gauge",
  "tint": "blue",
  "version": "0.1.0",
  "requires": ["awk", "df", "jq"],
  "mode": "poll",
  "interval": 5,
  "section": "right",
  "collapsible": true,
  "settings": { "batteryFactor": 3 }
}
```

`my-system/backend.sh`

```bash
#!/usr/bin/env bash
# {"cpu": 37, "memory": 62, "disk": 55, "free": "212 GB"}: the first three in per cent
set -euo pipefail

read_cpu() { awk '/^cpu / { total = 0; for (i = 2; i <= 9; i++) total += $i; print $5 + $6, total }' /proc/stat; }

read -r idle1 total1 < <(read_cpu)
sleep 0.5
read -r idle2 total2 < <(read_cpu)
busy=$((total2 > total1 ? 100 - 100 * (idle2 - idle1) / (total2 - total1) : 0))

memory=$(awk '/^MemTotal/ { all = $2 } /^MemAvailable/ { free = $2 } END { printf "%d", 100 * (1 - free / all) }' /proc/meminfo)
read -r used free < <(df --output=used,avail -B1 "$HOME" | tail -n 1)

jq -nc --argjson cpu "$busy" --argjson memory "$memory" --argjson used "$used" --argjson free "$free" \
  '{cpu: $cpu, memory: $memory, disk: (100 * $used / ($used + $free) | round), free: "\($free / 1e9 | round) GB"}'
```

`my-system/Widget.qml`

```qml
import QtQuick
import qs.components

AppletWidget {
  id: root
  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: root.theme.bar.iconGap

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: "gauge"
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      text: root.backendData ? root.backendData.cpu + "%" : "–"
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
    }
  }
}
```

`my-system/Panel.qml`

```qml
import QtQuick
import qs.components

AppletPanel {
  id: root

  title: "System"
  kanji: "機"
  switchVisible: false
  settingsLabel: "About this computer"
  settingsPage: "about"

  // null until the backend's first answer
  readonly property var now: backendData || { cpu: 0, memory: 0, disk: 0, free: "–" }

  PanelSection {
    label: "cpu"
    labelInHeadline: true

    VolumeRow {
      value: root.now.cpu / 100
      unit: "%"
      caption: "cpu"
      interactive: false
    }
  }

  PanelSection {
    label: "memory"
    labelInHeadline: true
    divider: true

    VolumeRow {
      value: root.now.memory / 100
      unit: "%"
      caption: "memory"
      secondary: true
      interactive: false
    }
  }

  PanelSection {
    label: "disk"
    divider: true

    PanelItem {
      text: "Home"
      meta: root.now.free + " free"
      clickable: false
      below: BlockMeter {
        value: root.now.disk / 100
        maxWidth: parent ? parent.width : 0
      }
    }
  }
}
```

### A list with an action

A to-do list kept in a text file: a click on an item marks it done. `nagi applet new my-todo`.

```json
{
  "name": "To do",
  "bar": { "icon": "check", "text": "2" },
  "panel": {
    "title": "To do", "kanji": "事", "status": "2 left",
    "sections": [
      { "rows": [
        { "text": "Water the plants" },
        { "text": "Call the harbor" },
        { "text": "Read the guide", "meta": "done", "tone": "off" }
      ] }
    ],
    "footer": "Edit the list"
  }
}
```

`my-todo/manifest.json`

```json
{
  "id": "my-todo",
  "name": "To do",
  "description": "A list kept in a text file",
  "icon": "check",
  "tint": "green",
  "version": "0.1.0",
  "requires": ["jq", "setpriv", "xdg-open"],
  "mode": "stream",
  "section": "right",
  "collapsible": true,
  "settings": {}
}
```

`my-todo/backend.sh`

```bash
#!/usr/bin/env bash
# A line of JSON when the list changes: {"file": "…", "items": [{"line": 1, "text": "…", "done": false}]}
# The list: ~/.local/share/nagi-todo.txt, an item a line: "[ ] to do" or "[x] done".
[[ ${1:-} == run ]] || exec setpriv --pdeathsig TERM -- bash "$0" run   # ends with the shell
set -euo pipefail

file=${XDG_DATA_HOME:-$HOME/.local/share}/nagi-todo.txt
if [[ ! -e $file ]]; then
  mkdir -p "${file%/*}"
  printf '%s\n' "[ ] Water the plants" "[ ] Call the harbor" "[x] Read the guide" >"$file"
fi

before=
while :; do
  now=$(stat -Lc %.Y "$file")
  if [[ $now != "$before" ]]; then
    jq -Rnc --arg file "$file" '{file: $file, items: [inputs | select(test("^\\[[ x]\\] "))
      | {line: input_line_number, text: .[4:], done: startswith("[x]")}]}' "$file"
    before=$now
  fi
  sleep 1
done
```

`my-todo/toggle.sh`

```bash
#!/usr/bin/env bash
# toggle.sh <line>: done ↔ to do
set -euo pipefail
[[ ${1:-} =~ ^[0-9]+$ ]] || exit 2
sed -i --follow-symlinks "$1{s/^\[ \]/[x]/;t;s/^\[x\]/[ ]/}" "${XDG_DATA_HOME:-$HOME/.local/share}/nagi-todo.txt"
```

`my-todo/Widget.qml`

```qml
import QtQuick
import qs.components

AppletWidget {
  id: root
  readonly property int remaining: backendData ? backendData.items.filter(i => !i.done).length : 0

  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: root.theme.bar.iconGap

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: "check"
      color: root.remaining > 0 ? root.theme.color.fg : root.theme.color.off
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: root.remaining > 0
      text: root.remaining
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
    }
  }
}
```

`my-todo/Panel.qml`

```qml
pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import qs.components

AppletPanel {
  id: root

  readonly property var items: backendData ? backendData.items : []
  readonly property string folder: decodeURIComponent(Qt.resolvedUrl(".").toString().replace("file://", ""))

  title: "To do"
  kanji: "事"
  switchVisible: false
  externalLabel: backendData ? "Edit the list" : ""
  onExternalClicked: Quickshell.execDetached(["xdg-open", backendData.file])

  headerContent: Label {
    text: root.items.filter(i => !i.done).length + " left"
    font.pixelSize: root.theme.applet.metaSize
    color: root.theme.color.fgSubtle
  }

  PanelNote {
    text: root.items.length === 0 ? "The list is empty" : ""
  }

  // scrolls when it grows past the panel's most
  PanelList {
    visible: root.items.length > 0

    PanelSection {
      Repeater {
        model: root.items

        PanelItem {
          required property var modelData
          text: modelData.text
          meta: modelData.done ? "done" : ""
          tint: modelData.done ? root.theme.color.off : root.theme.color.item
          onClicked: Quickshell.execDetached(["bash", root.folder + "/toggle.sh", String(modelData.line)])
        }
      }
    }
  }
}
```

An action that deletes, ends or sends something asks first: a second click on a button that turns
into "Sure?" (`variant: "destructive"`) is enough.

## Looks

The applet follows the person's theme, whatever it is, if it takes everything from `theme`:

- **No color, font or size of its own.** `root.theme.color.fg`, `root.theme.applet.metaSize`,
  `root.theme.space.sm`. The names are in `../themes/nagi-shizuka/theme.json`.
- All text is a `Label`, all icons an `Icon` (a name of `../shell/icons/icons.json`).
- On the bar: the icon, then the number, `bar.iconGap` apart. Short: the bar doesn't cut it.
- `color.active` is for what is chosen, on, unread or today. `color.danger` is for what deletes,
  ends or failed; `color.warning` for what needs attention. Don't make one stand for the other.
- In a panel, use the parts of "Draft and preview" and nothing between them: they bring the gaps.
  They follow the theme's arrangement (`layout.headline`, `meter`, `divider`, `focus`) by themselves.
- The kanji is decoration. Leave it out when none fits.
- Look at it in a theme of each kind: `--theme nagi-shizuka --theme nagi-akane-light`.

## Check

```sh
nagi applet list               # your applet: "loaded"
nagi panel open my-system      # its panel; nagi panel close my-system
nagi shell log                 # the shell's log, followed until Ctrl+C
timeout 2 nagi shell log       # its last lines, then it ends (exit code 124 is expected)
```

In the log, look for "applet my-system:" and "panel my-system:", and for the QML error above them.

| `nagi applet list` says | Why | Do |
|---|---|---|
| `loaded` | it is fine, unless its widget sets `hidden` | |
| `error` | `Widget.qml` didn't load, or `manifest.json` isn't valid JSON | the log has the file and the line |
| `requires` | a command of `requires` isn't installed; the detail says which | install it, then save `manifest.json` again |
| `backend-dead` | a `poll` failed 3 times in a row, or a `stream` ended more than 3 times in a minute | run `bash backend.sh` by hand; it comes back when the backend answers |
| `missing` | the bar names it, but it has no `manifest.json` | the folder's name, or `nagi applet disable <id>` |
| `disabled` | it isn't on the bar | `nagi applet enable <id> right` |

An applet that fails hides only itself: the rest of the bar stays. A `Panel.qml` that fails closes
at once, and the applet still says `loaded`: the reason is in the log.

## Undo

- `nagi applet disable <id>` takes it off the bar. The folder stays, and `enable` brings it back.
- Then delete `~/.config/nagi/applets/<id>` (and what it wrote: the recipe's
  `~/.local/share/nagi-todo.txt`).
- `nagi applet move <id> left` puts it elsewhere.
- To have the whole bar as Nagi brings it, move `~/.config/nagi/bar.json` away.

## Common mistakes

| You see | Why |
|---|---|
| Nothing on the bar | not enabled; or behind the `‹` (`nagi applet collapsible <id> off`); else `nagi applet list` |
| `–` and never a value | the backend prints nothing, or no valid JSON: the log says "invalid JSON from backend" |
| The widget is there but takes no room, or is over its neighbor | no `implicitWidth` / `implicitHeight` |
| "Cannot override FINAL property" in the log | a property of yours has the name of one every item has (`left`, `top`, `data`, `state`…): call it something else |
| "Cannot read property … of null" | `backendData` is null until the first answer: test it first |
| "File name case mismatch" in the log | a `.qml` added to an applet already on the bar: `nagi shell restart` |
| "… is not a type" | a `.qml` of your own without `import "." as Own` |
| A change in `js/` does nothing | see "How an applet works": `nagi shell restart` |
| A click on the applet doesn't open its panel | a `MouseArea` of the widget takes it |
| The colors are wrong in a light theme | a color written by hand |
| The backend works in a terminal, not on the bar | another `PATH`; or it asks something: it has no terminal |

## Limits today

- The preview doesn't run or check the applet: it draws the draft.
- An applet has no settings page. Its options are in its entry of `bar.json` (`nagi bar edit`).
- One panel is open at a time, and it has one width.
- It can't open a dialog of Nagi's or add a page, a shortcut or an IPC command.
- A theme can't change one applet alone.
- There is no store: to give an applet to someone, give the folder.

## When it is Oki

A new part for the panels, a dialog, something outside the bar, or a change to one of Nagi's own
applets needs a change to the code in `shell/` or `applets/` of Nagi itself. An update would
overwrite an edit of the installed files, so work in a full clone:

```sh
nagi dev setup          # clones Nagi's repository; installs nothing
```

Then read the `AGENTS.md` of the clone. A guide for Oki comes later.
