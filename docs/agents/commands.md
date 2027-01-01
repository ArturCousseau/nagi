**Read when** you run, restart, debug or screenshot the shell, or the task touches `bin/nagi`, IPC, notifications or launching apps.

# Commands

Quickshell is pre-1.0: confirm flags with `qs --help` for the installed version.

- The session's shell is `nagi-shell.service`: `nagi shell status|restart|stop`
  (`journalctl --user -u nagi-shell.service`). It hot-reloads on save. Never `qs kill` or
  `qs -d`. New singletons need a restart; hot reload won't find them.
- `nagi theme list|get|set <id>|new <name> [--from <theme>]|check` (47c: the user's own themes, `theme.md`); `nagi theme resolve <id>` prints a theme over its base, with its accent. `nagi theme accent list|get|set <id>` (53a): the accents of the theme in use.
- `nagi theme auto on|off|status [--json|--line]`, `auto times <light> <dark>` (63a, `theme.md`): light and dark by the clock. `auto check [--json]`: switches if a time has gone by and says when the next is (`{ on, switched, waiting, next }`); the shell runs it.
- `nagi alttab …`, `nagi overview …` (`windows.md`): all their keys and pointer do has a command. The keys don't run them (52c): events on Hyprland's socket, no process.
- `nagi workspace add [<id>]` / `remove <id>` / `label <1-99> [text]`: the workspaces there are (`workspaces.ids`; no id: the lowest free one) and their custom labels. No key goes to one above 10: the bar, the overview or `nagi workspace go`.
- `nagi workspace monitor [<id> [main|second|<port>]] [--json]` (47c): each workspace's monitor (`monitors.md`); no id: 1–10 and higher ones with a monitor. `nagi display primary` sets which one is the main display.
- Log of the running instance: `qs log -p "$PWD/shell"`
- IPC: `qs ipc -p "$PWD/shell" show` · `qs ipc -p "$PWD/shell" call nagi ping`
- Lint: `qmllint shell/**/*.qml` (if installed)
- Tests of the pure JS (`shell/js`, `shell/dock/js`, `shell/services/js`, `shell/windows/js`): `node --test tests/`. Those files are
  plain JS with no Qt globals and no imports, loaded in a `vm` context (`tests/dock/load.mjs`).
- Screenshot: `grim -g "X,Y WxH" <name>.png` (geometry from `hyprctl monitors -j`)
- `bin/nagi` is the product's CLI; every UI action is a command (`bin/nagi --help` lists them
  all). Audio and backlight: `nagi audio volume <+N|-N|N>`, `nagi audio mute [toggle|on|off]`,
  `nagi audio mic-mute [toggle|on|off]`, `nagi brightness <+N|-N|N>` (%, 0–100; volume never
  past 100, brightness never below `brightness.minPercent`). `nagi osd [demo] <type> [value] [label]` only shows the OSD (types also `airplane [on|off]`, `profile [saver|balanced|performance]`, `keyboard [code] [name]`, `workspace [number] [name]` (44d: the label, the name — "Workspace N" when unnamed — and the window count; the real change shows it only with `osd.workspace` on); task 39a: the real events show them: rfkill events (`services/Airplane`: `rfkill event` + `rfkill -J`, airplane = every radio blocked), Hyprland `activelayout` (then `hyprctl devices`: name + code, only when the main keyboard's layout changed), power-profiles-daemon over D-Bus (`Battery.profile`)). One OSD at a time, one per action (44d2): airplane mode's own Wi-Fi and Bluetooth changes don't show (`osd.groupDelay` / `groupWindow`, `shell/js/osdgroup.js`); `nagi osd event <wifi|bluetooth|airplane|airplane-radio|volume> on|off` (nested only) sends a change through that path, and the nested shell logs `osd: shown <type>` for each OSD. 44e: every radio blocked is airplane mode only when airplane mode itself was turned on or off: `nagi airplane on|off` writes `$XDG_RUNTIME_DIR/nagi/airplane-intent` (`on|off <epoch ms>`), read for `osd.groupWindow`, or the rfkill events of the change touched two kinds of radio (`rfkill block all`, a hardware key; `osdgroup.js airplaneAction`). Otherwise (the last radio turned off by hand, the first turned on) the change is `airplane-radio`: dropped, the radio's own OSD shows ("Bluetooth off"); the log says `airplane: on (a radio by hand)`.
- Notifications: `nagi notify list [--json]` (the history), `nagi notify dismiss <id>|--all`,
  `nagi notify clear` (empty the history, like "Clear all"), `nagi notify dnd [on|off|toggle]`
  (Do not disturb; no argument prints `on`/`off`; a change shows the OSD),
  `nagi notify open <id>` (a click on the card: `windows.md` "A click on a notification"),
  `nagi notify action <id> [action]` (default `default`: only the action, no window is brought),
  `nagi notify test [normal|critical|actions|long|burst] [--app <desktop-id>]` (notify-send; `burst` = 6 in a row,
  `actions` waits and prints the chosen action). Test them in nested
  (`dev/bin/nagi-dev nested run nagi notify …`). The server (`shell/services/Notifications.qml`)
  starts only when the bus name is free; otherwise one log
  line and the shell runs without it.
- Notification history and Do not disturb: `$NAGI_STATE_DIR` (default
  `${XDG_STATE_HOME:-~/.local/state}/nagi`), `notifications.json` (max 100 entries, 7 days;
  atomic write 0.5 s after a change) and `dnd.json`. A broken file: warning, empty history. The nested session
  sets `NAGI_STATE_DIR` to `$XDG_RUNTIME_DIR/nagi-dev/nested/state`: the real
  `~/.local/state/nagi` is never touched by tests.

- Launching apps: `nagi app launch <desktop-id>` = `uwsm app -t scope -- <id>.desktop`
  (detached) when `uwsm check is-active`, else the shell runs the entry (IPC `appExecute`,
  `DesktopEntry.execute()`); an id with spaces or other unusual characters (web apps) always
  goes through the shell. The dock launches through it. In nested the check fails (private
  session bus), so nested launches use the shell's path.
- `nagi app focus <desktop-id>`: what an app's key does (hypr.md "Apps"): its last used window, the next one
  when it has the focus, else opens it. Shell stopped: `app launch`.

- The installed session (`install.md`): `nagi shell status|restart|stop|run`
  (`nagi-shell.service`), `nagi doctor [--json]`. `nagi shell restart --settings <page>`: then opens the
  settings on that page (Advanced); `nagi shell log [--terminal]`: follows the log, here or in a new terminal.
- Snapshots and the system update (`system.md`): `nagi snapshot [--json] <description>`,
  `nagi snapshot list [--json]`, `nagi update` = `nagi-update`. `--terminal` (`nagi snapshot --terminal
  <description>`, `nagi update --terminal`): the same in a floating terminal (app id `org.nagi.terminal`),
  which waits for a key at the end and closes at once when it was cancelled (exit 130). `nagi snapshot last` / `nagi update last`: one line about the last one, or why not (exit 1; snapper
  answers without a password only when its config allows the user).
- `nagi apps setup [--terminal]` · `nagi apps list [--all|--json]` (50a, 50a2; `system.md`): installs and chooses the default apps; what is in use and installed.
- `nagi welcome [--terminal]` (51b, `system.md`): both of these in one go; the first login after an installation opens it. `_first`, `_closed`: internal.
- `nagi login-shell [setup [--terminal]]` (50b, `system.md`): the terminals' shell, not `nagi shell`: Zsh with Nagi's config, Fish or Bash.
- Installers (48a; `system.md`, "Installers"): `nagi install package|aur [name…]`, `nagi install tui
  [command] [name]`, `nagi install webapp [url] [name]`, `nagi remove package|tui|webapp [name…]`,
  `nagi remove app <desktop-id>` (what the app is, by its `.desktop`),
  `nagi update aur [name…]`, `nagi update firmware`; `nagi update system` is `nagi update` (the system and Nagi itself); `nagi update nagi [--undo]` (51b): only Nagi, and back. All take
  `--terminal`. What the shortcuts they make run: `nagi launch webapp <url>`, `nagi launch tui
  <shortcut>`.
- Which layouts there are (46d): `nagi keyboard list|available|add|remove|move|switch-key`
  (`system.md`). `nagi notify count`: how many the history holds. `nagi keys who <keys>`: what uses a
  combination (nothing: free); `nagi keys opens <id>…`: "Opens with Super + Return".
- The keyboard layout (the bar's layout toggle, 35b): `nagi keyboard layout [next|prev|<n>]`
  (no argument: the active one, "br"), `nagi keyboard layouts [--json]`: the main keyboard's,
  from `hyprctl devices -j`; switching is `hyprctl switchxkblayout all …`; one layout: refused.
- For the base config's binds (`hypr.md`): `nagi launch terminal|browser|files|editor|apps`,
  `nagi media play-pause|next|previous`, `nagi record toggle`, `nagi keys [--json|--markdown|--caps <description>]`.
- `nagi settings open [page]|close|status [--json]|pages|values|get|set|reset` (`settings.md`;
  `open`, `close`, `status` go to the shell over IPC: `settings`, `settingsStatus`).
  `nagi about [version|commit|license|quickshell|os|kernel|hyprland|repository]` (`repository` opens it in the browser;
  `commit`: git's in a clone, the `COMMIT` file's in a release package).
- `nagi dev setup [folder]`: from a release to a full clone, for changing Nagi (`install.md`, "The release package").
- The menu is the launcher's `nagi` extension: `nagi launcher open nagi` (`nagi menu [open|close|toggle]
  [capture|toggle]` is a short way in; `launcher-extensions.md`). `nagi trash put <path>`, `nagi open --editor|--folder <path>`,
  `nagi app path <id>|paths`.
  Screenshots and recording: `nagi capture …`, `nagi record …` (`capture.md`).
- While the nested Hyprland runs there are **two** Nagi shells with the same path: `qs … -p`
  (log, ipc, kill) picks one without looking at the display. Use `bin/nagi` (it picks the
  instance on your `WAYLAND_DISPLAY`), or `--pid` from `dev/bin/nagi-dev nested status --json`
  (`shellPids`). Never `quickshell -n` for Nagi: it refuses to start while the other one runs.

`nagi polkit status|demo`: the polkit agent (`polkit.md`).

`nagi greeter demo`: the login screen with a pretend greetd; `nagi greeter
install|uninstall` only print the sudo command (`greeter.md`).

## `nagi app mode`

`nagi app mode <id> [float|tile|auto] [--size 1000x700]` (no mode: the choice and the classes used),
`nagi app mode --active float|tile|auto` (the focused window's app), `nagi app modes [--json|apply]`
(an uninstalled app's choice is kept and marked). `hypr.md`, "Floating or tiling per app".

## `nagi keys` (46c)

`nagi keys [--json|--markdown [--defaults]|--caps <description>]` (the described binds) ·
`list [--json]` (`{ id, name, category, origin: nagi|launcher|user, keys, caps, default,
defaultCaps, enabled, changed, editable, reason, alias }`) · `set <id> <keys|none> [--json]` · `on|off <id>` ·
`reset <id|--all>` (`--all`: the launcher's commands too) · `scheme [super|hyper]` · `caps` · `apply` · `check [--json]` · `migrate [--dry-run]`.
An id with `/` is a launcher command. A taken key is refused with who holds it; the old one stays. Details: hypr.md.
