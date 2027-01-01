**Read when** the task touches the system commands behind the settings pages (`nagi wifi`,
`airplane`, `network`, `bluetooth`, `audio outputs|inputs|output|input|mute`, `volume`,
`nagi snapshot`, `nagi-update` / `nagi update`, the installers (`nagi install`, `nagi remove`, `nagi update aur|firmware`),
`power profile`, `battery`, `timezone`, `locale`, `default-app`, `nagi apps`, `nagi login-shell`), their tools (nmcli,
rfkill, bluetoothctl, pactl, wpctl, powerprofilesctl, upower, timedatectl, xdg-mime,
xdg-settings), or the fake system the tests run them against (`tests/fake-bin`).

# System commands

Task 27e-a. `bin/nagi-system.mjs` (node) does Wi-Fi, network, Bluetooth, audio devices,
power profiles, battery, time zone, locale and default apps; `bin/nagi` passes these words
to it (`sys_js`). `nagi volume` and `nagi audio mute|volume|mic-mute` stay in bash
(`cmd_audio`, `cmd_volume`: wpctl). The settings pages only call these commands
(`settings.md`); the lists (networks, devices) have their own views since 27e-b. `bin/nagi`
`exec`s node for them, so a signal (the page stopping a scan or a pairing) reaches it.

## Rules

- **Reads never need root.** A write the system refuses (polkit, rfkill, a wrong
  password, a missing device) exits 1 with one line: `nagi: <what>: <the tool's reason>`.
  Nothing asks with `--no-ask-password`: a polkit agent may ask, and a "no" is a clean
  failure.
- Every list takes `--json`. A list of choices (`audio outputs`, `power profile list`,
  `timezone list`, `default-app list`) carries `value` and `label` on each item, so a
  settings row can use it as its `optionsCommand` as it is.
- A state with no argument prints `on|off` (or the value), as a row's `get` wants; `[on|off]`
  sets it and prints `nagi: …`.
- Info commands print words a row can show as they are ("Not connected", "No battery",
  "None"); `--json` gives the raw values (null when there is none).
- **The Wi-Fi password** only comes on stdin (`--password-stdin`, one line) and goes to
  nmcli on stdin (`passwd-file /dev/stdin`): never an argument, a file, a log or the
  shell's log. Destructive commands (`wifi forget`, `bluetooth forget`) ask first in the
  window (`confirm`, 27e-b); the command itself doesn't ask.

## Commands

| Command | Tool | Notes |
|---|---|---|
| `nagi wifi radio [on\|off]` | `nmcli radio wifi` | |
| `nagi wifi list [--rescan \| --no-rescan] [--json]` | five `nmcli` calls, run together where they can: `connection show`, the saved ones' details (one call for all), `device wifi list`, `device show`, `networking connectivity` | `ssid, signal, security, known, active, inRange, ip, portal`; `portal`: the active one is behind a captive portal (NetworkManager's connectivity "portal"; the fake: state `connectivity`); one entry per SSID in range (the strongest), active first, then signal; then the saved ones out of range (`inRange: false`, signal 0, security from the profile's key-mgmt). `ip`: the active one's (IPv4, no prefix), else null. `--rescan`: nmcli scans first and waits (seconds); `--no-rescan`: what NetworkManager has now; neither: nmcli scans, and waits, when its list is over 30 s old |
| `nagi wifi connect <ssid> [--password-stdin]` | nmcli | a saved network: `connection up uuid …`; an open one: `device wifi connect`; a secured new one: `connection add` (key-mgmt `wpa-psk`, `sae` when WPA3 only) then `connection up … passwd-file /dev/stdin`; a failure deletes the profile it just added. 802.1X: refused |
| `nagi wifi disconnect` | `nmcli device disconnect` | not connected: says so, exit 0 |
| `nagi wifi login [--print]` | `busctl` (NetworkManager's `ConnectivityCheckUri`), `nagi open` | the captive portal's login page (the portal redirects the check URI); no URI: `http://neverssl.com`. The Wi-Fi panel's login icon (35b) |
| `nagi wifi forget <ssid>` | `nmcli connection delete uuid …` | every saved profile with that SSID |
| `nagi airplane [on\|off]` | `rfkill -J`, `rfkill block\|unblock all` | on = every radio soft-blocked |
| `nagi network info [ip\|gateway\|dns\|iface\|ssid\|wired] [--json]` | nmcli | the device in use: a connected wired one first, else Wi-Fi. `wired`: Connected / Not connected / No wired port |
| `nagi bluetooth power\|discoverable [on\|off]` | `bluetoothctl show`, `power`, `discoverable` | no adapter: exit 1 "no Bluetooth adapter" |
| `nagi bluetooth adapter [--json]` | `bluetoothctl show` | its alias; "None" without one (exit 0; the page's info row) |
| `nagi bluetooth visible-as` | `bluetoothctl show` | `Visible as “<alias>”` ("No adapter"): the Discoverable row's `detailCommand` |
| `nagi bluetooth devices [--json]` | `bluetoothctl devices`, `info` | `name, address, icon, named, paired, connected, battery` (battery: % or null; `named` false: the device gave no name, `name` is BlueZ's alias, the address with dashes). Discovered ones are there too, not paired |
| `nagi bluetooth scan [seconds]` | `bluetoothctl --timeout N scan on` | discovery for N s (10, 1–120); SIGTERM / SIGINT end it at once (bluetoothctl exits, BlueZ stops the discovery it began). Bluetooth off: exit 1 |
| `nagi bluetooth pair <address> [--no-connect]` | `bluetoothctl` (interactive: commands on stdin) | `default-agent`, `pair`; a code from the agent prints `nagi: code N` (a "Confirm passkey" is answered yes: the device confirms; a code to type here is refused); then `trust` (`nagi: paired <address>`) and `connect` (`nagi: connected <address>`; not with `--no-connect`, 27e-c). SIGTERM / SIGINT / 60 s while pairing: `cancel-pairing`, exit 1. Paired but the connection failed: exit 1, `nagi: connect <address>: <reason>` on stderr, it stays paired. Only run against the shim so far |
| `nagi bluetooth connect\|disconnect\|forget <address>` | bluetoothctl | `forget` = `remove`. bluetoothctl's "Failed…" lines count as failures whatever its exit code |
| `nagi audio outputs\|inputs [--json]` | `pactl -f json list sinks\|sources` | `value` = `id` = the sink / source name (stable), `label` = description, `default, volume, muted`; monitor sources left out. Needs pactl ≥ 16 |
| `nagi audio output\|input [<id>]` | `pactl get-default-*`, `set-default-*` | an unknown id is refused |
| `nagi audio mute output\|input [on\|off\|toggle]` | wpctl | no state: `on\|off`. `nagi audio mute [toggle\|on\|off]` (the output) still works |
| `nagi volume get [--input]` | `wpctl get-volume` | an integer 0–100 |
| `nagi volume set <0-100> [--input]` | wpctl | the output: `nagi audio volume N` (the same `-l 1` cap) |
| `nagi power profile [list [--json] \| <profile>]` | powerprofilesctl | labels Saver, Balanced, Performance |
| `nagi battery info [percent\|state\|time\|health] [--json]` | `upower -e`, `-i` | the first `battery_*`; health = capacity %. `time`: "3 h 24 min left" / "… to full". None: "No battery" |
| `nagi timezone [list [--json] \| <zone>]` | timedatectl | label: `_` as spaces |
| `nagi locale [LANG\|LC_…] [--json]` | the environment | read only; an unset one: "Not set" |
| `nagi keyboard list [--json]` | hypr.json, `hyprctl getoption` | the layouts by name, in order (`settings.md`, "Keyboard layouts"); `{ layouts, max, note }`, `note`: the login screen has others |
| `nagi keyboard available [--json]` | `evdev.lst` | every layout and variant XKB has |
| `nagi keyboard add\|remove <layout> [variant]`, `move <layout> [variant] up\|down` | hypr.json, `hyprctl reload`, `switchxkblayout` | both keys in one write; `remove` / `move` without a variant take the plain layout, else the only one of that code |
| `nagi keyboard switch-key [none\|alt+alt\|super+space]`, `--list [--json]` | the same | the `grp:` option |
| `nagi login-shell [setup]` | getent, chsh | the terminals' shell (below) |
| `nagi default-app roles [--json]` | | browser, files, editor, image, video, audio, pdf, mail, terminal |
| `nagi default-app list <role> [--json]` | desktop entries | the apps that can take the role (below); `value` = desktop id, `label` = Name, `icon` = Icon ("" when none) |
| `nagi default-app <role>` | xdg-mime / xdg-settings / settings.json | the desktop id ("" when none) |
| `nagi default-app in-use [--json]` | the same | terminal, browser, files, editor: `{ id, name, icon }` of what their keys open now (Settings > Shortcuts) |
| `nagi default-app set <role> <desktop-id>` | the same | only an app of `list <role>` |

## Default apps

Desktop entries come from `$XDG_DATA_HOME/applications`, then each `$XDG_DATA_DIRS`
(`NAGI_APP_DIRS`, a `:` list of data folders, replaces both: tests and nested
`--fake-system`); the first of each id; `Hidden=true` and non-`Application` left out.

| Role | An app fits when | `set` writes |
|---|---|---|
| browser | `MimeType` has `x-scheme-handler/http(s)` | `xdg-settings set default-web-browser` |
| files | `inode/directory` | `xdg-mime default <id> inode/directory` |
| editor | `text/plain` | text/plain, then those of text/markdown, text/x-log, application/json, application/x-shellscript, text/x-python, text/x-csrc, text/x-chdr, text/x-c++src, application/xml, text/css, text/javascript, application/toml, application/yaml the app lists |
| image | `image/png` | image/png, then jpeg, gif, webp, bmp, svg+xml, tiff, avif, heic it lists |
| video | `video/mp4` | video/mp4, then x-matroska, webm, quicktime, x-msvideo, mpeg, ogg it lists |
| audio | `audio/mpeg` | audio/mpeg, then flac, ogg, x-wav, wav, mp4, aac, opus, x-vorbis+ogg it lists |
| pdf | `application/pdf` | application/pdf |
| mail | `x-scheme-handler/mailto` | x-scheme-handler/mailto |
| terminal | `Categories` has `TerminalEmulator` | `settings.json` `apps.terminal` (through `nagi settings set`) |

`get` asks for the first MIME type of the role (`xdg-mime query default`). The terminal is
used by `nagi open --editor` (its `Exec` program with `-e`, before xdg-terminal-exec,
`$TERMINAL` and the known ones); unset: as before.

An app of `apps.json` (below) fits its role whatever its `.desktop` declares, and gets **all** the role's types (VS Code's lacks
`text/plain`). `default-app _all`: every role at once, JSON, for `nagi apps`.

**The Open and Save dialogs follow the file manager** (`followPicker`): `set files` writes the `FileChooser` line of the portals'
choice (`~/.config/xdg-desktop-portal/hyprland-portals.conf`, else your `portals.conf`): `strata;gtk` for Strata, `kde;gtk` for
Dolphin when KDE's portal is there (never installed for it), else `gtk` (Nautilus, Thunar). Only that line, then
`systemctl --user try-restart xdg-desktop-portal` (never in nested: it is the real one). Strata installed by hand gets its
`.portal` and D-Bus service in `~/.local/share`. A portal Nagi doesn't know, or a link (dotfiles), is left alone, and it
says the line to write. An app that opens GTK's dialog itself, without the portal, doesn't change.

### `nagi apps` (50a)

`nagi apps setup [--terminal]` · `nagi apps list [--all|--json]`: `bin/nagi-apps.mjs`, with `nagi-steps.mjs` for the screen,
`nagi-packages _plan / _install` for the packages and `nagi default-app set` for the defaults. Settings > Default apps, the 凪
menu's Install. `install.sh` only names it at its end.

**The list, `default/nagi/apps.json`.** `types`: the screens in order (`required`: terminal, browser). `apps`: `type`, `name`,
`package`, `source` (`repos` | `aur`), `aur` (also there, for a system without CachyOS's repositories), `desktop`, `roles`, `about`
(up to 44 characters), `suggested`, `required`, `chromium` (runs web apps), `needs` (packages that come with it), `picker` (its
file dialogs' portal). A new app: check the package with `pacman -Si` / `yay -Si` and the id in its file list; tests need the fake to know it.

- One step a type, on one screen ("The steps screen", below); what each type is for is `ABOUT` in `nagi-apps.mjs`. The cursor
  starts on the app in use, else on the suggested one.
- **Apps that aren't in the list** (50b): after its own, every installed app that `nagi default-app list` offers for the type
  (one rule, `handlersOf` in `nagi-apps-lib.mjs`), with the `Comment` of its entry. `listed: false` in `--json`, "not in Nagi's list"
  in `--all`. `apps.json` stays what Nagi suggests and knows how to install.
- One tag a row: `in use`, `installed`, `unavailable`, `suggested` (only when nothing is in use). `AUR` has a column of its own.
- "None" installs and sets nothing. It is only there for a type with no app in use (it never took a default away: keeping the app
  in use is the same); for the browser only when one is installed.
- Terminal: several can be marked; Ghostty and the installed ones always are (setup removes nothing). More than one: which is the default.
- A new browser with no `chromium`, and none installed: asks to add Chromium, only for web apps.
- AUR only and no yay or paru: "unavailable"; Enter says why, there.
- The summary: `+ install`, `new default`, what comes with it, on each type's line. Then packages (the repositories' at once, on a failure
  each on its own; the AUR's one by one), the defaults of what is there, the dock. `nagi-packages _install <report> …` writes what came of
  each package to a file, for the last lines: ✓, or ✗ in red with the reason and what stayed. Exit 1. A wrong password: nothing changes at all.
- Keeping everything writes nothing, the dock's mark included. It never removes an app.
- The dock: `dock.md`. State: `~/.local/state/nagi/apps-setup.json`.
- `list`: a line a type, two at most in a terminal, then "+N"; `--all`: every app. In a pipe only ASCII, no color.
- `nagi _hold` sets `NAGI_HELD=1`: "Nothing to change" ended with a key already, so it exits 130 there and the window closes.

### The steps screen (50a2)

`bin/nagi-steps.mjs`, Node with no dependency: a set of questions in the terminal on one screen, then a summary with two buttons.
It knows nothing of what it asks: use it for any other setup, and keep it so. What the setups do after it (installing, the lines of the
result, Ctrl+C) is `bin/nagi-setup-lib.mjs`: `install(who, { repos, aur })`, `weigh`, `guard`, `rule`, `finale`, `main`. The terminal itself: `bin/nagi-look.mjs`.

```js
import { interactive } from "./nagi-look.mjs"
import { runSteps } from "./nagi-steps.mjs"
if (!interactive()) …                       // say so; runSteps throws
const { status, answers } = await runSteps({
  title: ["Setup", "Shell"],                // 凪  Setup › Shell
  steps: [{ id: "shell", label: "Shell", about: "Runs what you type", start: said => "zsh",
    options: said => [{ id: "zsh", name: "Zsh", about: "…", tag: "in use" }, …] }],
  summary: said => ({ changes: { shell: ["+ install", "new default"] }, total: "1 package", yes: "Install",
    nothing: "", later: async signal => ({ total: "1 package, 2 MiB", detail: "" }) }),
})                                          // status: done | nothing | cancelled; answers: { shell: "zsh" }
```

Two optional pages (51b): `intro { text, yes, no }`, before the first step (`no` is `cancelled`; Esc in the first step comes back to it), and
`wait { need, checking, text, ready }`, after the summary's yes: while something is missing it says so and looks every 2 seconds, goes on by
itself, and Esc is back at the summary with every answer.

The place in the title ("2 of 8") only with more than one step. Every field is in the file's header: `many` (marks), `more` (a question that depends on the answer, inside the same step), `locked`, `blocked`
(with the reason), `last` ("None"). `options`, `answer` and `more` are called at each drawing: compute before, never run a command there. After it, `stepLines` prints the
same lines for the result.

- The logo is on the intro, the summary and the end when it fits. Over the steps only if the **tallest** of them has room for it with every
  option (`logoOverSteps`), decided once for a window's size: it never comes and goes from a step to the next.
- The next steps, the line and the keys are at the window's bottom, whatever its height. Too low: first the blank line over the title goes, then
  answers on one line, no next steps, no other blank lines, then the options scroll. Only changed lines are drawn (synchronized output); a resize draws all.
- Red: `■`, a refusal's reason, a failure. The band is reverse and nothing is dimmed on it. `NO_COLOR`: no styles; `›` marks the row.
- Esc goes back; in the first step it cancels, as Ctrl+C does everywhere. At the end, "None" has "–" for a mark.
- Esc alone waits 50 ms, to tell it from an arrow. The terminal is restored at the end, on Ctrl+C, TERM, HUP and errors.
- A Ghostty config with `ctrl+c=copy_to_clipboard` (no `performable:`) keeps Ctrl+C for itself: the program never gets it.
- Tests: `tests/terminal.mjs` runs a program in a pty (`tests/in-pty.py`) and reads its screen; `tests/system/steps.test.mjs`,
  and `go` in `apps-world.mjs`.

### `nagi login-shell` (50b)

The shell of the terminals (`nagi shell` is the graphical one). `nagi login-shell`: one line, the one of now (from `getent`, not
`$SHELL`, which is the last login's) and whose config Zsh has. `nagi login-shell setup [--terminal]`, `bin/nagi-login-shell.mjs`, one step:
**Zsh** with Nagi's config, **Fish** or **Bash** as the system has them, nothing of Nagi's. Settings > Default apps, the 凪 menu's
Install; `nagi welcome` has it as its last step.

- The cursor starts on the one in use; another shell (Nu…) has a row of its own. Keeping what is in use does nothing.
- A `~/.zshrc` that isn't Nagi's: "Keep mine" (the default: only the login shell, and `zsh` if missing) or "Use Nagi's". Empty or none: no question.
- Packages, only for who chooses it (not in `packages.txt`): `NAGIS` in the file. `ttf-nerd-fonts-symbols-mono` is for Foot and
  Alacritty: Ghostty and Kitty draw the icons by themselves.
- **`~/.zshrc`** gets a comment and `LINE`, which finds `default/zsh/nagi.zsh` through the link `~/.local/bin/nagi`: a text login, SSH, a
  moved folder; no Nagi, no error. An old one is copied to `~/.zshrc.backup-<date>-<time>` first. A link (dotfiles), a folder, or a
  `$ZDOTDIR` inside a link is never written: the line is shown. One that has the line is never touched again.
- **`chsh`** without root, and only for a shell that exists and is in `/etc/shells`; it asks for the password itself. A "no" or Ctrl+C: the old
  one stays, exit 1. Refused as root. Without the shell's package nothing else is done; without a plugin's, the rest is.
- It removes nothing. `nagi remove package` refuses the login shell's package.
- In nested, refused with the real `HOME`: give it one.

**`default/zsh/nagi.zsh`**: history, completion, Home / End / Delete / Ctrl+arrows, the prompt, suggestions, the colors last. No aliases,
no framework, nothing else. Each package is loaded only when it is there. `default/zsh/prompt.zsh`, Powerlevel10k: MIT, from its
`p10k-lean.zsh` (`THIRD_PARTY.md`). A `~/.p10k.zsh` wins; P10K's wizard never opens by itself, and `p10k configure`
writes `~/.p10k.zsh` (so never set `POWERLEVEL9K_CONFIG_FILE` in `prompt.zsh`). `TERM=linux` or a locale without UTF-8: ASCII only.
No instant prompt: it breaks what the person writes below that asks something.

Tests: `tests/system/login-shell.test.mjs` (fakes; `NAGI_SYSROOT` holds `/etc/shells` and the shells), `zsh.test.mjs` (the system's
zsh in a pty, temporary `HOME`; skipped where P10K or a plugin is missing). **Never run chsh for real.**

### `nagi welcome` (51b)

`bin/nagi-welcome.mjs`: the steps of `nagi apps setup` and the one of `nagi login-shell setup` in one screen ("1 of 9"), one summary, one
install, one password. It has no step, package or default of its own: both files export `survey`, `steps` / `step`, `describe`, `settle`
(they run as commands only when they are the program: `isCommand`). Change a step there, never here.

- **The password, once**: `chsh` is run as `sudo -n chsh -s <shell> <user>` with the ticket of the packages. With nothing to install, or no
  ticket, plain `chsh` asks. The summary says how many.
- **No network** and something to install: a page says so and how to connect on the bar; it goes on when there is one.
- The end, in the same window: what was done, what failed with its command, and four keys, read from the binds in use
  (`KEYS`: launcher, 凪 menu, terminal, close window); a key turned off isn't shown.
- **By itself, once**: `install.sh` leaves `$NAGI_STATE_DIR/first-login`; `autostart.lua` runs `nagi welcome _first` only while it is there, which waits
  for the bar's and the dock's layers, then opens the installers' window. Never nested, never in a clone.
  1.0.0's line began with `[` and Hyprland cut it (`hypr.md`, "Session"): it never opened. That mark is still there, so after the update
  it opens once, at the next login.
- **The mark goes when the person decided**: the end, Later, Esc, Ctrl+C, a wrong password, the window closed (HUP: `nagi welcome _closed`,
  outside the window, looks if the session goes on). Later and a closed window: a notification says how to open it.
  The session or the computer ending is no decision: it opens again at the next login.
- CachyOS's own welcome is turned off by the first installation (`install.md`).
- Tests: `welcome.test.mjs`; `whole-life.test.mjs`: `boot.sh`, install, first login, update and back in one HOME.

## Snapshots and update

Task 33. **Claude never runs `nagi-update`, `nagi snapshot`
or `yay` for real** (`safety.md`): tests only, on the shims.

`nagi snapshot [--json] <description>`: `snapper -c root create --type single`, the
description prefixed `nagi: `, userdata `nagi=1`; prints the number. `nagi snapshot list
[--json]`: only those with `nagi=1` (number, date, description). snapper's root config
answers only to root, so both go through `sudo`. No snapper or no
`/etc/snapper/configs/root`: one line, exit 1.

Decided: no repository frozen by date; the normal mirrors, Arch and CachyOS together,
never in part (no `IgnorePkg`); yay, paru without it.

`nagi-update` (`bin/nagi-update`; `nagi update` with no argument), interactive:

| Step | What | Stops when |
|---|---|---|
| a. checks | `nagi doctor`; its `snapshots` check must be ok, or snapshots aren't possible here (no Btrfs + Limine: said, and in the list); `online`: `nmcli networking connectivity check` (`full` or `unknown`), else GitHub answers | a doctor fail (free space is one), snapshots possible but not whole, no network |
| b. what comes | Nagi itself (below); `checkupdates` and `yay -Qua` (nothing there: "AUR: none"); central packages marked `*`, release notes for Hyprland and Quickshell; asks. In a terminal a page with a line for each part (`draw_rows`: System, AUR, Nagi, Snapshot, and Checks when the doctor warns), Update / What's new / Cancel: **What's new** is everything a. and b. said, with the links, to scroll. Without one: `[y/N]` | nothing to update (exit 0), a no, a failed check |
| c. config copy | `~/.config/nagi` and the real files (no links) of `~/.config/hypr`; `heads.txt`: the commit of the Nagi repo, and of the user's dotfiles repo when `update.dotfiles` (`settings.md`) or `NAGI_DOTFILES` names one, with a warning when uncommitted (or when the folder isn't there) | |
| d. snapshot | `nagi snapshot pre-update` | no snapshot, no update |
| e. update | `yay -Syu` (`sudo pacman -Syu` without a helper) without questions (the options of "Installers"), with the packages the new Nagi needs; a package conflict: said, and once more with the questions | it fails (a "no" to it too) |
| f. greeter | only when the installed copy's hash differs: shows `sudo …/install/greeter.sh --from-update` (no snapshot of its own: "pre-update" is there), asks | the script fails |
| g. smoke test | an installed `nagi-shell.service` that differs from the repo's: the diff, copied + `daemon-reload` only on a yes; offers `nagi shell restart` when quickshell or qt6-base changed or the unit was copied; `nagi doctor`, `hyprctl version`, `nagi shell status`; recommends a reboot when the kernel, Mesa, Hyprland or Aquamarine changed. Never restarts Hyprland or the machine | |
| h. record | `last-update.json`, only when the system was updated; `snapshot` is `null` where there are none | |

The central packages: `is_central` in `bin/nagi-update`. `NAGI_DRY_RUN=1`: a to c's reads
run, every change is only printed, nothing is written.

State, in `$NAGI_STATE_DIR` (default `${XDG_STATE_HOME:-~/.local/state}/nagi`):

- `updates/<AAAA-MM-DD-HHMM>[-n]/`: `nagi-config/`, `hypr/`, `heads.txt`. The last 6
  (`KEEP_COPIES`); other folders there are left alone.
- `last-update.json`: `date` (ISO 8601), `snapshot`, `packages` (central ones: `{before,
  after}`), `smoke` (`result, doctor, hyprctl, shell`), `greeter` (`current`, `reinstalled`,
  `outdated`, `not installed`), `shellRestarted`, `rebootRecommended`, `configCopy`.
  Written once the update ran, a failed smoke test included; not when `yay` failed.
  `nagi doctor` warns when its date is over 35 days old.

### Nagi itself (51b)

Only for what `boot.sh` installed (`~/.local/share/nagi/app`). A clone: one line that says `git pull`, and the system goes on.

- **Which version**: GitHub's newest release, as `boot.sh` (`install.md`), else `main`; its commit against the one in use (`compare`: one that is behind is not new).
  No answer, the limit of requests, a repository that can't be read: one line, and only the system. The list links what changed: the
  release's page, or the comparison.
- **The order**: download and check, beside `app`, before anything changes → snapshot and config copy → the system, with the packages the
  new version needs → swap (`app` ↔ `app.previous`) → `exec app/bin/nagi-update _after`: **from here on the new version's code runs** →
  `install.sh --update` (`install.md`) → greeter, unit, shell restart, doctor. A bad download: Nagi stays, the system goes on. The system
  fails: nothing is swapped.
- **The hand-off** is the file `$NAGI_STATE_DIR/nagi-update`, "key value" lines. The line `# HANDOFF 1` in `bin/nagi-update` says which form
  it reads, and the download is refused without it: a new form needs a new number, and the old one read too. An update cut after the swap is
  finished by the next `nagi update`.
- **Back by itself**: the new files can't be put in place, or the new shell doesn't start: `app.previous` is swapped back, with its units.
- `nagi update nagi`: only Nagi; its new packages with `pacman -S --needed`, never `-y`. `nagi update nagi --undo`: swaps the two folders and
  restarts the shell; again goes forward. The packages, the config and the login screen stay (it says where the config copy is).
- `last-nagi-update.json`: `date`, `from`, `to`, `result` (`ok`, `reverted`), `configCopy`.
- Tests: `update-nagi.test.mjs`, against a server that stands in for GitHub (`NAGI_GITHUB`, `NAGI_GITHUB_API`). Never the real one.

### Going back

Any stop after the snapshot prints its number and the config copy. Here the way is Limine →
Snapshots → boot it → `limine-snapper-restore` (or its "Restore now"). **Not `snapper
rollback`**: the root mounts `subvol=/@` by name and `limine-snapper-sync` restores by
`replace`; rollback needs an openSUSE layout. `/home` (the config) is not in the snapshot:
that is what the copy is for.

## The look of the terminal screens

Task 59a. The installer, `nagi update`, `install`, `remove`, `snapshot <description>`, `apps setup`, `login-shell setup` and `welcome` share one
look. From the top, all from the same column: the logo (`branding/logo.txt`), a short sentence, what there is to know, the choice, the keys
dimmed. No box and no table with borders. One sentence a screen, plain words, no emoji.

- **One module for each language**, and nothing drawn by hand in a command:
  - `install/screen.sh` (bash): a page (`head_line`, `out`, `row`, `foot_line`), `page_ask` (buttons), `page_read` (a text that scrolls), the
    keys. Used by `install.sh` (the console: `install.md`) and by `bin/nagi-ui.sh`.
  - `bin/nagi-ui.sh` (bash), for the person's own terminal: `ui_header`, `ui_ask` (a page that asks), `ui_say`, `ui_phase` (a part of the work begins), `ui_end`
    (how it ends), `ui_watch` (work before a page), and the searches.
  - `bin/nagi-look.mjs` (Node): the logo, the text by its width, the keys, `runScreen` (a view on a screen of its own, the terminal given back
    however it ends). Used by `nagi-steps.mjs` and `nagi-form.mjs`; what is printed: `nagi-setup-lib.mjs` (`finale`, `ending`).
- **The logo never takes room from the rest**: when it doesn't fit with all there is to show, the line `凪  Install › Package` stands for it.
  A page decides at each draw, so a resize swaps one for the other. The steps decide once for a window's size (below).
- **Once for an action**: a command run by another one doesn't show it again (`NAGI_LOGO` in the environment; `nagi-update _after`; `nagi snapshot` inside the update has no terminal).
  A search has the line alone. None in a query (`snapshot list`, `last`, `apps list`, `login-shell`, `--json`, `--help`).
- **Nothing of the person's terminal is cleared**: pages are on the alternate screen; then the same text is printed once, above what the
  tools say. **Without a terminal** (a pipe, a script, the tests' fakes) there is no logo, no page and no "Done": the plain text and
  gum's questions, as before. Another command reads that output: don't change it.
- **Typed before the question is no answer**: what was typed during the work before a page (`ui_watch`, a download) is dropped right before its
  first frame, never at a redraw; only Ctrl+C still cancels: `keys_drop` in `page_ask` and `ui_confirm`, `dropKeys` in `runScreen`. A test waits for the page, then types.
- **Colors**: the terminal's 16. Red: the logo's dot, the current item (`■`) or button (`30;41`), a failure, danger. A question that removes is
  red, has Cancel chosen, and its buttons are neutral (a red "Cancel" misleads). `NO_COLOR`: no styles, `>` or `›` marks the button.
- **The end** is the same for all: a line under what the tools printed, `✓ Done.`, `✗ Done, but not all of it.` or `✗ It failed.`, then the details, then
  `nagi _hold`'s "Press any key to close.". Cancelled: 130, and the window closes at once.

## Installers

Tasks 48a, 48b. `nagi install package|aur|tui|webapp`, `nagi remove package|tui|webapp|app`, `nagi update
aur|firmware`, with `--terminal` from the Nagi menu. Shell, not an extra. **Claude never runs them for
real**, as `nagi-update`: tests and nested on the shims.

| File | What |
|---|---|
| `bin/nagi-packages` (bash) | packages and firmware: pacman, yay / paru, fwupdmgr |
| `bin/nagi-shortcuts.mjs` (Node) | the `.desktop` of TUIs and web apps |
| `bin/nagi-steps.mjs` (Node) | not theirs: the steps screen of `nagi apps setup` and `nagi login-shell setup` (above) |
| `bin/nagi-form.mjs` (Node) | the form of `install tui\|webapp` in a terminal |
| `bin/nagi-ui.sh` (bash) | the page, fzf and gum with Nagi's look; sourced, or run as `nagi-ui.sh ui_<function>` |

**The window.** `run_floating` in `bin/nagi`: the user's terminal with the app id `org.nagi.terminal`
(`terminal_id_args`: how each known terminal takes it; an unknown one opens tiled), floating, centred,
900×600 (`default/hypr/windows.lua`). `nagi _hold` waits for a key at the end; 130 (cancelled) closes at
once. By command: the current terminal, no wait.

**The look.** As above. The searches keep the line `凪  Install › Package`; red there is also an AUR package's warnings. The user's
own `FZF_DEFAULT_OPTS` don't count.

**The form** (`runForm`): the fields on one screen, `✓` what was answered, `■` the one in hand, the next ones dimmed. Enter goes on, Esc goes back (in the
first field it cancels), Ctrl+C cancels. The questions are written once (`installTui`, `installWebapp`): `formIo` asks them in the form, `plainIo` with gum
where there is no terminal. What takes time (`form.busy`) leaves Ctrl+C alive; a program to install first has the terminal for itself (`form.outside`).

**The lists** (`ui_fzf`, under `ui_pick` and `ui_choose`). The current item: `■` and a band, the terminal's text and
background swapped (reverse): measured on Ghostty's themes, no pair of the 16 colors reads in dark and light ones alike. fzf
draws the pointer and the marker outside the swap, so `■ ✓` stay on the normal background. Marked: `✓` and bold.
Already installed: dimmed (SGR 2 in the row; `strip` takes it off on the band). The window, on the
alternate screen: title, search, list, preview, then fixed at the bottom a line, the marked ones (also those the search hides,
"+N" for what does not fit) and the keys (`--keys=`). fzf has the whole screen with a margin for the rest (`--margin=1,0,N,0`; with `--height`, 0.76 goes up a row at each
resize, and Ghostty resizes as it opens): its own header and footer are indented and sit above the preview. `ui_frame` draws
the rest on `/dev/tty`, run by fzf on `start,resize,multi`, and puts the cursor back. The bottom's rows are
reserved when it opens; under 16 rows there is no line.

**The AUR's list** (52a). `yay -Slqa` takes about 2 s (130 000 names), and the search waited for it. The names are kept in
`${XDG_CACHE_HOME:-~/.cache}/nagi/aur-names`: shown at once, renewed in the background when more than a day old (for the next
time), with no request when newer. None kept: the search opens at once with "Loading the AUR's list…" and fills when it comes; it
closes with the reason when it does not. No network: the kept one. The new list goes into a file of its own and replaces the old one
only when it is whole (`aur_whole`: only names, a last line that ends, 90 % of the old one's length at least, unless that one
is a month old). The window closed: the helper ends and its file goes. A name that left the AUR is said after the choice ("not in the AUR").

**The preview** (`preview`, `details` in `nagi-packages`). One view at a time and the label says which: *Info* (name, version,
origin, description, then only Size / Needs / Optional / Website, for the AUR Trust / Needs / Website, to remove Size / Used by),
*All details* (alt-i, pacman's own output) and, for the AUR, *PKGBUILD* (alt-b); the same key goes back. No empty field; Needs and
Used by take two lines, then "+N"; Optional the first five of more than six. `details` is one awk over the one call there was before:
no other process, and what the row knows (repository, installed, `old → new`) comes as arguments. It wraps to
`FZF_PREVIEW_COLUMNS` itself and drops control characters (an AUR description is anybody's text).

**Installing.** One confirmation, Nagi's, with what comes (`pacman -S --print-format`: read only, no root).
After it nothing is asked: `--noconfirm`, and for yay `--answerclean|diff|edit None`, for paru
`--skipreview`. The default isn't always "yes": a conflict fails and is reported, never forced (a
`useask` in the user's yay config is turned off). Repositories: one transaction, and one by one when it
fails. AUR: always one by one, `aur/<name>`. sudo's ticket is renewed until the script ends. Never `-Sy`
without `-u`; no snapshot (snap-pac makes them). `reason()` turns what the tool said into a few words
(always in English: `LC_ALL=C.UTF-8`). The log: `$NAGI_STATE_DIR/install.log` (pacman's stderr; a build whole).
Exit 1 when something failed.

**Removing.** `-Rns`, all that leaves shown first (worked out with `-Rs --print-format`: pacman refuses `--nosave` with `--print`, and so does the fake). Refused, chosen or as a dependency: `packages.txt`,
`packages-aur.txt` (Ghostty too), the login shell's, the last browser of `apps.json` installed (its reason said), `base`, the kernel in use, the bootloader, the AUR helper.

**`nagi remove app <desktop-id>`** (the launcher's Uninstall…): what the app is comes from the `.desktop` the launcher uses
(`nagi app paths`: the user's folder first), never from a name. `X-Nagi-Shortcut` (`nagi-shortcuts.mjs _kind`) → `remove tui|webapp`;
owned by a package (`pacman -Qqo <file>`) → `remove package`, same refusals and question; neither (by hand, Flatpak, AppImage, a user's
file over a package's) → nothing deleted, the reason and the path, exit 1. A dock pin of a removed app is left as it is.

**`nagi update aur`** refuses a package of the repositories: a partial update is not supported on Arch.

**TUIs and web apps.** `$XDG_DATA_HOME/applications/nagi-tui-<slug>.desktop` and
`nagi-webapp-<slug>.desktop`, with `X-Nagi-Shortcut=tui|webapp`: only a regular file with that key is listed,
replaced or deleted. Icons: `$XDG_DATA_HOME/nagi/icons/`. A TUI runs `nagi launch tui
nagi-tui-<slug>`: the command is in the file's `X-Nagi-Command` (`bash -c`), not in `Exec`, because Quickshell leaves a
quoted `%%` as it is; its window's app id is `org.nagi.tui.float|tile.<slug>`. A web app `nagi launch webapp "<url>"`: `--app=` in the
default browser when it is a Chromium, else in Chromium. `StartupWMClass` is the app id Chromium gives that
address in the profile "Default", with the prefix of the browser in use when it was added: after changing to a browser with
another prefix (Brave, Edge, Vivaldi), or with another profile, add it again for the dock's icon. The site's
icon is its own apple-touch-icon; no favicon service.

**A TUI's icon** is the one exception: a program has no site to ask, so after Command, Name and Window Nagi looks for
`<program>.png` in Dashboard Icons (homarr-labs, on jsDelivr), 4 s at most. Only the program's name leaves the machine
(lowercase, hyphens), never its folder, the arguments or the command; nothing for a shell, `env` or `sudo` (`iconUrl`). Found: Enter
takes it. Not found, or no network: the steps to get one by hand. A web app without an icon gets the same steps, and no search.

Tests: `tests/system/packages.test.mjs`, `shortcuts.test.mjs`. The fakes' packages: `PKGDB` in
`fake-system.mjs`. `NAGI_FAKE_ANSWERS` (a JSON list) answers fzf and gum, one question too many fails; without
it the two shims run the real ones, for nested.

## Fake system (tests and nested)

**No test changes the real Wi-Fi, Bluetooth, audio, power profile, time zone, mimeapps or
Hyprland** (`safety.md`). `tests/fake-bin/` has one shim per tool above (nmcli, rfkill,
bluetoothctl, gdbus (BlueZ's signals only, 52a), wpctl, pactl, powerprofilesctl, upower, timedatectl, xdg-mime, xdg-settings, and pacman, paru, yay, sudo, systemctl, gsettings, dconf for `install.md`,
snapper, checkupdates, df, pkexec for the update, and fzf, gum, fwupdmgr, curl for the installers);
each runs `tests/fake-system.mjs`, which answers as much as `bin/nagi` asks from a state
file and appends `{ tool, args }` to a log (stdin, where a password goes, is never logged).

- `NAGI_FAKE_SYSTEM`: the folder (default `$XDG_RUNTIME_DIR/nagi-dev/fake-system`):
  `state.json` (made from the seed in `fake-system.mjs` when missing: four networks
  "Nagi Home" (saved, active) / "Nagi Cafe" (open) / "Nagi Office" (WPA2 WPA3) / "Nagi Lab"
  (WPA3, 22 %: weak), both with the password `nagitest`, and "Nagi Hotspot" saved out of
  range; three test Bluetooth devices (headphones connected 80 %, a mouse that takes
  `connectMs` 2500 to connect, a speaker not paired whose pairing asks to confirm the code
  482913) and two more a scan finds (`nearby`: a phone that pairs but never connects,
  `connectFails`, and a nameless one); two sinks and a
  mic, three power profiles, a battery at 76 %, six time zones), `calls.log`.
- Slow on purpose (ms, in the state, to see the in-between states): `wifi.scanMs` (1500, a
  `--rescan`), `wifi.slowMs` (every nmcli call), a device's `connectMs`, `bluetooth.pairMs` (4000, after the code is
  confirmed). bluetoothctl's `--timeout N scan on` adds `nearby` to the devices after 1 s and
  lasts N s; its end goes into calls.log as `{ tool, event: "scan ended", by: "SIGTERM" |
  "timeout" }`. bluetoothctl without arguments is its interactive mode: each stdin command
  is logged as `{ tool, args }`; its `connect` honours `connectMs` and `connectFails`.
  `device wifi connect` saves a profile for the network, as NetworkManager does.
- Failures to try: `"denied": ["timedatectl", "powerprofilesctl", "rfkill"]` in the state
  → "Access denied" (as polkit); a wrong password; `rfkill.bluetooth: true` → Blocked.
- `tests/fake-apps/applications/`: test desktop entries for `default-app`
  (`NAGI_APP_DIRS=tests/fake-apps`). A package in the state with `desktop` writes its entry when installed and takes it away when
  removed. `NAGI_FAKE_TERMINAL_ID`: the terminal xdg-terminal-exec says. `apps-world.mjs`: the setup's tests.
- Tests (`tests/system/`, `tests/settings/engine.test.mjs`): `PATH=<a fake hyprctl>:tests/fake-bin:$PATH` (checked by
  `assertFakes`, `tests/fake-guard.mjs`, in every setup),
  temporary `NAGI_CONFIG_DIR`, `XDG_CONFIG_HOME`, `XDG_RUNTIME_DIR`, `NAGI_FAKE_SYSTEM`,
  `NAGI_APP_DIRS`; they check the log and the state. hyprctl has no shim in fake-bin (the
  nested shell needs the real one): tests write their own, getoption only.
- Nested: `nagi-dev nested start --fake-system` puts fake-bin first in `PATH` of the nested
  Hyprland, its shell and `nested run`, with `NAGI_FAKE_SYSTEM=$XDG_RUNTIME_DIR/nagi-dev/nested/fake-system`
  and `NAGI_APP_DIRS`. The shell's own services (PipeWire volume in the bar, UPower,
  Networking) still read the real system: only what goes through `nagi` is fake. The
  Wi-Fi and Bluetooth PANELS (35b) read and act only through `nagi wifi` / `nagi bluetooth`,
  so in nested with `--fake-system` they show and change the fake state (the Wi-Fi model's live part,
  `services/Wifi.qml`, reads the fake's `state.json` there: edit it to drop the connection); the Bluetooth icon and
  OSD read the fake too since 52a, `services/BluetoothPower`; the Wi-Fi icon still reads the real one (draw a state with `settings.simulate`, `applets/README.md`).
- `tests/fake-session/`: qs, quickshell, hyprctl, uwsm, app2unit, for `nagi shell restart`
  and `nagi-update` (`assertSessionFakes`). Apart from `fake-bin`: a nested session needs
  the real ones. The only processes those tests signal are sleepers they start.
- Reading the real system is allowed (no shims), but what it shows (SSIDs, device
  names, addresses, IPs) never goes into a report or a screenshot.

The extra applets' tools (docker, tailscale, gh, lsblk, udisksctl, localsend, claude, ssh)
are faked too (36a, `extra-applets.md`).
