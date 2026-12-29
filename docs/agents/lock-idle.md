**Read when** the task touches the lock screen, PAM, faillock, idle stages, suspend, logind, or their tests. Read `safety.md` ("Lock screen and passwords") too.

# Lock screen and idle

- Lock screen: `nagi system lock` locks with the shell's lock screen (IPC; waits up to 3 s for the compositor to
  confirm). `NAGI_DRY_RUN=1`: only "would run: …" / "would lock with the shell's lock
  screen". Nothing to lock with (no shell on the display): exit 1 and "nothing was locked". `nagi lock status [--json]`, `nagi lock faillock [--json]` (deny, unlock_time and
  failed attempts, no sudo: `/run/faillock/<user>` is the user's; `NAGI_FAILLOCK_DIR` points
  it at a test tally), `nagi lock demo <empty|typing|verifying|wrong|caps|lockedout|off>`
  (simulated, no PAM, a plain overlay window; only with `NAGI_NESTED=1` or `NAGI_DRY_RUN=1`;
  refused while really locked; Esc closes it). PAM service: `/etc/pam.d/nagi-lock` when
  installed (repo: `default/pam/nagi-lock`), else `login`. Restart while
  locked: a marker `$XDG_RUNTIME_DIR/nagi/lock-<Hyprland instance>` makes a new shell lock
  again (needs `misc.allow_session_lock_restore`, set in `look.lua` and the nested config), and no window shows in
  between (`hypr.md`, "The shell restarts").
  The PAM conversation is logged (`lock: pam: <kind> "<text>"`, the result), never the
  response: `grep 'lock:' $XDG_RUNTIME_DIR/nagi-dev/nested/shell.log` in nested.
- Lock tests that need a PAM verdict use a test service, never the real stack:
  `dev/bin/nagi-dev nested pam-test <nagi-test-ok|nagi-test-info|nagi-test-hang|nagi-test-deny>|off`
  (dev/pam/README.md; test password `nagitest`; it restarts the nested shell with
  `NAGI_LOCK_PAM_DIR`/`NAGI_LOCK_PAM_SERVICE`, honoured only with `NAGI_NESTED=1`). Before an
  Enter with text, check `nagi lock status --json` says `nagi-test-*` and not `/etc/pam.d`.
  `pam-test off` (or any shell restart) goes back to the real service.
- Idle (`shell/idle/Idle.qml`): dim → lock → screen off → suspend, each an `IdleMonitor`
  (ext-idle-notify, Wayland idle inhibitors respected) with its own time from `idle.ac` /
  `idle.battery`. dim = `Dim.qml` (`color.scrim` at `idle.dimOpacity`, the real backlight is
  never touched; any activity removes it); lock = `Lock.lock()` (activity doesn't unlock);
  screen off = `hl.dsp.dpms({ action = "off" })`, activity turns the screens back on (still
  locked): input, not the stage's end, which Hyprland also gives at any change of focus (a lock is one), nor
  a video that starts; a shell that finds them off (it restarted) turns them on the same way; suspend = `nagi system suspend` (nested: only logged). A session locked by hand keeps
  the later stages. A new time (power source, settings) restarts that stage's count and
  leaves a stage reached under the old one (dim goes, screens on; a lock stays).
  `nagi idle lock-after` (the lock times in words, for Settings › General), `nagi idle status [--json]` (power source, times, seconds idle, stage, inhibited and by
  whom: `manual`, `wayland`, `recording`, plus the windows Hyprland says inhibit), `nagi idle inhibit
  [on|off|toggle]` (stay awake: no stage runs; kept in
  `$XDG_RUNTIME_DIR/nagi/awake-<Hyprland instance>`, so it survives a restart or a crash of the shell and is
  off again at the next login; `NAGI_IDLE_INHIBIT_FILE` names another file: the nested session
  sets it and starts inhibited, `nested start --idle` or `nested run nagi idle inhibit off` to test idle,
  see nested.md; no UI yet),
  `nagi idle simulate ac|battery|off` (pretend the power source; only with `NAGI_NESTED=1` or
  `NAGI_DRY_RUN=1`). Log lines start with `idle:`.
- A screen recording holds every stage back (52b): `Idle.recording` is `Recording.active`, which checks
  that the recorder lives. Nothing is written, so it ends with the recording however that ends (stop,
  error, killed) and a new shell finds it again. "Stay awake" is apart; locking, suspending and the lid
  by hand work as always.
- Lock before sleep and logind's Lock signal: `bin/nagi-logind`, a child of the shell. It holds a `delay` sleep inhibitor (`systemd-inhibit
  --who=Nagi`, listed by `systemd-inhibit --list`) whose fd lives in a pipe only it can
  write: it lets go when it closes the pipe or dies in any way. `PrepareForSleep(true)` →
  the shell locks → once the compositor confirms (`secure`) it answers `locked` and the
  inhibitor goes (or at logind's `InhibitDelayMaxSec`); `PrepareForSleep(false)` takes it
  again. The session's `Lock` signal (`loginctl lock-session`) locks; `Unlock` is only
  logged. Log lines start with `idle: logind:`. Never run `loginctl lock-session` here: the
  nested session shares the real login session, which would lock too.
