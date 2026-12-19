**Read when** the task touches the clipboard history (`shell/launcher/extensions/clipboard`,
`lib/clipboard.mjs`, `bin/nagi-clipboard.mjs`, `nagi clipboard`, `nagi-clipboard.service`) or Math
(`extensions/math`).

# Clipboard and Math (45c, Shell V2)

Two native launcher extensions in the 45a format (`launcher-extensions.md`), no case in the engine.

## The history

- **cliphist** keeps it. `default/systemd/nagi-clipboard.service` (copied and enabled by
  `install.sh`) runs `nagi clipboard watch`: two `wl-paste --watch nagi clipboard store`, one for
  text (and file lists, `text/uri-list`), one for pictures.
- `nagi clipboard store` (`bin/nagi-clipboard.mjs`) decides first. **Never kept**: `CLIPBOARD_STATE=sensitive`
  (wl-clipboard 2.2+ sets it for `x-kde-passwordManagerHint` = `secret`), the same hint read
  from the offer when the state isn't set (older wl-clipboard), a copy made with a password
  manager focused (`PASSWORD_APPS` in `lib/clipboard.mjs`: KeePassXC, Bitwarden, 1Password, Enpass,
  Proton Pass, Seahorse …), a blank or empty one, one over 16 MB, a picture while *Save images* is off.
- The folder: `~/.local/state/nagi/clipboard/` (0700): cliphist's `db` and `meta.tsv`, our
  sidecar (id, epoch ms, window class), because cliphist keeps neither the date nor the source.
  The sidecar is pruned to what the history still has. Pictures the detail panel and a drag
  read are decoded once into `~/.cache/nagi/launcher/clipboard/<id>.png` and pruned the same
  way; the undo copy of a deleted entry lives a minute.
- Tests and nested: `NAGI_CLIPBOARD_DIR`, `NAGI_CLIPBOARD_CACHE`, `NAGI_CONFIG_DIR`. Tests use
  `tests/launcher/fakes/` (cliphist, wl-paste, hyprctl): never the real history, clipboard or
  Hyprland. In nested, start `nested run nagi clipboard watch` with those two folders set.
- **Vicinae keeps a history of its own** (its server watches the clipboard too). Two histories
  are harmless but double: Vicinae is no longer started by Nagi (45d); if you run its server by hand, turn its history off (Vicinae Settings > Extensions > Clipboard
  History, or don't bind its clipboard command), or stop its server once the launcher replaces
  it. Nagi never touches Vicinae's data.

## Clipboard History (`clipboard/clipboard`, HYPR+SHIFT+V)

List + detail panel, newest first, sections Today / Yesterday / This week / This month / Older (an
entry with no date in the sidecar: Earlier). Filters All types / Text / Links / Images / Files; the
search looks in the whole content (every keystroke, over the newest 2000). The kind is told
from the content: a picture (magic bytes), a list of `file://` lines (Files), one `http(s)` URL
(Link), else Text. Detail: the text (mono) or the picture, and Source (the app's class
capitalised), Type, Characters / Lines or Dimensions / Size or Items, Copied.

| Action | Key | |
|---|---|---|
| Paste | ↵ | copies it, then `hl.dsp.send_shortcut({ mods = "CTRL", key = "V", window = "activewindow" })` from a detached `sh` 150 ms later (the launcher has closed). *Close after pasting* off: the shortcut goes at once and the launcher stays |
| Copy | ctrl C | text as `text/plain`, a picture as its own `image/*`, files as `text/uri-list` |
| Paste in Terminal | ctrl shift ↵ | the same with Ctrl+Shift+V |
| Delete Entry | ctrl X | no dialog: "Entry deleted · Undo" (ctrl Z puts it back with its date) |
| Delete All Entries | ctrl shift X | confirmation dialog |

Drag: text as text, a picture as `image/png` (+ the file's URI), a file as that file (the first
one of several). Configure…: *Keep entries* (500, cliphist's `-max-items`), *Save images*, *Close
after pasting*, and *Clear history* (a `button` preference: dialog, then the backend's `wipe`).

**File managers.** Copying a file offers `text/uri-list` (wl-copy offers one type per
call). Strata (Rust + GTK 4, read for behaviour, `~/Developer/ref/strata`) pastes from
`x-special/gnome-copied-files` and falls back to `text/uri-list`; it takes a drop with
`text/uri-list`. A drag out of the launcher carries `text/uri-list`, `x-special/gnome-copied-files`
(`copy\nfile://…`, no trailing newline) and `application/x-kde-cutselection` (`0`), what Strata itself
offers, so Dolphin, Thunar, Nautilus and Strata all take it. Not tested against Strata in nested.

## Math (`math/math`, root, no key by default)

`qalc` (`libqalculate`). `rootTop`: at the root its answer comes in a section of its own *above*
"Results", only when `looksLikeMath` says so (a digit, and an operator, a function call or a unit after
a number; several plain words with no "to"/"in" are text; qalc may not warn or fail; the answer
may not be the input): typing "firefox" or "42" shows nothing, "2+2" or "20 usd to brl" an answer.
In the command the same text that isn't a calculation says so (`error`). The answer is a `hero`
row (two values, an arrow, a note). ↵ copies the answer and remembers it; ctrl shift C copies
"expression = answer"; the field empty lists the last 10 copied (`~/.local/state/nagi/math/history.json`,
`NAGI_MATH_DIR`). Currencies: qalc's rates come with the package (`/usr/share/qalculate`) and
`qalc -e` (Actions > Update Exchange Rates, the one thing that uses the network) puts newer ones
in `~/.local/share/qalculate`; the answer's note says their date and age.

Tests: `tests/launcher/clipboard.test.mjs`.
