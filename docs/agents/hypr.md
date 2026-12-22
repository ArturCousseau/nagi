**Read when** the task touches `default/hypr/`, a keybind, `nagi keys`, `nagi launch` /
`nagi media`, how the session's Hyprland config is loaded, or `nested start --base`.

# Hyprland base config

`default/hypr/`: the whole config of a Nagi session, plain `hl.*` calls, one subject per
file. This is what the real session loads; changes are tested first with
`Hyprland --verify-config` and in nested `--base`.

## Loading

The user's main config (`~/.config/hypr/hyprland.lua`, written by `install.sh`, `install.md`) is
one line: `dofile("<repo>/default/hypr/hyprland.lua")`, by full path. **A file, not a
symlink**: the entry point finds the repo from the path it was loaded by, and hyprmoncfgd
adds its include line to the main config, which must never be a file of the repo.

Order:

1. `env`, `monitors`, `displays`, `input`, `look`, `animations`, `windows`, `bindings`, `autostart`
2. `~/.config/hypr/user.lua` (personal), if there: what the Settings pages don't cover
   (binds, rules)
3. `<config>/hypr/launcher.lua` (`nagi launcher shortcuts apply`, launcher-extensions.md), if there
4. `<config>/hypr/settings.lua` (`nagi settings`), if there: **last, the pages always win**

2, 3 and 4 run under `pcall`: an error prints a line, shows a Hyprland notification and stops
only the rest of that file. `<config>` is `$NAGI_CONFIG_DIR`, else `~/.config/nagi`.
`$NAGI_HYPR_USER_DIR` replaces `~/.config/hypr` (for `user.lua` and
`hyprmoncfg-monitors.lua`): tests only.

**Rule: the repo never edits `~/.config/hypr/user.lua`.** `install.sh` copies
`user-template.lua` there only when there is none.

## What goes where

| File | What |
|---|---|
| `hyprland.lua` | entry point: finds the repo (global `nagi_path`), the load order |
| `env.lua` | session variables: `NAGI_PATH`, `NAGI_HYPR=1`, `bin/` in `PATH`, `default/share` in `XDG_DATA_DIRS`, cursor, Wayland for Qt / GTK / SDL / Mozilla / Electron; XWayland unscaled |
| `monitors.lua` | any screen preferred / auto; then `hyprmoncfg-monitors.lua` if there |
| `displays.lua` | the main display (task 41b, `monitors.md`): keeps the main workspaces on it, or on the next monitor while it is off; the first focus at login |
| `input.lua` | neutral defaults (layout `us`) of the options the Input page shows; `misc.middle_click_paste = false` (35b: the middle button pastes nothing, selecting still fills the primary selection; Settings › Input turns it on; `nagi doctor` says so when it is on) |
| `look.lua` | gaps, native borders (active = theme `color.active`, read from the active theme's `theme.json`, `appearance.theme` of settings.json; `nagi theme set` reloads; missing: magenta), layout, `decoration`, `misc`, `ecosystem` |
| `animations.lua` | animations, `nagi-*` and `selection` layers without them, the minimize fade rule (`windows.md`); nested's default mode loads it too |
| `windows.lua` | window rules (the settings window floats); nested's default mode loads it too |
| `bindings.lua` | every bind, each with a `description`; each action Nagi has is a `nagi` command |
| `autostart.lua` | the session's environment, the polkit agent, the shell, the clipboard, a check that `hyprmoncfgd` runs ("Session", below). Lock before sleep: `bin/nagi-logind`, a child of the shell |
| `fallback.lua` | emergency config for the TTY, depends on nothing else: terminal, close, leave, workspaces 1–4 |
| `user-template.lua` | the commented model of `user.lua` |

## Session

Started once, by `autostart.lua`:

| Piece | How |
|---|---|
| environment | `dbus-update-activation-environment --systemd`: D-Bus and the user's systemd get Nagi's variables with the display's (Hyprland and uwsm hand over only the latter). Nested (`NAGI_NESTED=1`): without `--systemd`, its private bus only. Done before the units below |
| polkit | `hyprpolkitagent.service` (enabled by `install.sh`, started here too): the fallback; the shell of `nagi-shell.service` takes over and stops it (`polkit.md`). Never nested |
| shell | `nagi-shell.service`, else directly (`install.md`) |
| portals | D-Bus activated, no line here. The choice: `default/xdg-desktop-portal/hyprland-portals.conf` (Hyprland's: screen sharing, screenshots; GTK's: file chooser and the rest; secrets: gnome-keyring) |
| keyring | `gnome-keyring-daemon.socket` (user unit, enabled by `install.sh`); PAM opens it at login (root step) |
| clipboard | `wl-clip-persist --clipboard regular` keeps a copy after its app closes. History: `nagi-clipboard.service` (`clipboard.md`); Vicinae is not started and none answers; never nested (it would replace the outer one) |
| wallpaper | the shell's own background layer (`shell/wallpaper/`, `nagi theme wallpaper`, `theme.json`), only with `NAGI_HYPR=1` or `NAGI_NESTED=1` |

## Keys

**HYPR = `CTRL + ALT + SUPER`** (a Caps Lock remapped with keyd). In `bindings.lua` it is
`local HYPR`. `HYPR + SPACE`: `nagi launcher toggle` (the launcher's root, 45d; Vicinae has no bind);
`HYPR + SHIFT + SPACE`: the Nagi menu (`launcher toggle nagi`), `SUPER + CTRL + C` its Capture list; `SUPER + TAB`: overview; `ALT + TAB`: alt-tab.

`docs/keys.md` is generated (its header says how): regenerate it after changing a
description or a bind. `nagi keys [--json|--markdown|--caps <description>]` reads `hyprctl binds -j`
(`shell/services/js/keys.js`, `bin/nagi-keys.mjs`). Binds by `code:` come back from
Hyprland 0.56.2 without key or code: the description must name the key. Digits are bound by
keysym (`SUPER + 1`) so they show.

Commands the binds use that exist for them: `nagi launch terminal|browser|files|editor|apps`,
`nagi media play-pause|next|previous` (MPRIS over `busctl`), `nagi record toggle`.

## Testing

- `Hyprland --verify-config -c "$PWD/default/hypr/hyprland.lua"` (and `fallback.lua`,
  `user-template.lua`), with `NAGI_HYPR_USER_DIR` and `NAGI_CONFIG_DIR` set to test folders:
  without them it reads yours. No screens there: no timers (0.56.2 segfaults on one).
- `dev/bin/nagi-dev nested start --base` (`nested.md`).

## Appearance

Dark by default (task 31): `env.lua` sets `QT_QPA_PLATFORMTHEME=qt6ct` (passed to D-Bus and
systemd by `autostart.lua`, and set by `nagi shell run` without it); GTK comes from gsettings
and `~/.config/gtk-*` (`install.md`). `input.accel_profile` is never set to `""`: Hyprland
rejects it (`HYPR_UNSET_WHEN_EMPTY`, `shell/settings/js/values.js`).

## Workspace names (35a)

With `workspaces.style` `custom`, `settings.lua` also has one `hl.workspace_rule` per label
(`default_name`). It loads after `user.lua`, so it wins over a `default_name` there. A
workspace that already exists keeps its name until it is created again (a persistent one:
the next session); the bar's labels don't depend on the name.

## `Hyprland --verify-config` and timers (41b)

On 0.57.2 any `hl.timer` made while the config loads crashes `Hyprland --verify-config` (core
dump), also one made in a `config.reloaded` handler (verify fires it). The real start is fine.
So a timer is made at first use (`bindings.lua`'s ALT watch) or skipped when there is no
monitor (`displays.lua`'s `later`). Check with `Hyprland --verify-config -c <a file that
dofile()s default/hypr/hyprland.lua>` after touching any timer.
