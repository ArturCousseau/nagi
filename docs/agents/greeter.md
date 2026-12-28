**Read when** the task touches the greeter (`shell/greeter.qml`, `shell/greeter/`,
`nagi greeter`, `nagi-dev nested greeter`) or greetd.

# Greeter

The login screen: a shell of its own, run by greetd as the `greeter` user. **Claude never installs, enables or
starts greetd, never runs `install/greeter.sh` without `NAGI_ROOT`, and never tries the
real PAM.**

## Running it

- `nagi greeter demo [--fullscreen]`: pretend greetd, in an ordinary window (`--window`
  says the same) or, with `--fullscreen`, over the current desktop with the keyboard its own
  (40b: the window is the default). It prints what it is, the password and the way out first; a band on
  top of every screen says it again ("DEMO — password: nagitest · Esc to exit"). Esc
  leaves (the session list and the confirmation close first); so does
  `greeter.demoTimeout` (120 s) without a key or the pointer (40a2: the demo once held the
  screen until the power button). Suspend, Restart (after its confirmation) and Shut down
  only say "Disabled in demo".
- `dev/bin/nagi-dev nested greeter [stop] [--window] [NAGI_GREETER_X=value…]`: the same inside
  nested, full screen unless `--window` (keys then: `--on greeter-window`);
  log `$XDG_RUNTIME_DIR/nagi-dev/nested/greeter.log` (states and names, never an answer),
  memory `nested/greeter-state.json`. Running it again restarts it.
- Demo password `nagitest`; `nagifail` always fails (a plain refusal), `nagilocked` gets
  pam_faillock's lines. `NAGI_GREETER_CAPS=1`: Caps Lock on, without the key (demo only;
  `nested greeter NAGI_GREETER_CAPS=1`). Users are the fixture
  `default/greeter/demo/` (no real account on screen); sessions are the system's.
- `NAGI_GREETER_PASSWD`, `_SHELLS`, `_SESSIONS`, `_STATE`: other files, demo only.
  `NAGI_GREETER_WINDOWED=1`: `GreeterDemoWindow` (a FloatingWindow, the first screen) instead
  of the layers; `NAGI_GREETER_CONFIRM=reboot|poweroff`: the confirmation open at start.
  Both demo only, both for `greeter_check`. `NAGI_GREETER_LID=<file>`: the lid read from a file
  saying `open` / `closed` instead of `/proc`; `NAGI_GREETER_INTERNAL=<port>`: a port that
  counts as a built-in panel (nested: `WAYLAND-1`). Demo only (41b).
- Keys in nested: `nested type --on greeter` / `nested key --on greeter` only (`nested.md`).

## Under greetd

`sudo ./install/greeter.sh` (`nagi greeter install` prints it; `install.sh` runs it);
`--uninstall` puts everything back. It enables and starts nothing (`install.sh` enables greetd, and only after `greeter_check` passes on the copy); getty is untouched.

- Snapshot (`snapper -c root`) first; without one nothing changes (`--from-update`,
  `nagi-update` only, and `--from-install`: none, theirs is there). With greetd enabled
  (`display-manager.service` → `greetd.service`) the end only says: next login.
- The copy, root's, `/usr/local/share/nagi-greeter/`: `shell/` (only `greeter.qml`,
  `greeter/`, `Theme.qml`, `components/`, `icons/`, `fonts/`, `js/`), `themes/`, `branding/` (the emblem), `bin/`
  (`nagi`, `greeter-session`, `greeter-run`, `nagi-session`), `hyprland.lua`,
  `gpu.lua` (`hypr.md`, "Graphics card"), `machine.lua` (the monitors, and the keyboard: the session's; with none open, the user's `hypr.json`, the last
  installation's, the system's), `display.json` (41b: `{ "primary": … }`, the main display of whoever ran
  sudo, from their `settings.json`; `greeter_primary`), `appearance.json` (44f:
  `{ "appearance": { "theme": … } }`, their `appearance.theme` as written and nothing else, `{}`
  for none; `greeter_theme`), `default/wallpapers/greeter/` and its `LICENSE` (the Akane
  greeter's picture), `shell/wallpaper/js/` (a part inside a folder: `source.js` picks the
  picture's size), `VERSION` (the commit, `-dirty` when what was copied isn't it; then
  `files <hash>`). The list and the layout are `install/greeter-files.sh` (`greeter_copy`,
  `greeter_modes`; a new import of the greeter must be in `GREETER_SHELL_PARTS`). Rebuilt
  whole on every run; `install.sh` compares the hash only, so a commit that touches
  nothing copied changes nothing.
- **The copy must start on its own (40a2).** Nothing under `shell/greeter*`,
  `components/`, `js/` or `Theme.qml` may import or name what the copy doesn't carry:
  `qs.applets`, `qs.services`, `Settings`… (35a gave `PanelBody` an `import qs.applets`
  for its Settings link; the greeter's `GreeterConfirm` uses `PanelBody`; the next install,
  40a, fell back to tuigreet at boot). `PanelBody` now only emits `settingsLinkClicked`;
  `applets/PanelHost` runs it. `SurfaceBorder` reads `Settings` only where it exists.
- `greeter_check <copy> <repo>` (`install/greeter-files.sh`): every file `o+r`, every
  folder `o+x`, no link; then the copy's `greeter.qml` offscreen (`env -i`, no Wayland,
  Hyprland or session bus) with the pretend greetd, windowed (a `PanelWindow` doesn't
  even compile offscreen: `GreeterWindow` is only compiled, its one expected error dropped),
  the Restart confirmation open. It fails on any type unavailable / not a type, module not
  installed, unresolvable import, ReferenceError, TypeError, binding loop, or an exit.
  It waits 60 s at most for the screen, and ends before when it is up or the load ended with an error (52a: the
  scanner's warning comes before the errors that say why, seconds before on a busy machine).
  Run by `tests/greeter/start.test.mjs` (on a copy made by `greeter_copy`),
  `nagi-dev check`, and `nagi doctor` (against the installed copy, read only: `fail`
  when it doesn't start, saying whether it has the repo's files).
- `machine.lua`, written then: the keyboard (layout, variant, options, model; from a TTY
  the last installation's, else `/etc/vconsole.conf`) and **every known monitor**'s scale
  and transform, by `desc:` (else the port). Sources, the later wins: the last
  installation's `machine.lua`, the invoking user's hyprmoncfg profiles
  (`~/.config/hyprmoncfg/profiles/*.json`, read only; a disabled output first, then the
  enabled ones by `updated_at`), the running session.
- `/var/lib/nagi-greeter/` (`greeter`, 0711, by `tmpfiles.d`: others can't list it):
  `state.json`, `greeter.log` (the last run: Hyprland and the greeter; both 0600,
  `umask 077`), `last-boot.json` (0644: `{"result": "ok"|"fallback", "date", "attempt"}`,
  read by `nagi doctor`'s `greeter-boot`), and the run's `home/` and XDG folders:
  `greeter-session` exports `HOME`, `XDG_CONFIG_HOME`, `_CACHE_`, `_STATE_`, `_DATA_` there
  (the `greeter` user's home is `/`: dconf failed on `/.config/dconf`), and passes them to
  the user manager with `dbus-update-activation-environment --systemd` when there is a
  session bus (dconf-service is started by D-Bus, with the manager's environment).
- `/etc/greetd/config.toml` (the first one kept as `.nagi-bak`): `default_session` is
  `bin/greeter-session` as `greeter`. `/etc/pam.d/greetd`: the keyring lines (`install/pam.sh`).
- `greeter-session` runs `Hyprland -c hyprland.lua`; that runs `greeter-run` (the greeter
  once, its exit code, `hl.dsp.exit()`). Exit 0 (a launch): done. Otherwise again; after
  three failures, `tuigreet` with `uwsm start -e -D Hyprland hyprland.desktop`, else
  `agreety`. A Hyprland that hasn't started the greeter in 20 s is killed and counts. Not
  covered: a greeter that stays up but is unusable (Ctrl+Alt+F3).

- **No console text between compositors** (32d). greetd gives both sessions the VT as
  stdio. `greeter-session` blanks it, hides the cursor and sends its own output to the
  log (the cursor comes back for tuigreet / agreety). The greeter launches every session
  as `bin/nagi-session <Exec…>`: blank, then `exec systemd-cat -t nagi-session`, so
  `uwsm`'s lines go to `journalctl -t nagi-session`; no journal: the command, bare. The
  text-login fallback launches unwrapped.
- `--uninstall` warns, before restoring PAM, which backup it uses and that later changes
  to the file are lost.

Source files: `default/greeter/system/`. Tests: `tests/system/greeter-install.test.mjs`,
`tests/greeter/start.test.mjs` (the copy starts).

## The real backend without greetd

`node dev/greetd/fake-greetd.mjs <socket>` speaks greetd's IPC (password `nagitest`, logs
no answer). In nested, from an installed copy (`NAGI_ROOT=<tmp> install/greeter.sh`):
`nested run env GREETD_SOCK=<socket> quickshell -p <tmp>/usr/local/share/nagi-greeter/shell/greeter.qml`.
It reads the real `/etc/passwd`: no screenshot of it. Add `NAGI_GREETER=1` to read the copy's
`appearance.json` (else the nested config's `settings.json`). The whole wrapper works too
(`… <copy>/bin/greeter-session` with `NAGI_GREETER_STATE_DIR`): its Hyprland is a window
inside nested. Greetd itself gives the greeter `GREETD_SOCK`.

## Files

- `shell/greeter.qml`: the entry. In `shell/`, not in `shell/greeter/`: `import qs` is the
  entry's folder, so Theme, fonts and components are shared as they are.
- `shell/greeter/`: `Greeter` (singleton: data, state, effects), `DemoGreetd` / `RealGreetd`
  (backends: `send(request)`, signal `event(event)`), `GreeterWindow` (one layer per screen:
  only the shell around `GreeterScreen`, which has the background, emblem, form and demo
  band), `GreeterDemoWindow` (the demo windowed; `greeter.qml` loads either by name),
  `GreeterEmblem`, `GreeterView` (the form), `GreeterUsers`, `GreeterField`,
  `GreeterSession`, `GreeterSessionList`, `GreeterButton`, `GreeterConfirm`, `GreeterHover`
  (a click area behind a `PointerGate`), `GreeterRing`, `sessions.sh` (dumps the session
  files, honouring `TryExec`).
- `shell/greeter/js/`: `auth.js` (the conversation, a reducer), `demo.js` (pretend greetd),
  `data.js` (users, sessions, `Exec`, memory, greeting). Pure; `tests/greeter/`.

## The screen

- No greeting (32b, the user's call): the password field is centred on the screen's height.
- What a refusal says (`js/auth.js`): PAM's lines of that session as they came; else
  greetd's description; "Wrong password" only for a plain refusal (empty or `AUTH_ERR`).
  It stays until the next answer is sent. Words about a lock give the locked look.
- Keys: Tab / Shift+Tab people → password → session → actions. People: arrows; Enter goes to
  the password. Session: Enter, Space or arrows open the list (↑↓, Enter; Esc or Tab
  leaves). Esc: closes what is open, leaves a hung check, else clears the password.
- Several monitors (task 41b, `js/data.js` `formScreens`, from `greeter/screens.sh`: the lid
  line of `/proc/acpi/button/lid/*/state`, `hyprctl cursorpos -j`, `hyprctl monitors -j`; read
  at start, every `greeter.screensPoll` and when the screens change):
  - lid closed: the built-in panels (`eDP-*`, `LVDS-*`, `DSI-*`) are out while another
    screen is left. The greeter's Hyprland keeps the closed panel on (it has no lid rule),
    and the cursor is born on it: before 41b the form went there, out of sight;
  - then the main display when it is in (`display.json` beside the shell; `Monitors.primaryOf`
    on `hyprctl monitors -j` gives its screen, `primaryName`), else the cursor's screen when it
    is in, else the first left. Demo: `NAGI_GREETER_DISPLAY=<file>` instead. `nagi doctor`'s
    `greeter-display` warns when your choice changed since the install (no names in the line:
    they hold a serial); `nagi greeter install` copies it again;
  - doubt (the lid unreadable with a panel beside another screen; the cursor on a panel left
    out with several screens in): the form on all of them, the keyboard on one. A form
    without the keyboard shows its dots (`GreeterField.mirror`, `Greeter.typedDots`: a count,
    never the text). The others only the background and the emblem.
  - The lid or a monitor changing with the greeter on screen moves the form (a typed answer
    is lost: that screen's field is a new one).
- `greeter.qml` holds its window component in a property with a parent (41b): returned bare
  by `Qt.createComponent`, the JS garbage collector took it and the next screen plugged in
  crashed the greeter (SIGSEGV in `QQmlComponent::errorString`; before 41b, at about the third
  plug in nested).

## The theme (44f)

- The greeter never reads `settings.json`. `Theme.qml` knows it is the greeter by
  `NAGI_GREETER=1` (set by `greeter-run`) or `NAGI_GREETER_DEMO=1`, and then reads
  `appearance.json` beside the shell (the copy's); the demo reads `NAGI_GREETER_APPEARANCE`
  instead (none: Shizuka). The old id `nagi-dark` is Shizuka; a theme the copy doesn't carry:
  a warning ("appearance.json asks for theme …") and Shizuka. The log says
  `greeter: theme <id>`.
- **The clock** (49d) goes the same way: `clock.format` `12h` or `24h` beside the theme in `appearance.json`
  (`greeter_clock`); Automatic isn't written, and `Greeter.timeFormat` then follows the greeter's own
  `LC_TIME` / `LANG` by the shell's rule (`js/clock.js`). The log says `greeter: clock <4:45 in the afternoon>`;
  the doctor's `greeter-clock` warns when only that differs.
- `nagi greeter demo` writes your `appearance.theme` (and `clock.format`) to a file of its own and passes it (what a
  reinstall would show); `nested greeter` the nested config's. `NAGI_GREETER_APPEARANCE=<file>`
  given: that file.
- `install/greeter.sh` prints `theme: <id>`; the greeter's Hyprland background
  (`machine.lua`) is that theme's `color.bg`. `nagi theme set` says in one line that the
  login screen changes only on the next install; `nagi doctor`'s `greeter-theme` warns when the
  copy's theme differs from yours (or the copy has none: an older install) and gives
  `nagi greeter install`. Changing the theme later needs a reinstall, like the main display.
- `layout.greeter` akane (`tokens.md`): the picture behind on every screen instead of the
  emblem, 凪 top left, the time (`ValueText`) and date centred on top, the people, field and
  session centred inside the sun, "Keyboard BR" and Suspend / Restart / Shut down below. Same
  people, order, keys, actions and screen choice as plain.

## Rules

- **Nothing here reads `~/.config`**: never `Settings`, `DockConfig`, `Lock` or a service
  that reads them (`CapsLock` does: use `components/CapsLeds`). The theme is the copy's
  `appearance.json` (above).
- An answer goes from the hidden `TextInput` to the backend's `respond` and nowhere else.
- Restart and Shut down ask first; the actions are `nagi system …`. In the demo that
  command gets `NAGI_NESTED=1`, so it only says "skipped", even in the real session.

## `Quickshell.Services.Greetd` (0.3.2)

Singleton `Greetd`: `available` (constant: there is `GREETD_SOCK`), `state`
(`GreetdState.Inactive | Authenticating | ReadyToLaunch | Launching | Launched`), `user`.
Methods: `createSession(user)`, `respond(text)` (only after a message that requires it),
`cancelSession()`, `launch(command[, environment[, quit]])` (only in `ReadyToLaunch`;
without `quit` it quits). Signals: `authMessage(message, error, responseRequired,
echoResponse)`, `authFailure(message)`, `readyToLaunch()`, `launched()`, `error(error)`.

From its source (`src/services/greetd/connection.cpp`, tag v0.3.2):

- Info and error messages (`responseRequired` false) are acknowledged by Quickshell.
- After `authFailure` it cancels the session itself, after the signal returns.
- `cancelSession()` is `Inactive` at once; greetd's reply arrives later and nothing pairs
  it with a request. A session opened at once would take that `success` as its own
  (`ReadyToLaunch` without a password; greetd would still refuse the launch). Hence
  `greeter.settle` in `RealGreetd`. Seen with the pretend greetd (32c): the late reply
  arrives, then the new session asks again. Untested against a real greetd.
- A late `success` while `Inactive` logs a critical "unexpected greetd response": harmless.
- Its debug lines log each request, the answer as `<CENSORED>` (seen in 32c).
