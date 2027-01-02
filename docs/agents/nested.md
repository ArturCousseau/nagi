**Read when** you test in the nested Hyprland (`nagi-dev nested …`): lock, idle, notifications, screenshots, synthetic input.

# Nested Hyprland

A Hyprland in a window of the real session (`dev/nested/hyprland.lua`), inside
`dbus-run-session`: its own session bus, so its Nagi shell can own
`org.freedesktop.Notifications`. System bus (UPower, NetworkManager, BlueZ), PipeWire and the
systemd user manager are the real ones.

- **From a git worktree** (where `shell/` work happens, `safety.md`): run that worktree's
  `dev/bin/nagi-dev`. It takes the checkout it is in (`NAGI_DEV_PATH` overrides) and sets
  `NAGI_PATH` to it, so the shell and `nagi` inside are the worktree's. Run its tests with
  `env -u NAGI_PATH node --test tests/` (the session's `NAGI_PATH` is the main repo).
- **Its own XDG folders, always** (49d): `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME` and
  `XDG_CACHE_HOME` are `nested/xdg/{config,data,state,cache}` for Hyprland, its shell, what the private
  bus starts and every `nested run`, with `--fake-system` or without: shortcuts, dconf, the keyring and app
  configs written inside never reach the user's (48b nearly replaced a real shortcut). They start with only
  Nagi's own GTK and Qt files (`default/gtk-*`, `qt6ct`); the user's icon themes come in for reading, through
  `nested/host-data` in `XDG_DATA_DIRS`; their apps and web apps don't. The test terminals run bash, not the
  user's shell (its plugins would download into the empty cache). `HOME` stays the real one: a program
  that ignores XDG still writes there. `tests/nested/isolation.test.mjs`.
- **Lock, idle and notifications are tested only in nested**, never in the real session.
- What the private bus **activates** (portals) gets the nested display: `dev/nested/hyprland.lua`
  runs `dbus-update-activation-environment` first. Without it the bus kept the outer
  `WAYLAND_DISPLAY` and a folder picker opened on the real session (38a). Don't screenshot a
  file chooser: it lists real folders.
- The **document portal** mounts `$XDG_RUNTIME_DIR/doc`: the private bus starts it with a
  runtime dir of its own (`nested/portal-run/`, a service file in `nested/bus-data/`), never
  the real one, which it would take over and leave dead. A portal test on its
  own bus also needs its **own `XDG_RUNTIME_DIR` and `HOME`**. No `pkexec` in nested: the
  logind session is the real one, so its polkit agent would show the dialog on the real
  screen.
- `nested start --base` (task 28): the nested Hyprland loads `default/hypr/hyprland.lua`
  whole (`hypr.md`), with only the dev's own on top: the click / shot output, `NAGI_NESTED=1`,
  `SUPER + R`, a terminal at start. `settings.lua` comes from the nested config folder,
  `user.lua` and `hyprmoncfg-monitors.lua` from `nested/hypr-user/` (never `~/.config/hypr`).
  The layout is the base's `us`, not the outer one. Without `--base`: as below.
- `NAGI_FIXED_TIME=2026-12-16T19:37:00 nested shell-restart …` (44d): the bar's, the calendar's and the lock
  screen's clocks show that time (only with `NAGI_NESTED=1`); `tests/visual/shots.sh` does it, so
  `compare.sh` needs no clock masks.
- **The nested shell's audio is the REAL PipeWire** (44e): Quickshell Pipewire connects to the
  user's PipeWire socket, so the bar's volume, the audio panel and the OSD show (and a scroll on
  them would change) the real volume; the fake system fakes only the CLI tools (`wpctl`, `pactl`).
  `shots.sh` starts a PipeWire of its own (one null sink, "Test Speakers") and restarts the shell
  with `PIPEWIRE_REMOTE` on it (`nested shell-restart` accepts that variable). Before 44e two runs
  differed in the bar's volume text and an OSD popping up whenever the real volume moved.
- **Quickshell doesn't reconnect to PipeWire with `PIPEWIRE_REMOTE` set** (issue #9), and nested sets it: after the
  test PipeWire ends, the volume stays hidden until a shell restart. Not so in the real session. To test the way back,
  `nested shell-restart PIPEWIRE_REMOTE=` (empty; `PIPEWIRE_RUNTIME_DIR` still points at the test one: check it first).
- `shots.sh` refuses when the nested session shows two bars (44e: a `nested start` right before leaves its shell starting after the script's restart, and a `shell-restart` from another checkout's `nagi-dev` leaves this one's shell running: two shells in every shot). Wait ~15 s after `nested start`; compare against another checkout in a fresh nested of its own.
- `tests/visual/compare.sh --switch <dir>` (44e): a run started in Shizuka against one started in
  Akane that switches live (`nagi theme set`, twice, with a toast and an OSD open) back to Shizuka.
- `dev/bin/nagi-dev nested start [--base] [--idle] [--fake-system] | stop | status [--json] | log [shell|hypr]`
- `NAGI_LID_FILE=<file> NAGI_INTERNAL=<port> nested start …` (41b): the main display's lid
  (`default/hypr/displays.lua`): a file saying open / closed, and a port that counts as the
  built-in panel (e.g. a `hyprctl output create headless`). Only with `NAGI_NESTED=1`.
- `nested start --fake-system` (27e-a): `tests/fake-bin` first in `PATH` of the nested
  Hyprland, its shell and every `nested run` (nmcli, bluetoothctl, wpctl, pactl,
  powerprofilesctl, upower, timedatectl, xdg-mime… answer from
  `$XDG_RUNTIME_DIR/nagi-dev/nested/fake-system/state.json`, `calls.log` beside it), and
  `NAGI_APP_DIRS` = `tests/fake-apps`. The extra applets get made-up local files
  (`tests/fake-home.mjs` → `nested/fake-home`: `NAGI_CLAUDE_DIR`, `NAGI_CODEX_DIR`,
  `NAGI_LOCALSEND_DIR`, `NAGI_PROC_DIR`). A flag file keeps it for `nested run` and
  `shell-restart` until `nested stop`. See `system.md`.
  44f: also a **test PipeWire** (`dev/nested/test-pipewire.sh`, the one `tests/visual/shots.sh`
  uses): one null sink, "Test Speakers", in `nested/pipewire/`; the nested Hyprland, its shell
  and `nested run` get `PIPEWIRE_REMOTE` / `PIPEWIRE_RUNTIME_DIR` there, so scrolling the volume
  in nested never moves the real audio (the shell's audio service is Quickshell's, not `wpctl`).
  `nested start` refuses when it holds another sink; `nested stop` ends it.
  `tests/nested/test-pipewire.test.mjs` fails if the nested env could reach the user's.
- `nested polkit [one|two|cancel|caps|long]`: the polkit window with the pretend polkit
  (`polkit.md`).
- `nested greeter [stop] [--window]`: the greeter's demo over the nested desktop, or in a window (`greeter.md`).
- `nested type` / `nested key`: synthetic keys, checked (below). `key` (wtype) has a keymap of
  its own, so it does **not** trigger Hyprland binds as typed (SUPER+Tab opened the power menu,
  46c): to test a bind, `nested press +super tab -super` (real key events).
- `nested monitord start | stop | status | log`: a test hyprmoncfgd (`monitors.md`). The
  nested Hyprland's root config is a generated wrapper of `dev/nested/hyprland.lua`.
- Test config (task 18b): `nested start` writes `$XDG_RUNTIME_DIR/nagi-dev/nested/config/dock.json`
  (pinned: foot and Ghostty; folders: `nested/files` and the trash) and gives the shell, and
  every `nested run`, `NAGI_CONFIG_DIR` = that folder and `NAGI_TRASH_DIR` =
  `nested/trash`, `NAGI_DOWNLOADS_DIR` = `nested/downloads` (empty): no browser, editor or real profile in the dock, the real trash never
  listed. Launch test terminals with `nested run foot -T <name> …`.
- `nested start` puts the window on an **empty outer workspace**, fullscreen, and leaves the
  outer view where it was (a runtime window rule for class `aquamarine`, dropped right after;
  no outer window moves). The view may flash to that workspace for ~0.2 s. It
  prints the workspace. Rendering and `nested shot` work while it's hidden.
- `dev/bin/nagi-dev nested run <cmd…>`: the command gets the nested `WAYLAND_DISPLAY`,
  `HYPRLAND_INSTANCE_SIGNATURE`, `DBUS_SESSION_BUS_ADDRESS`, `NAGI_NESTED=1` and `bin/` in
  `PATH`, plus `NAGI_CONFIG_DIR`, `NAGI_TRASH_DIR` and `NAGI_DOWNLOADS_DIR` set to the nested test ones
  (below). Use it for everything aimed at the nested session (`nested run nagi panel open
  audio`, `nested run notify-send x`, `nested run hyprctl clients`); without it, commands hit
  the real session.
- **Two output modes**, both 1280x720 logical like the real screen:
  `dev/bin/nagi-dev nested mode [click|shot]` switches live (no argument: prints it;
  `nested status` shows it too).
  - `click` (the default after `nested start`): 1280x720 at scale 1. The pointer is exact;
    use it for anything by hand with the mouse. The outer session scales it up 1.5x, so it
    looks soft, and the shell sees scale 1: Departure Mono is 11 px instead of 14.67
    (`size.monoTarget`), so the OSD's block meter is narrower. Everything else keeps its
    logical size and place (bar, dock, OSD card, panels, dock menu and tooltip: measured).
  - `shot`: 1920x1080 at scale 1.5, the real screen's pixels (crisp, the same as outside).
    The pointer lands at 2/3 of where it is (aquamarine 0.15.1 divides the outer pointer
    position by the buffer size, not the window's): don't use the mouse in it.
  - The mode lives in `$XDG_RUNTIME_DIR/nagi-dev/nested/output-mode`; the config's timer
    keeps it (and a reload inside reads it).
- `dev/bin/nagi-dev nested shot <file.png> [-g "X,Y WxH"]`: grim on the nested output
  in shot mode (`-g` in nested logical coordinates). From click it switches to shot, waits
  0.5 s for the shell to redraw at the new scale (`NAGI_NESTED_SHOT_SETTLE`), takes the shot
  and goes back to click; a hover or open menu survives the round trip (no pointer motion).
  It waits for the output to be at 1920x1080 @1.5 first: in shot mode every outer configure
  (its workspace shown or hidden, focus) sets it to the window's size, and the config's
  timer puts it back within 250 ms with `force_renderer_reload` (`hl.monitor()` alone only
  applies on the next frame, and a hidden window gets none). In click mode the
  configures ask for the size it already has: nothing drops. After 1.5 s it fails with
  the mode it saw, no shot. Frames while hidden come from a second runtime rule,
  `nagi-dev-nested-render` (`render_unfocused` for class `aquamarine`), on from `nested start`
  to `nested stop`; without it grim waits forever on a hidden window. An outer reload drops
  it; `nested shot` puts it back when grim waits more than 0.3 s. The "Invalid scale" notices of those moments are turned off in
  the config (`misc.disable_scale_notification`).
- A switch click ↔ shot calls `nagi monitor scale-changed`, so the shell's bar and dock map
  again at the new scale (`ScaleFix`): crisp without a shell restart. `nested
  shot` waits `NAGI_NESTED_SHOT_SETTLE` (0.8 s) for it.
- Animations (task 21): on by default; the nested config loads `default/hypr/animations.lua`
  (curves, windows, fade, workspaces, the special workspace, the shell's layers
  fading in and out, the `nagi-minimizing` rule). `NAGI_NESTED_ANIMATIONS=0 nagi-dev nested
  start`: off. `nested shot` turns them off for the capture and back after (EXIT trap; the
  old value in a Lua global of the nested Hyprland). The click / shot modes and the 12c
  timer don't depend on them.
- Idle starts **inhibited** (task 25b): `nested start` writes `on` to
  `$XDG_RUNTIME_DIR/nagi-dev/nested/idle-inhibit`, the shell inside gets it as
  `NAGI_IDLE_INHIBIT_FILE`, reads it when it starts and writes it on every `nagi idle
  inhibit`, so the state survives `shell-restart`, `SUPER + R` and live reloads. `nested
  status` shows it (`idleInhibit` in `--json`). To test idle or the lock stage: `nested run
  nagi idle inhibit off` (kept until `on` or `nested stop`), or start with `nested start
  --idle` (off from the start). With it off, idle locks after `idle.ac.lock` (300 s); never
  type a password into its lock.
- `NAGI_NESTED_DEBUG=1 dev/bin/nagi-dev nested start`: Hyprland's own debug lines in the
  nested log (monitor rules, configures); off by default.
- `dev/bin/nagi-dev nested pointer move|click|drag …`: a virtual pointer inside (below).
- `dev/bin/nagi-dev nested shell-restart [NAGI_X=value…]`: restarts only the shell inside (also
  `SUPER + R` inside). Not `nagi shell restart`: that is the session's shell outside. The
  Right after `nested start`, wait for the shell to answer first (a restart can race the
  autostart and leave two shells). Variables go into the shell's environment until the next restart, e.g.
  `NAGI_CONFIG_DIR=<dir>` for a test `settings.json` with short idle times, or `HOME` and
  `XDG_{CONFIG,DATA,STATE,CACHE}_HOME` for the Settings page's theme actions (`theme.md`) (never edit
  `~/.config/nagi` for a test).
- `dev/bin/nagi-dev nested logind-test on|off|emit <lock|unlock|sleep|resume>`: a fake login1
  (`dev/logind/fake-login1`, Python + GObject) on the nested session's private bus, and the
  shell restarted with `NAGI_LOGIND_BUS=session` (honoured only with `NAGI_NESTED=1`), so
  Lock / Unlock / PrepareForSleep are tested without touching the real session. The sleep
  inhibitor stays the real one. `off` (or any shell restart, or `nested stop`) ends it.
- Idle tests: activity from inside is `nested key shift` (a bare Shift).
  A cursor moved with `hl.dsp.cursor.move` is **not** activity for ext-idle-notify.
- With `NAGI_NESTED=1`, `nagi system suspend|reboot|poweroff` only print
  "nested: skipped …"; `logout` ends only the nested Hyprland; `lock` really locks the nested
  session (only it: the outer `LockedHint` stays `no`). Locked and stuck: `nested stop`. Wi-Fi, Bluetooth, volume and
  brightness act on the real machine.
- Keys: the outer session keeps the combos it binds, and Nagi's base takes most of them.
  Inside: `SUPER + RETURN` terminal, `SUPER + Q` close, `SUPER + R` restart shell; for the
  rest, `nested run nagi …`.
- Media keys are bound inside too, but the outer session takes them. `nagi audio …` and
  `nagi brightness …` inside act on the real volume and backlight (use `--fake-system`).
- **Synthetic keys: only `nested type` and `nested key`** (32c; `safety.md`):
  - `dev/bin/nagi-dev nested type [--on <target>] <text>`: one line, no newline;
  - `… nested key [--on <target>] <combo>…`: `Tab`, `shift+Tab`, `ctrl+a`, `Return`,
    `Escape`, `shift` alone; each combo is checked and sent on its own.
  - `<target>`, where the focus must be: `terminal` (default: the focused window is a foot
    or ghostty of the nested display, nothing but the bar, dock, wallpaper, toasts, OSD,
    identify or dim layers mapped, not locked) · `greeter` (the `nagi-greeter` layer is
    there, over a test terminal or no window) · `greeter-window` (the focused window is the
    nested greeter demo's, `nested greeter --window`) · `layer:<namespace>` (the same, e.g.
    `layer:nagi-menu`; only that the layer is mapped: a layer with keyboard on demand, the
    polkit window set aside, may not have the keys, so check where they went) · `lock`
    (the nested session is locked; text and Return only with
    `nested pam-test` or the lock demo, never the real PAM).
  - Start a test terminal first (`nested run foot -T <name>`, or the one nested starts).
  - They need `wtype` (a dev tool, installed by hand, not in `packages.txt`). `wtype` can't
    test keybinds: it sends a modifier as a bare "modifiers" event, never as a key.
  - `--on settings` (46a): the nested shell's settings window, focused, with no keyboard layer over it.
  - `… nested press [--on terminal|layer:<ns>] <step>…` (task 41b, `dev/nested/vkeyboard.py`):
    real key presses and releases through `zwp_virtual_keyboard_v1`, with the keymap
    `xkbcli compile-keymap` makes (`NAGI_VKB_XKB`, default `--layout us`), so Hyprland's binds
    fire. Steps: `+alt` / `-alt` (hold, let go), `tab` (a tap), `sleep:<ms>`; keys alt, shift,
    ctrl, super, tab, grave, return, escape, backspace, space, minus, equal, the arrows, the digits, rsuper, ralt, f9 and the letters a d q s v x y z (a bind's or a hotkey's key; no text). `NAGI_VKB_TIMES=1` prints when each was sent, `NAGI_VKB_PAUSE` the ms between two steps. Checked as `nested key`, once before
    the sequence. Used by `tests/nested/` (opt-in, `NAGI_TEST_NESTED=1`). It does type into the lock
    screen.
- Crashes (task 24d): every Quickshell started in nested (the autostart, `shell-restart`,
  `nested run`) has `QS_DISABLE_CRASH_HANDLER=1`: no crash report window inside (it took the
  focus and joined alt-tab and the overview) and no relaunch. A shell that dies stays dead:
  `nested status`, then `nested shell-restart`. The crash itself is in `coredumpctl` (a shell
  started by `shell-restart` also leaves "Segmentation fault" in `nested log shell`).
  Crash on exit (task 25): `quickshell kill` (IPC) during a live reload, i.e. right after a
  QML file is saved, makes Quickshell 0.3.2 close the Wayland connection before destroying
  the QML objects; `IdleMonitor` and `WlSessionLock` then segfault. `shell-restart` sends
  TERM instead (no teardown, like the unit's `systemctl --user stop`): 7/11 → 0/11.
  **Rule: a restart of the shell ends it with TERM, never `quickshell kill` / `qs kill`**,
  in any script (`nagi-dev`, a future `nagi shell restart`, a test).
- Pointer motion (task 24d): a cursor warped with `hyprctl` (inside or outside) sends no
  motion to the surface under it; only a surface mapping under the cursor sees it. Hover,
  click and drag tests use the virtual pointer (task 25):
  - `dev/bin/nagi-dev nested pointer move <x> <y>`: absolute motion (hover);
  - `… pointer nudge <dx> <dy>`: relative motion from where the cursor is, a warp included: the mouse
    moved by a hand, which `follow_mouse` answers to (58b);
  - `… pointer click <x> <y> [left|right|middle]`: motion, then press and release;
  - `… pointer dblclick <x> <y> [ms]`: two left clicks, 100 ms apart or `ms` (26c, 58b);
  - `… pointer drag <x1> <y1> <x2> <y2> [steps]`: left press at 1, `steps` motions (20)
    to 2, release (DragHandler / drag to the overview strip);
  - `… pointer scroll <x> <y> up|down [clicks]`: motion, then wheel notches (task 27d: a
    page taller than the settings window).
  x, y are nested logical coordinates (1280x720 in both modes; a `nested shot` pixel / 1.5).
  After a `nested shot` (the round trip to shot mode and back) the first click can be lost:
  send a `pointer move` first (task 27e-b).
  With more than one output (headless ones for monitor tests) the pointer spans the whole
  layout: pass `x × 1280 / layoutWidth`, `y × 720 / layoutHeight` (the layout's logical
  extent from `nested run hyprctl monitors -j`; it changes with every applied layout).
  `dev/nested/vpointer.py` speaks `zwlr_virtual_pointer_v1` to the nested socket only:
  `nested pointer` refuses unless the display is the socket of the Hyprland that is a child
  of our `dbus-run-session`, and the script refuses without `NAGI_NESTED=1`. The real
  cursor, focus and workspace never move (`safety.md`). A hover gate (`PointerGate`) needs
  motion: two `move`s a few px apart. Check `nagi lock status --json` first: the lock
  covers everything.
- State only in `$XDG_RUNTIME_DIR/nagi-dev/nested/` (the shell's `NAGI_STATE_DIR` is its
  `state/`: kept across `nested shell-restart`); `nested stop` leaves nothing behind.
