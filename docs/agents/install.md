**Read when** the task touches `install.sh`, `nagi doctor`, `nagi shell`,
`default/systemd/`, `packages.txt` / `packages-aur.txt` / `packages-dev.txt`, the release package,
`nagi dev setup`, or adds a dependency.

# Installation

For a freshly installed CachyOS, and safe to run again on the installed system (its sudo
asks the user: Claude doesn't run it for real).

**Rule: the defaults only point at what `packages.txt` installs or `nagi apps setup` suggests**
(`default/nagi/apps.json`; of the apps, only Ghostty is in `packages.txt`): the default dock pins no
other app (`tests/system/install.test.mjs`), and a bind needing an optional
package falls back without it (`SUPER + SPACE` is the Nagi launcher; Vicinae is optional and has no bind).

**Rule: a new dependency goes into `packages.txt` (or `packages-aur.txt`) with a comment
saying who uses it.** `nagi doctor` reads the same lists; a new thing it must check (a
service, a file) goes into `bin/nagi-doctor`. What only `dev/` and `tests/` use goes into
`packages-dev.txt`: nobody installs or checks it (`nagi dev setup` says what is missing).

## `install.sh [--dry-run]`

Refuses root; refuses an Omarchy system and a running Hyprland that isn't Nagi's
(`--dry-run` only says so). Safe to run again.

Does:

- `sudo pacman -S --needed` (`packages.txt`), `yay` or `paru -S --needed`
  (`packages-aur.txt`; yay when both are there);
  skipped when `pacman -T` says all are there.
- `sudo systemctl enable --now` NetworkManager and bluetooth.
- `~/.local/bin/nagi` → `bin/nagi`. The repo stays where it was cloned.
- `~/.config/hypr/hyprland.lua`: the one-line `dofile` of the base config. Someone else's
  is moved to `hyprland.lua.bak-<date>`; Nagi's stays (a moved clone: only that line changes).
- `~/.config/hypr/user.lua` from the template, only when nothing is there (a symlink counts).
- `nagi keys migrate`: an older `launcher.json`'s shortcuts into `keys.json`, once (hypr.md); nothing on a new install.
- `~/.config/xdg-desktop-portal/hyprland-portals.conf` from `default/xdg-desktop-portal/`,
  only when there is neither that file nor your `portals.conf` (it would hide it).
- `~/.config/nagi/`, `nagi-shell.service` copied to `~/.config/systemd/user/` (one that is
  there and differs: the diff, then replaced only on a yes, then `daemon-reload`); it,
  `hyprmoncfgd.service`, `hyprpolkitagent.service` and `gnome-keyring-daemon.socket`
  enabled (not started), the Nagi Settings desktop entry.
- The dark look: `default/gtk-3.0/settings.ini`, `gtk-4.0/settings.ini` and
  `qt6ct/qt6ct.conf` copied to `~/.config` only where there is no file; gsettings
  `color-scheme`, `gtk-theme`, `icon-theme` set only while never set (`dconf read` empty).
  Qt: qt6ct with Fusion and its `darker` palette: one small package, and the same file
  names the icon theme the shell uses (Kvantum would add SVG themes and still need that).
- Root steps, each shown first and run only on `y` (no input: printed only): the lock's
  PAM service, `HandlePowerKey=ignore` (`default/logind/50-nagi.conf`), the two
  `pam_gnome_keyring` lines appended to greetd's or login's PAM file (below),
  `limine-snapper-sync` where its unit exists, and `install/greeter.sh` when the greeter's
  copy is missing or its files differ from the repo's (`greeter.md`).
- `nagi apps setup` (`system.md`) when stdin and stdout are a terminal, else only its command. Cancelling it changes nothing.
- Not yet here: `nagi login-shell setup` (`system.md`), for the new installer. Its packages (zsh, its prompt and plugins) are only for who chooses
  it: never in `packages.txt`.
- Ends with `nagi doctor`.

Doesn't: enable a login manager (greetd is installed, from `packages.txt`; enabling it is
your step), set up snapper, copy personal binds, install Vicinae
(optional: `packages-aur.txt`), or touch git's credential helper.

## Appending to a PAM service

`pam_append show|run <service> <lines>` in `install/pam.sh` (`install.sh` and
`install/greeter.sh`): appends only the lines the file doesn't have, matched whole (`grep -xF`); with none
missing nothing is touched. Before writing it copies the file to
`<file>.nagi-bak-<date-time>` and it prints the command that undoes it. The keyring step
leaves a file alone when it has `pam_gnome_keyring` written some other way.
`NAGI_PAM_DIR` (tests only) stands in for `/etc/pam.d`, read and written without sudo.

## The shell as a service

`default/systemd/nagi-clipboard.service` (45c) runs `nagi clipboard watch`: the clipboard history (`clipboard.md`); `nagi doctor`'s `clipboard` check warns when cliphist or the service is missing. `cliphist` and `libqalculate` (qalc) are in `packages.txt`.
`default/systemd/nagi-shell.service` runs `nagi shell run`, only in a Hyprland session
(`ConditionEnvironment=XDG_CURRENT_DESKTOP=Hyprland`). `Restart=on-failure`, stopped
with SIGTERM (never `quickshell kill`), `KillMode=process` so apps and recordings the
shell started survive a restart. `autostart.lua` hands the session's environment to D-Bus
and the user's systemd (`hypr.md`) and restarts it; no unit or no user systemd: it execs the shell.

`nagi shell status` (exit 3: not running) · `restart` · `stop`. `restart` sends TERM itself
(this repo's shells on this display, and the unit's main process), waits 5 s
(`NAGI_SHELL_STOP_TIMEOUT`) and never KILLs: one that stays is said and nothing is
started. Then it starts as `autostart.lua` does: the unit, else uwsm, app2unit, bare (that
needs `WAYLAND_DISPLAY`; `NAGI_SHELL_LOG` takes the output). `stop` needs the unit. With
`NAGI_NESTED=1` only `status` works and systemd is never asked: nested shares the real
user's systemd (`nagi-dev nested shell-restart`).

## `nagi doctor [--json]`

Read only, bash only (it must run without node or jq). Packages, `nagi` in PATH, the
`hyprland.lua` line, `user.lua` (syntax with `luac` if there), the user services (polkit
agent and keyring socket too), the portals' choice, NetworkManager and bluetooth,
`/etc/pam.d/nagi-lock`, `pam_gnome_keyring` in greetd's or login's PAM, `HandlePowerKey`, snapshots
(snapper, `limine-snapper-sync`, snapper's `root` config), free space in `/boot` (500 MiB)
and `/` (10 GiB), both a fail under it (constants at the top of `bin/nagi-doctor`), the age
of the last `nagi-update` (warn over 35 days), and the greeter: greetd installed /
enabled (only said), Quickshell built against another Qt (`quickshell
--private-check-compat`: a warn; tests: only `$NAGI_SYSROOT/usr/bin/quickshell`), the hash of the copied files (in its `VERSION`) against the repo's,
`/var/lib/nagi-greeter` (`greeter`, 0700), tuigreet, `watch` streams left by a former shell
(`orphans`, a warn with the `kill`; tests: `$NAGI_PROC_DIR`). Exit 1 on a fail. Root's steps are warns.
Apps: no Ghostty is a fail (`packages.txt`); no browser (`browser`) and types with no default app, or one that is gone
(`default-apps`, one for all), are warns: `nagi apps setup`.
An enabled user service that isn't running is a warn only inside a Nagi session.
`unit:nagi-shell`: a warn when `~/.config/systemd/user/nagi-shell.service` differs from
`default/systemd/` (the fix: `cp`, `daemon-reload`, `nagi shell restart`), or systemd still
has the old one (`NeedDaemonReload`); no file there is `service:nagi-shell`'s.

## The release package

One repo, two ways to have it (49d). A **clone** has everything; the **package**, `nagi-<version>.tar.gz`,
is `git archive` of a commit without what only developing needs, which `.gitattributes` marks
`export-ignore` (so GitHub's own archives leave it out too).

- `nagi-dev release build [<dir>]` (default `dist/`, not versioned): from a clean tree, the package and its
  `.sha256`; prints size, files and commit. The same commit gives the same bytes. No tag, nothing sent.
- **Its commit:** `COMMIT` (`export-subst`: a placeholder in a clone, the hash in a package).
  `bin/nagi-source.sh` is the only reader: git when the folder itself has a `.git`, else that file; a repo
  above the folder is never taken for Nagi's. `nagi about commit`, `nagi-update` (`heads.txt`: `nagi <hash>
  release <folder>`) and `install/greeter.sh` use it: never call git on `$NAGI_PATH` yourself.
- **Nothing that ships may need or name what doesn't:** no call, no message (`--help` headers too), no link:
  the shipped Markdown links to GitHub instead. Comments in code may stay. Inside a nested session,
  `nagi shell restart` runs what `NAGI_NESTED_TOOL` names (`nagi-dev` sets it).
- **A new file** that ships goes into `dev/release/files.txt` (`bin/` and the root by name, the rest by
  pattern); anything else goes to `dev/` or `tests/`. `tests/release/package.test.mjs` fails on one in
  neither, builds the package from the checkout as it is and runs it, inside somebody else's repo.
- `nagi dev setup [folder]` (default `~/nagi`): from a package to a full clone. One question, `git clone`,
  then what is left: the missing packages of `packages-dev.txt` and `./install.sh` of the clone. Installs
  nothing, never writes over a folder; in a clone it only says so. `NAGI_DEV_REPOSITORY` (tests): cloned
  instead. How people get, install and update a release: not decided yet.

## Testing

`node --test tests/system/install.test.mjs`: temporary `HOME` and `XDG_*`, `NAGI_SYSROOT`
(stands in for `/` where Omarchy and `/etc` files are read) and the fake `pacman`, `paru`,
`sudo`, `systemctl` of `tests/fake-bin` (they log to `calls.log` and keep a fake state;
`sudo` runs nothing real). **Claude never runs `install.sh` without `--dry-run` outside it.**
