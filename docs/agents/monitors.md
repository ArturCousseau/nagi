**Read when** the task touches monitors: `nagi monitor`, `shell/js/monitors.js`, hyprmoncfg, display profiles, the Displays page (27d).

# Monitors

**Hard rule:** monitor changes are never applied outside nested (`safety.md`).

## hyprmoncfg does the work

Nagi has no monitor code of its own that applies or persists: `hyprmoncfgd` (AUR
`hyprmoncfg-bin`, 1.28.0; `hyprmoncfgd.service`) does. It works with Hyprland's Lua config:
it writes `~/.config/hypr/hyprmoncfg-monitors.lua` (`hl.monitor` calls), keeps a line at the
end of the root config that loads it, reloads, and switches profiles on hotplug and lid.
Profiles: `~/.config/hyprmoncfg/profiles/<name>.json` (the source; `.conf` / `.lua` are
exports). The `.lua` it writes (profiles' and `hyprmoncfg-monitors.lua`) carry the daemon's
own blocks for Omarchy ("-- Omarchy leaves GDK_SCALE to this file.", the scale keys, the
mirror toggle), each behind `if type(o) == "table"`: inert here (Nagi has no `o`), and
written by `hyprmoncfgd` (1.30.1, in its binary), not by Nagi; a rewrite would be undone at
the next apply. Nagi never edits those files: it talks to the daemon's socket
(`$XDG_RUNTIME_DIR/hyprmoncfgd.sock`, one JSON object per line, `protocol_version` 1;
hyprmoncfg.dev/ipc): `status`, `editor_state`, `preview`, `commit`, `revert`, `save`,
`delete`. No daemon: changes and profiles fail with the reason; `list` still works.

| File | What |
|---|---|
| `shell/js/monitors.js` | identity, mode / scale / position checks, layout, profiles by model + serial, guards (pure, `tests/monitors/`) |
| `bin/nagi-monitor.mjs` | the socket client behind `nagi monitor` (needs node) |

## Commands

- `nagi monitor list [--json]`: from `hyprctl monitors all`: `port`, `key`, `make`, `model`,
  `serial`, `description`, `active`, `focused`, `mode`, `width`, `height`, `refresh`, `x`,
  `y`, `scale`, `transform`, `modes`, `scales` (the daemon's; empty without it).
- `nagi monitor status [--json]`: `{ active, recommended, override, pending }`; `pending`:
  `null` or `{ id, profile, deadline, secondsLeft, saves }`.
- `nagi monitor apply <port|key> [--mode WxH[@R]] [--position XxY] [--scale S]
  [--transform 0-7] [--on|--off]`, or one JSON argument `{ "outputs": [{ "monitor", "mode",
  "x", "y", "scale", "transform", "enabled" }] }`: checked, then previewed.
- `nagi monitor keep` / `revert`: keep the pending change / put the old layout back now.
- `nagi monitor profile list [--json] | save <name> | apply <name> | delete <name>`.
- `nagi monitor scale-changed`, `nagi monitor focus <name>`: as before.
- `nagi monitor identify`: each monitor shows its number (the order of `list`, as on the
  Displays page) and port for 2 s (`shell/osd/Identify*.qml`, IPC `monitorIdentify`). Only
  draws: allowed everywhere.

## Revert

Every `apply` and `profile apply` is the daemon's preview, always 15 s
(`PREVIEW_SECONDS`): the daemon reverts by itself, also when the command, the shell or the
window that asked is gone. One at a time: a second change, `save` or `delete` is refused.

- Kept `apply`: committed **and saved** into the profile of exactly these monitors (the
  active one, else the recommended, else the first by name; none: a new
  `nagi <keys>-<hash>`), so the daemon doesn't undo it at the next hotplug. The saved
  profile's workspace plan and `exec` stay.
- Kept `profile apply`: committed, nothing saved; it stays until the monitors change.
- **Backup** (27d): before a kept `apply` writes into a profile that exists,
  `bin/nagi-monitor.mjs` copies its file to `<profiles>/../nagi-backup/<name>.<YYYY-MM-DD>.json`
  (real: `~/.config/hyprmoncfg/nagi-backup/`): one per profile and day, the first of the day
  (the state before that day's changes). After each backup, the folder's
  `<name>.<YYYY-MM-DD>.json` files older than 14 days are deleted, except the newest of each
  profile (`staleBackups` in `shell/js/monitors.js`); any other file there, and anything
  outside it, is left alone. Restore: stop nothing, copy it back over
  `profiles/<name>.json`, then `nagi monitor profile apply <name>` (or wait for the daemon's
  next switch). `<profiles>` is `NAGI_MONITOR_PROFILES` (nested: the test daemon's,
  `$XDG_RUNTIME_DIR/nagi-dev/nested/monitord/config/profiles`), else
  `${XDG_CONFIG_HOME:-~/.config}/hyprmoncfg/profiles`.
- After a scale change, `apply`, `revert` and the automatic revert call `nagi monitor
  scale-changed` (the last from a detached `_settle` process).
- **For the Displays page (27d)** "Keep these settings?": read `nagi monitor status --json`
  once a second while it shows (`pending.secondsLeft`; `pending: null`: over). No state file:
  the daemon holds it, also for previews started by hyprmoncfg's own editor.

## The Displays page

`shell/settings/DisplaysView.qml` (`view: "displays"`, task 27d; canvas "Configurações —
telas"), with `DisplaysArrangement`, `DisplayRow`, `KeepCard`; the rules are the pure ones of
`shell/js/monitors.js` ("the Displays page" part, `tests/monitors/displays.test.mjs`).

- **Reads** `nagi monitor list --json` and `status --json`, again on
  Hyprland's `monitoradded*` / `monitorremoved*` / `configreloaded` (the daemon reloads on
  every apply, revert and profile switch).
- **Draft**: every change (drag, resolution, refresh rate, scale, rotation, on/off) stays in
  the page until Apply. A drag snaps to the nearest free edge of another monitor that is on
  (`snapPosition`: no overlap, no monitor left apart, ends and centre within
  `displays.snap`); a change of size moves the monitors past its right and bottom edges
  (`changeOutput`, as `apply` does); a monitor turned on goes right of the group. Undo puts
  the live layout back. A layout that fails the checks shows why (`warning`), Apply off.
  A new read keeps the draft only when it holds changes for the same monitors.
- **Apply**: one `nagi monitor apply '<json>'` with every monitor (`applyJson`: the mode only
  when it changes, a monitor that is off only `enabled: false`).
- **Keep these settings?** (`KeepCard`): while `status.pending` is set, also for a preview
  started elsewhere. Keep → `nagi monitor keep`, Revert or Esc → `nagi monitor revert`, the end
  of the 15 s → the daemon. Closing the window changes nothing: the daemon reverts.
- **Order** (46b): the arrangement; the selected monitor's title with who made it under it
  (`displayMake`, never the serial) and its rows; Identify / Undo / Apply.
  Monitors in the arrangement take Tab (Space / Enter pick).
- **Profiles** aren't on the page (47a): the daemon switches them by itself, a kept Apply is saved into
  the current one, and by hand it is `nagi monitor profile …`.
- **Identify**: `nagi monitor identify`. Numbers: list order, the same as the overlay's.
- **Outside nested** Apply and Keep need `NAGI_MONITOR_REAL=1`
  in the shell's environment (they then pass `--real`). `nagi-shell.service` sets it; a shell
  started without it only reads (a line says so, those controls are off). Revert and Identify
  always work.

## Checks

The daemon accepts modes that don't exist and a layout with every monitor off: Nagi's
checks are what stops them.

- Mode: one the monitor lists (refresh within 0.5 Hz; none given: the highest).
- Scale: 0.5–4, dividing the mode into whole logical pixels.
- Position: whole numbers within ±100000.
- Layout (logical rectangles, sideways for transform 1/3/5/7): at least one monitor on, no
  overlap, every one touching the group along an edge (a corner doesn't count).
- A change of size without a new position moves the monitors past that one's right and
  bottom edges by the difference.
- A monitor's identity is `make|model|serial` (empty parts out; headless: the port), as
  hyprmoncfg's key. Which profile applies on hotplug is the daemon's choice (its scoring).

## Guards

- Outside nested (`NAGI_NESTED` not 1): `apply`, `keep`, `profile apply|save|delete` need
  `--real`. `list`, `status`, `profile list` and `revert` don't.
- Nested: the socket must be `NAGI_MONITOR_SOCKET` and not the real one, and the daemon must
  see only `WAYLAND-*` / `HEADLESS-*` / `FALLBACK`, else refused.

## Each workspace's monitor (task 47c)

`nagi workspace monitor [<id> [main|second|<port>]] [--json]` and Settings › Workspaces ›
Monitors. The page lists only the monitors that are on, and each line shows the one its
workspace goes to **now** (`port` in `--json`, `Monitors.workspacePort`, the same choice as
`targets()` in `displays.lua`): with the chosen one gone, the one standing in for it; no "main",
"second" or "Not connected" there (the user's decision). A pick is kept in
`displays.workspaceMonitors` by make, model and serial (its description; a headless output: the
port). The serial is never printed, nor in `--json`. Without a pick:
`displays.primaryWorkspaces` (repo default 1–5) are "main", the rest "second" (the
first lit monitor that isn't the main one). The CLI also takes those two words, to go back to
them; what a workspace would be anyway isn't written.

The workspaces are 1–10 until one is added or removed (`workspaces.ids`, `settings.md`). A removed
one has no rule: `nagi_display.removed` makes it not persistent, whatever a plan says, so it goes
when it is empty; opened again, it opens where the person is.

It is the same path as the main display's: `settings.lua` gets `nagi_display.second` and
`.monitors` and one persistent rule per main or fixed workspace; `displays.lua` keeps each on
its monitor. The second monitor's rules are made by `displays.lua` (only it knows which one
that is), not persistent: the bar and overview don't fill with empty ones. A second monitor
that arrives showing an empty workspace nobody gave it shows the first of its own. A monitor
off, unplugged or behind a closed lid, or no second one: the main display's place (no main
display: the lowest lit monitor), the choice kept; back when it returns, with its windows.
Without a main display, "main" and "second" do nothing. The focus and the workspace you are on
are noted when a monitor change starts and restored after it. A move by hand stays until the
next monitor event. A hyprmoncfg profile with a workspace plan contends for the same
workspaces (below); Nagi's choice wins.

## The main display (task 41b)

Hyprland has none: this is Nagi's. `nagi display primary [<port|key>|--clear] [--json]` and
Settings › Displays › "Main display" (one switch per monitor, one on; set at once, not part of
the draft) write `displays.primary` to the user's `settings.json` (`settings.md`): the
monitor's Hyprland description (`desc:<make model serial>`, `primarySelector`), never its port
(a headless output, which has none: the port). `--json` shows `{ primary: { port, make, model,
active } | null, workspaces }`, never the serial.

It decides four things; the OSD, the launcher, dialogs and notifications keep the old rule.

- **The main workspaces** (`displays.primaryWorkspaces`, repo default 1–5). `settings.lua`
  (`displayRules`) gets one persistent `hl.workspace_rule` per main workspace on the main
  display. Rules for the same workspace merge, the last one loaded winning field by field
  (checked on 0.57.2), and `settings.lua` loads last: over `hyprmoncfg-monitors.lua`'s plan and
  `user.lua`'s. `default/hypr/displays.lua` moves them (with their windows, the focus put back:
  the workspace you are on doesn't change) at start, on reload, a monitor added or removed:
  to the main display when it is on and not a closed built-in panel, else to the next monitor
  on (lowest id), without forgetting the choice; back when it returns.
- **The first focus at login**: `hyprland.start` focuses the main display.
- **The dock**, unless `dock.json` names a connected monitor (47a): `services/MainDisplay.qml`
  (`mainPort`, the same choice as `displays.lua`, live).
- **The greeter's form** (`greeter.md`): `install/greeter.sh` copies the choice to the copy's
  `display.json`; `nagi doctor` (`greeter-display`) says when it changed since.

hyprmoncfgd, after applying a profile with a workspace plan, also moves workspaces by that plan
(`hl.dsp.workspace.move`, seen in its binary). For 8 s after a reload or a monitor event
(`SETTLE`, `os.time`) `displays.lua` moves a workspace that left back; a move by hand later
stays. Its include line comes after Nagi's, so its rules would win over `settings.lua`'s:
`displays.lua` makes the rules again at run time, after it. Turn the plan off for the main workspaces anyway (hyprmoncfg's editor), so the two never
race. The lid: `/proc/acpi/button/lid/*/state`; in nested, `NAGI_LID_FILE` (a file saying open
/ closed) and `NAGI_INTERNAL` (a port that counts as a built-in panel), passed to `nested start`.

## Testing (nested only)

`dev/bin/nagi-dev nested monitord start|stop|status|log` runs a second `hyprmoncfgd` that
can see only the nested Hyprland (own `XDG_RUNTIME_DIR` = `$XDG_RUNTIME_DIR/ngm`, short
because of the socket path limit; own HOME, profiles, rules and D-Bus). The nested shell and
`nested run` get `NAGI_MONITOR_PROFILES` = its profiles folder (backups, the page's watch). Extra monitors:
`nested run hyprctl output create headless`, `… output remove HEADLESS-2`. `nested stop`
ends it. A headless output lists one mode (1920x1080@60): to test a mode change, set it to
another one with `hyprctl eval 'hl.monitor(…)'` before starting the daemon.

While a nested Hyprland runs, the **real** `hyprmoncfgd` logs "multiple Hyprland instances
found" and doesn't switch profiles.
