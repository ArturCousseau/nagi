**Read when** a test or command comes near the real session: files outside the repo, killing processes, the trash or Downloads, synthetic keys, the lock screen or passwords.

# Safety rules, full text

`AGENTS.md` carries every one of these rules in short form. This is the full wording, with the reasons and the details. If the two ever differ, follow the stricter one and tell me.

## Safety rules (hard)

The `git push` rule is in `AGENTS.md` ("Git").

- The real session is Nagi's (CachyOS): a change to `default/hypr/` or `shell/` reaches it.
  Announce a `hyprctl reload` or a shell restart in one line before it.
- **Work on the shell in a git worktree (hard, 36a):** the real shell hot-reloads the main
  repo, so a half-made edit there is live at once (35b: missing tokens on the real bar).
  Every change in `shell/` (QML, `Theme`), `applets/` or `themes/` is made and tested in a
  worktree (`git worktree add ../nagi-<task>`); its own `dev/bin/nagi-dev nested start`
  runs that checkout. Main gets only the final merge, announced in one line before, followed
  by `nagi shell restart`.
  **Tests run against the checkout they are in:** the session exports `NAGI_PATH` (the main
  repo), so every `tests/**/*.test.mjs` imports `tests/env-guard.mjs` first, which deletes it;
  `bin/nagi` then finds the repo it sits in. `tests/env-guard.test.mjs` fails a file without the
  import. Don't use `env -u NAGI_PATH` and don't set it in a test unless it is `root`.
- **Never start a graphical app to probe it** (36a: `localsend --help` ignored the flag and
  ran LocalSend for the first time, on the network, in the real session). Read its package
  files, desktop entry and settings instead.
- NEVER kill Quickshell globally (`killall quickshell`, `pkill quickshell`, `qs kill` without
  `-p`). The session's shell: `nagi shell restart|stop` (TERM). `qs kill` right after a QML
  file was saved (a live reload) segfaults Quickshell 0.3.2.
- `sudo`, `pacman`/`yay`/`paru`, system `systemctl`, `/etc`, bootloader: never on your own.
  Explain what and why, give the command with `sudo snapper -c root create -d "…"` before
  it, and let me run it.
- Don't install packages. If something is missing, tell me the command.
- A dotfiles repo that links into `~/.config` is another repo: propose with a diff, never commit there.
- A test that runs `bin/nagi` against system tools first proves the fakes are what it would
  run (`tests/fake-guard.mjs`). A moved `fake-bin` let three test runs turn the
  real airplane mode on.
- **Trash and Downloads (hard):** tests never empty, write to or delete from my real trash
  (`~/.local/share/Trash`) or my real `~/Downloads`. Use a test folder: `NAGI_TRASH_DIR` (or
  `XDG_DATA_HOME`) for the trash, a fake folder in `dock.json`'s `folders` (test
  `NAGI_CONFIG_DIR`), `NAGI_THUMBNAIL_DIR` for thumbnails. Check `nagi dock list --json`
  (`trash.dir`) before any empty. `nagi trash empty` with `NAGI_NESTED=1` refuses the real
  trash, but that is a net, not the rule.
- **The user's own folders (hard, 49d):** tests never write to the real `~/.config`, `~/.local/share`,
  `~/.local/state` or `~/.cache`. In nested, `nagi-dev` gives everything XDG folders of its own
  (`nested.md`); a test outside it sets `HOME` and every `XDG_*_HOME`. A program that ignores XDG and
  writes under `HOME` isn't covered: give it a `HOME` too.
- **Typing into windows (hard):** synthetic keys are sent only with
  `dev/bin/nagi-dev nested type [--on <target>] <text>` and `nested key [--on <target>]
  <combo>…`. Never a bare `wtype` or `hl.dsp.send_shortcut`, not even through `nested run`.
  Before each `wtype` the wrapper itself checks that the target is the nested instance (the
  socket of the Hyprland under our `dbus-run-session`, never this session's) and that the
  focus is where `--on` says, and refuses otherwise (`nested.md`). Why a wrapper: a check
  by hand was skipped (32a, 32b), and focus can change between two keys (24c: a crash
  reporter window took it); a stale focus sends the keys elsewhere (task 18: text and
  Return went into a browser's address bar). A refusal is an answer: find out why, don't
  go around it. Nested starts with a test `dock.json` (no browser, editor or any app with a
  real profile pinned).
- **The real session is mine (hard):** tests never switch my workspace, move my cursor,
  change my focus, or open, close, move or resize my windows. Nothing aimed at the outer
  Hyprland but reads (`hyprctl clients`, `cursorpos`, `activewindow`, `activeworkspace`);
  `nagi-dev nested start` / `stop` are the only exceptions (they move nothing of mine). Pointer tests (hover, click, drag) run only inside the nested session, with
  `nagi-dev nested pointer` (it refuses any display but the nested one); never
  `hyprctl dispatch` a cursor move, a focus or a workspace without `nested run`. Task 24d
  moved my cursor and workspace for a few seconds: never again. Before and after a pointer
  test, read the outer `cursorpos` and `activeworkspace`: they must not change.
- Claude Code permission rules (allow / ask / deny) for this repo live in
  `.claude/settings.json`, personal overrides in `.claude/settings.local.json`; `.claude/` is
  gitignored, neither is versioned. `/permissions` shows what is loaded. The rules are a net, not the rules
  above: these still hold when a command slips past them.

### Monitors (hard)

- Never apply a monitor change outside nested. Outside it (`NAGI_NESTED` empty), `nagi
  monitor apply | keep | profile apply|save|delete` runs only when I ask, with `--real`;
  every apply goes with the automatic revert. Tests run only in nested, on headless outputs
  (`hyprctl output create headless` there), with the nested test daemon (`nagi-dev nested
  monitord start`), never the real `hyprmoncfgd`, its socket or its profiles (`monitors.md`).
- Never `hyprmoncfg apply | save | delete | manage` or `hyprctl keyword/eval` of a monitor
  rule on the real session.

### System settings (hard)

- No test changes the real Wi-Fi, Bluetooth, audio devices or volume, power profile, time
  zone, `mimeapps.list` / default apps, or the real session's Hyprland options. Tests of
  `nagi wifi|airplane|network|bluetooth|audio|volume|power profile|battery|timezone|default-app`
  run with `PATH=tests/fake-bin:$PATH` and temporary `NAGI_FAKE_SYSTEM`,
  `NAGI_CONFIG_DIR`, `XDG_CONFIG_HOME` (and `NAGI_APP_DIRS`); in nested, `nested start
  --fake-system`. Check the shims' `calls.log` and state, never the real system (`system.md`).
- `hypr.*` keys are tested only in nested (its own Hyprland reloads them); on the real
  session `hyprctl getoption` (read) is the only Hyprland call.
- Reading the real system (no shims) is allowed, but what it shows (SSIDs, device names,
  addresses, IPs) never goes into a report, a commit or a screenshot.

### Screen recording (hard)

- Inside nested, `nagi record` refuses to record (`NAGI_NESTED=1`). `NAGI_ALLOW_NESTED_RECORD=1`
  lets wf-recorder record the nested output, only when I ask for it. gpu-screen-recorder is
  refused there in every case: it reads the real monitor. Recording tests use the fake
  recorder (`capture.md`).

### Lock screen and passwords (hard)

- Never ask for, type, log or store my password. Nothing in the repo may print, log or keep
  it (the lock screen's field goes straight from a hidden TextInput into the PAM conversation).
- The system uses pam_faillock on `system-auth` (which `login` and `polkit-1` include), with
  `/etc/security/faillock.conf`: `deny = 10`, `unlock_time = 120` (since 2026-12-05; before,
  the file was all comments: the defaults, 3 and 600). Wrong passwords against the real PAM count
  real attempts on my account, and a lockout blocks sudo too. In tests, **never submit a
  wrong password to the real PAM**: never press Enter in the real lock with text in the field.
  Error and lockout states are tested with `nagi lock demo`. A real unlock is my manual test.
- A shell that dies while the nested session is locked leaves Hyprland's "lockscreen app
  died" screen; a new shell (`nested shell-restart`) locks again, and `nagi-dev nested stop`
  always gets out.
