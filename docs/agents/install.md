**Read when** the task touches `boot.sh`, `install.sh`, `nagi doctor`, `nagi shell`,
`default/systemd/`, `packages.txt` / `packages-aur.txt` / `packages-dev.txt`, the release package,
`nagi dev setup`, or adds a dependency.

# Installation

From the TTY of a new CachyOS "No Desktop" to Nagi's login screen: `curl … boot.sh | bash`, one page,
one question, the password once, a restart. Any x86_64 machine with CachyOS; plain Arch later. Claude runs
neither `boot.sh` nor `install.sh` for real (only `--dry-run`): the tests have a pretend system.

**Rule: the defaults only point at what `packages.txt` installs or `nagi apps setup` suggests**
(`default/nagi/apps.json`; of the apps, only Ghostty is in `packages.txt`): the default dock pins no
other app (`tests/system/install.test.mjs`), and a bind needing an optional
package falls back without it (`SUPER + SPACE` is the Nagi launcher).

**Rule: a new dependency goes into `packages.txt` (or `packages-aur.txt`) with a comment
saying who uses it.** `nagi doctor` reads the same lists; a new thing it must check (a
service, a file) goes into `bin/nagi-doctor`. What only `dev/` and `tests/` use goes into
`packages-dev.txt`: nobody installs or checks it (`nagi dev setup` says what is missing).

## `boot.sh`

Only bash, curl, tar and gzip. All in functions, called by the last line: a script cut in the middle runs nothing.

- Checks: a normal user, CachyOS x86_64. A clone in use (`$NAGI_PATH`, the `dofile` of `hyprland.lua`, the
  `~/.local/bin/nagi` link, or an `app` with a `.git`) is said and it stops: a clone is never touched.
- **Which version** (`boot_latest`): the newest release, as `nagi update`; `main` while there is none; `NAGI_REF`: that branch, tag or
  commit, and nothing is asked. It reads where `<repository>/releases/latest` redirects, without the API: `/releases/tag/<tag>`, or
  `/releases` when there is none (only drafts or pre-releases: the same). Anything else (no answer, 403, 429, 5xx, another address, a tag
  that `boot_ref_ok` refuses) is "can't be known": it says why and stops, **never `main` in silence**.
- **It always comes from `main` but installs the newest release: a change here has to work with the release already published** (its
  `install.sh`, its files), not only with the one in `main`.
- Another version there: one line, `Nagi <old> (<commit>) → <new> (<commit>)`. When the old one is ahead of the release
  (`boot_not_released`: the same or a higher `VERSION` in another commit), also how to stay on `main` and how to undo it: `nagi update nagi
  --undo`, which works after a Cancel too. `install.sh` shows it all again on its first page (`NAGI_BOOT_NOTE`).
- Downloads GitHub's `.tar.gz` of it beside its place, checks it
  whole (`gzip -t`, tar, `install.sh`, `bin/nagi`, `VERSION`), then renames: `~/.local/share/nagi/app` →
  `app.previous`, the new one → `app`. The rest of that folder (wallpapers, extras) is the person's.
- `exec app/install.sh "$@" </dev/tty`: by `curl | bash` the input is the pipe. `… | bash -s -- --dry-run` passes arguments.
- **One download for both**: `nagi-update` sources it with `NAGI_BOOT_LIB=1` (then it runs nothing) and calls `boot_download <ref> <folder>`
  (`NAGI_NEW`, or `BOOT_WHY` for why not) and `boot_swap <new> <app>`. A check of the download goes there, for both.
- Tests only: `NAGI_BOOT_URL`, `NAGI_GITHUB`, `NAGI_SYSROOT`.

## `install.sh [--dry-run | --yes] [--no-snapshot]`

**The page** (nothing changed yet): System, Graphics, Network, Space, each `ok`, `note` (goes on) or `stop`; what it will
do in one line; Install / Details / Cancel. Details lists the plan, every package, system file and service. It draws with
`install/screen.sh`: bash alone (no node, fzf or gum yet), 80x25, 16 colors, red only for the logo's dot, the active one and failures.
Each draw states a page (`head_line`, `out`, `foot_line`) and `frame_make` makes it fit: the logo if there is room for everything, else
the short line, then without the blank lines, then the body scrolls. Notes and stops are never what gives way.

- **Characters**: ASCII, `·`, `█ ▀ ▄ ■`. CachyOS sets no `FONT` in `/etc/vconsole.conf`, so the console has the kernel's own font
  (8x16, or Terminus 16x32 on a HiDPI screen; both CP437): it has those, and neither `…` nor `✓` nor 凪. Other fonts of `kbd` lack some
  (`latarcyrheb-sun16` `■`, `Lat2-Terminus16` `▀ ▄`), so `screen_glyphs` asks the font in use (`setfont -ou`): without them no logo, `>` for `■`, `#` for the bar.
- **Colors**: only in the Linux console (`TERM=linux`) the 16 colors become Nagi's (`CONSOLE_COLORS`, `palette_on`), and every way out
  gives them back (`palette_off`, `ESC ]R`, from `screen_close`). A terminal emulator's are the person's.
- **The percentage** (`measure`): each step has a weight (snapshot 2, one for each package, the driver 5, 4 for each of the AUR, the login
  screen 3, the others 1); the running one counts for what pacman says it installed of its `Packages (N)`. Downloads are only said in
  words. It never goes back and stops at 99: the end page is the 100. No clock in it.
- **Tips** (`read_tips`): a few sentences whose keys are looked up in `docs/keys.md` by name; one that is not there is not shown.
- `l` shows the log as it grows, `l` or Esc goes back.
- **To see them**: `nagi-dev install-screens` (in a console: Ctrl+Alt+F3), the real drawing code with a pretend system
  (`NAGI_INSTALL_LIB=1` makes `install.sh` stop before doing anything).

Ctrl+C is read as a key, by taking the characters away from the terminal (`stty intr undef`): bash's `read` turns `isig` back on.

- Stops: root, another distro, Omarchy, little space (`install/hardware.sh`, the doctor's limits), no network with something to
  download, another desktop in use: a `display-manager.service` that isn't greetd's, or an open graphical session that isn't Nagi's.
  Nagi installed already is none of these.
- Notes: no Btrfs + Limine (no snapshots), a virtual machine, no driver for a card.

**The steps**, in this order; each does only what is missing. No question after Install.

| Step | What | Fails |
|---|---|---|
| Snapshot | snapper, "before Nagi", one for everything; a second try uses the first's | stops |
| Packages | `pacman -Syu --needed` with `packages.txt` (never `-Sy` alone) | stops |
| Graphics | `chwd -a`, only for a card with no driver | goes on |
| AUR | `yay` from CachyOS's repositories when there is no helper, then `packages-aur.txt` one by one | goes on |
| Your files | below | stops |
| System files | `/etc/pam.d/nagi-lock`, `HandlePowerKey=ignore`, the keyring's two PAM lines | goes on |
| Login screen | `install/greeter.sh --from-install`, then `greeter_check` on the copy | stops; a copy that fails its test isn't enabled |
| Services | `enable`, never `--now`: NetworkManager, bluetooth, `limine-snapper-sync`; greetd only after its test; the user's | goes on |
| Checks | `nagi doctor`, only what matters before the restart | goes on |

- **A step is a process of its own** (`run_step`) with its output in `~/.local/state/nagi/install.log` (0600); it tells its result with
  `note` and `flag`. **Never call `run_step`, or a step, with `||`, `&&` or `if`**: bash then ignores `set -e` inside it, and a pacman that
  failed is "ok" (51a, caught by the tests). In a step, a pipe that may find nothing needs `|| true`; no `grep -q` after a long output.
- Ctrl+C: pacman gets its own INT and is waited for, the others TERM. Running the command again goes on from there.
- sudo: asked once (`sudo -v`), kept by a process that ends with the installer, `sudo -k` at the end. Everything else is `sudo -n`.
- Your files: `~/.local/bin/nagi`; `hyprland.lua`, the one-line `dofile` (someone else's → `.bak-<date>`; Nagi's: only that line
  changes); `user.lua` from the template, only when nothing is there; `nagi keys migrate`; `hyprland-portals.conf`, only without
  yours; the user units (one that differs → `.bak-<date>` beside it) and the desktop entry; the dark look (`default/gtk-*`, `qt6ct`)
  only where there is no file, gsettings only while never set. Qt: qt6ct with Fusion's `darker`: one small package, and the same file
  names the icon theme the shell uses.
- **CachyOS's welcome** (61a), on the first installation only: `~/.config/autostart/cachyos-hello.desktop`, a copy from `/etc/skel`, is
  removed, which is what the app's "Launch at start" does (the app puts a link there when turned on again). Only while it is a file
  equal to `/etc/skel`'s, compared before the packages are updated; changed, a link, a second installation, an update: left alone.
- **The keyboard**, on the first installation only: `system_keyboard` reads what CachyOS's installer chose (`vconsole.conf`'s XKB
  lines, X11's `00-keyboard.conf`, else the console's keymap through systemd's `kbd-model-map`) and `nagi keyboard init` writes it to `hypr.json`, unless a layout was
  chosen there or in `user.lua`. The session, the lock and the greeter start with it.
- The end: what was done, what failed with its command, Restart now / Later, and that the first login asks for the apps and the shell
  (in a clone: `nagi welcome`). Exit 0, 1 (a step that stops), 130 (cancelled).

**The first login** (51b): the end of a first installation that isn't a clone's leaves `$NAGI_STATE_DIR/first-login`; `nagi welcome` opens
once because of it (`system.md`). Never on a second installation, an update or a clone.

Doesn't: set up snapper, start anything, touch the text login on Ctrl+Alt+F3 or git's credential helper.

### Updating: `--update=<app.previous>`

`nagi update` runs the **new** version's `install.sh` with it, after the swap (`system.md`, "Nagi itself"): the same steps, only AUR, Your
files, System files and Services, and in each **only what this version brings**: what the version before had too is not looked at again (`had`,
`knew`, `due`). So a file the person removed stays removed, a service they turned off stays off, and what they changed is theirs.
No question, no page, no snapshot, never `nagi keyboard init` nor the first-login mark. **A change to the installer that must reach who
has Nagi already goes into one of those four steps**, comparing with the version before; there is no other migration (only `nagi keys migrate`).

## The graphics card

`install/hardware.sh`, from `/sys` (no lspci): vendor, name (`pci.ids`), kernel driver, whether a screen is connected. The installer
and `nagi doctor` (`gpu`, `gpu:2`…) share it. **The driver is CachyOS's (`chwd`)**: Nagi writes no driver, mkinitcpio or modprobe rule;
`nvidia-utils` turns modeset on by itself. The doctor fails only on NVIDIA without modeset. The variables: `hypr.md`, "Graphics card".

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

From one shell to the next no window moves, for up to 10 s (`hypr.md`, "The shell restarts"); a `stop` gives the space
back at once. A shell that comes after another in the session (`shell/services/Startup.qml`, the marker
`$XDG_RUNTIME_DIR/nagi/shell-<Hyprland instance>`) shows its dock and the right of the bar whole, `motion.shellSettle` after
the bar, and fades the wallpaper in; the first of a login does neither. The launcher, the overview, alt-tab and the
dialogs are read after the bar is on the screen.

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
agent and keyring socket too), the portals' choice, NetworkManager, bluetooth (ok with no adapter), where Nagi comes from (`source`: a clone, `app`, a package), the graphics cards,
`/etc/pam.d/nagi-lock`, `pam_gnome_keyring` in greetd's or login's PAM, `HandlePowerKey`, snapshots
(snapper, `limine-snapper-sync`, snapper's `root` config; ok, and said, where they aren't possible: no Btrfs + Limine), free space in `/boot` (500 MiB)
and `/` (10 GiB), both a fail under it (`install/hardware.sh`), the age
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
  instead. How people get Nagi: `boot.sh`; updating it: `nagi update` (`system.md`, "Nagi itself").

## Publishing a release

Only when Artur asks. What people get, from `boot.sh` and from `nagi update`, is the newest **published** release: a tag alone, a draft or
a pre-release reaches nobody. Numbers: **major**, a big milestone or something that breaks a person's theme, applet or extension; **minor**, new
functions; **patch**, fixes. `VERSION` goes up only in the commit that gets the tag (`boot.sh` tells `main` from a release by it).

```bash
v=1.0.0
echo "$v" > VERSION && git commit -m "chore(release): $v" VERSION && git push origin main
dev/bin/nagi-dev check                # all of it, with the new number: it must pass before the tag
dev/bin/nagi-dev release check        # read only: each thing ok, or why not
git tag -a "v$v" -m "Nagi $v" && git push origin "v$v"
gh release create "v$v" --verify-tag --title "Nagi $v" --generate-notes
```

**The whole `nagi-dev check` runs after the version's commit and before the tag** (61b): for 1.0.0 it ran before the commit, and two
tests that only worked below 1.0.0 went out broken. A test that compares versions gives its package a number of its own
(`buildPackage(top, number)`), never this checkout's `VERSION`.

1.0.0 used written notes (`--notes-file`): the repo had no PRs yet, and the generated ones would have been almost empty.

The proof, with no login and nothing installed (what `boot.sh` chooses and downloads; `main`'s `boot.sh` can be 5 minutes old there):

```bash
env -i HOME="$(mktemp -d)" PATH=/usr/bin bash -c '
  curl -fsSL https://raw.githubusercontent.com/ArturCousseau/nagi/main/boot.sh -o ~/boot.sh
  NAGI_BOOT_LIB=1 . ~/boot.sh
  boot_latest && boot_download "refs/tags/$BOOT_TAG" ~ && echo "$BOOT_TAG: $(boot_version "$NAGI_NEW/app")"'
```

**A bad release**: fix it and publish the next patch. Never move or delete a tag, nor publish the same number twice: who has it would
not get the fix. Until then, `nagi update nagi --undo` takes a person back.

## Testing

`tests/install-world.mjs`: a pretend new CachyOS (HOME, `NAGI_SYSROOT` with its `/sys`, a PATH of fakes and of `/usr/bin` without what
could change this machine). `tests/system/`: `install*.test.mjs` (what it writes, a step that fails, refusals, the keyboard, the
screens in a pty of 80x25), `gpu`, `boot` (a server of this machine, the package `release build` makes), `doctor`. Each installation takes ~10 s
(the fakes are node): run them at the same time (`suite(…, { concurrency })`, `s.start`), never in a row.

Tried for real: AMD only. Not yet: NVIDIA, Intel, hybrid, installing over Wi-Fi.
