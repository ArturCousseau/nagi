# Nagi (凪)

Desktop setup inspired by Omarchy (not a fork): Hyprland (Lua config) +
Quickshell (QML/JS) shell + `nagi` scripts. Runs on a clean CachyOS (Limine + Btrfs).
When the spec is unclear, ask. Don't invent design.

If `AGENTS.local.md` exists, read it too (the maintainer's own machine and routine; it is not versioned).

This file is the core. Area details are in `docs/agents/` (index at the end). **New
content about an area goes into that area's file, not here; a new token goes into
`docs/agents/tokens.md`.**

## The real session

- A machine that develops Nagi usually runs **Nagi as the session in use** (TTY +
  `uwsm start hyprland.desktop`). What you run and change there acts on it.
- A change to `default/hypr/`, `shell/` or `themes/` reaches the live session: the real
  shell hot-reloads the main repo. **Every change in `shell/`, `applets/` or `themes/` (QML,
  `Theme`, tokens) is made in a git worktree**, tested there in nested; main gets only the
  final merge, then `nagi shell restart`. Before that merge, a shell restart or
  `hyprctl reload`, say in one line what you are about to do: before, not after.
- **Nagi must not depend on Omarchy** (its inspiration). Reading other projects' code to
  learn is fine; copying or adapting needs the source's license notice in the file and an
  entry in `THIRD_PARTY.md`.
- The dock is Nagi's own: no "omarchy"/"omadock" in names, paths, config or IPC.
- Targets Hyprland 0.57 (Lua) and Quickshell 0.3.2.

## Safety rules (hard)

Full wording and reasons: `docs/agents/safety.md`.

**The session and the system**
- The shell is `nagi-shell.service`: `nagi shell restart|stop`. It ends with TERM only:
  never `qs kill`, never `killall` / `pkill quickshell`.
- `sudo`, `pacman`/`yay`/`paru`, system `systemctl`, `/etc`, bootloader: never on your own.
  Give the user the command, after `sudo snapper -c root create -d "…"`, and they run it.
  Don't install packages.
- A dotfiles repo that `~/.config/hypr/user.lua` links into is another repo: only propose,
  with the diff; the commit there is the user's.
- Screenshots of the real session only when indispensable, cropped, without personal data,
  never committed. For values prefer `hyprctl getoption` / `configerrors`.
- Lock, idle and notifications are tested **only in nested**. Never `loginctl lock-session`.
- Tests never change the real Wi-Fi, Bluetooth, audio, power profile, time zone, default
  apps or Hyprland options: `tests/fake-bin` shims (`tests/fake-guard.mjs` checks they
  are first in PATH before anything runs), `nested start --fake-system`.
- Never apply a monitor change outside nested (`nagi monitor … --real` only when the user asks).

**Trash and Downloads**
- Tests never empty, write to or delete from the user's real trash (`~/.local/share/Trash`) or
  `~/Downloads`. Use test folders: `NAGI_TRASH_DIR` (or `XDG_DATA_HOME`), a fake folder in
  `dock.json` `folders` (test `NAGI_CONFIG_DIR`), `NAGI_THUMBNAIL_DIR`. Check
  `nagi dock list --json` (`trash.dir`) before any empty. The nested refusal to empty the
  real trash is a net, not the rule.

**Synthetic input**
- The real session is the user's: never switch their workspace, move their cursor, change their focus, or
  open / close / move their windows. Pointer tests only inside nested (`nested pointer`).
- Synthetic keys only with `dev/bin/nagi-dev nested type | key`: each call checks that the
  target is the nested instance and the focus is where `--on` says (default: a test
  terminal), else refuses. Never a bare `wtype` or `send_shortcut`.
- Nested starts with a test `dock.json`: no browser, editor or app with a real profile pinned.

**Passwords and PAM**
- Never ask for, type, log or store the user's password; nothing in the repo may print, log or keep
  it (the lock field goes straight from a hidden TextInput into the PAM conversation).
- Wrong passwords against the real PAM count on the user's account (pam_faillock, `deny = 10`,
  `unlock_time = 120`; a lockout blocks sudo too): **never submit a wrong password to the
  real PAM**, never press Enter in the real lock with text in the field. Errors and
  lockout: `nagi lock demo`. PAM verdicts: a `nagi-test-*` service (`nested pam-test`),
  confirmed with `nagi lock status --json` before Enter. A real unlock is the user's manual test.
- Nested stuck locked ("lockscreen app died"): `nested shell-restart`, or `nested stop`.

## nagi-shell × nagi-extras

- One repo, two parts. **nagi-shell**: everything outside `extras/` (interface, theme and
  wallpapers, install, Hyprland config, doctor, update, snapshots, `bin/nagi`).
  **nagi-extras**: the optional, `extras/<id>/`.
- **The shell works without any extra; an extra may use the shell's commands, never the
  reverse.** Nothing outside `extras/` imports, sources, calls or names an extra
  (`tests/extras/boundary.test.mjs`). Details, milestones: `docs/agents/extras.md`.

## Code rules (always)

- Colors, fonts, sizes, radius, spacing and durations: only in `themes/<name>/theme.json`,
  through `Theme`. No literals in QML, and nothing that takes a dark background for granted (`scheme`). Missing theme value: `magenta` and a warning.
- All text uses `components/Label.qml`, never a bare `Text`.
- UI text in English; the bar's and greeter's date capitalized (`Sat 5 Dec  14:00`, `en_US`).
- Keybinds: the defaults use SUPER. **HYPR** (`CTRL + ALT + SUPER` on one key) is only the
  optional scheme, `nagi keys scheme hyper`: no default may need it.
- One "active" color per theme (`color.active`, or the accent chosen; stamp red in Nagi's two): selected, on, today, unread,
  focus. **Danger is always apart** (`color.danger*`): deletes or ends, refused, error, critical, urgent, low battery, recording.
  Never one for the other, even where a theme gives both the same red.
- Kanji is decoration only, with one exception: the workspace labels, kanji by default (一, 二…;
  `workspaces.style`: `numbers` and `custom` are the others). "Empty" style: no borders on panels.
- Nagi themes the toolkits (GTK 3/4, Qt), nothing else: an individual app
  (Ghostty or any other) keeps its own theme. Never add one to `nagi theme apps`.
- Every UI action is a `nagi` command (`bin/nagi`); behaviour options go in
  `settings.json` / `dock.json`.
- Destructive actions ask first in a confirmation dialog.
- A layer window's size that depends on other properties is set through `Qt.callLater`,
  never inside a binding chain (a resize there crashed Quickshell 0.3.2).
- Inline components in files a `Loader` loads: don't derive one from a file-based type
  (applet Loader: "X is not a type"), and don't name one like a component file; when in
  doubt, give it its own file.
- Pure JS (`shell/js`, `shell/dock/js`, `shell/services/js`, `shell/settings/js`, `shell/wallpaper/js`, `shell/windows/js`, `shell/greeter/js`, `shell/polkit/js`, `shell/launcher/js`, `applets/*/js`): no Qt globals, no imports.

## Map

```
shell/         the Quickshell shell: shell.qml, Theme.qml, bar/ components/ services/
               dock/ launcher/ lock/ idle/ osd/ notifications/ dialogs/ wallpaper/
               polkit/ greeter.qml + greeter/ (the login screen, a shell of its own)
branding/      the logos: symbol, emblem, wordmark (docs/agents/branding.md)
applets/       bar applets (applets/README.md)
extras/        nagi-extras: optional parts, outside the shell (extras/README.md)
bin/           nagi (the CLI), nagi-logind: the product
default/       default config (nagi/*.json, hypr/*.lua, pam/, gtk-*/, qt6ct/)
themes/        theme.json: nagi-shizuka, nagi-akane, each with a -light one, _fallback
dev/           dev tooling: nagi-dev (the nested session, check, release build), test PAM and logind
tests/         Node tests; fake-bin/, fake-system.mjs, fake-apps/: the fake system
docs/          agents/ (area instructions), keys.md
kit/           how a user or their agent makes a theme or an applet (shipped; docs/agents/theme.md)
```

## Testing

- The shell: `nagi shell status|restart` (log: `journalctl --user -u nagi-shell.service`
  or `qs log -p "$PWD/shell"`).
- Unit tests: `node --test tests/`.
- Checks, each prints nothing: `rg -n -i omarchy shell/ themes/ bin/ default/` ·
  `rg -n -i omadock shell/ themes/ bin/ default/` · `rg -n '#[0-9a-fA-F]{6}' shell/` ·
  `rg -n '\bText\s*\{' shell/ applets/ -g '!Label.qml'`. Also `/usr/lib/qt6/bin/qmllint shell/**/*.qml`.
- `dev/bin/nagi-dev check [--quick]`: those checks, the greeter's installed copy started
  offscreen (`greeter.md`), then the whole suite (not with `--quick`).
- Nested: `dev/bin/nagi-dev nested start`, then `nested run <cmd>` for anything aimed at it.
- Nested `click` mode (scale 1): exact pointer, for use by hand.
- Nested `shot` mode (scale 1.5): real pixels, `nested shot <file.png>`; no mouse in it.

## Definition of done

Never say a task is finished before:
1. Starting the shell and reading the log: no errors or warnings from Nagi files
   (ReferenceError, TypeError, binding loop, font not loaded).
2. Exercising the feature (change volume, switch workspace, edit a token…) and reading the log again.
3. Taking a screenshot of what changed and looking at it against the tokens.
4. Running the checks above.
5. Reporting what you tested, how, and what you could not test. Untested = say so.
6. Committing: small commits, English, conventional (`feat(bar): …`).

## Git

- Push only when the user asks (the maintainer's routine is in `AGENTS.local.md`, if present).
- Never `--force`, never rewrite history, never push another branch unless the user asks.
- If the push fails (rejected, no network, auth): stop and tell the user. No workarounds.
- **From v1.0.0 on** (once it is published, not before): a change goes through an issue and a PR, never
  straight to `main`. Publishing a release: `install.md`; only when the user asks.
- Permission rules of an assistant (`.claude/`) are the maintainer's own and not versioned. They
  are a net: the rules here still hold when a command slips past them.

## Index: read `docs/agents/X.md` when the task touches Y

| File | Y |
|---|---|
| `safety.md` | anything near the real session: processes, files outside the repo, trash, synthetic keys, lock |
| `layout.md` | finding, adding or moving files (full tree) |
| `tokens.md` | looks and motion, tokens, UI rules (any QML view) |
| `settings.md` | `settings.json`, `Settings.qml`, config merging, `nagi settings` and its pages |
| `commands.md` | running / debugging the shell, `bin/nagi`, IPC, notifications, launching apps |
| `dock.md` | the dock, `dock.json`, folders, trash |
| `hypr.md` | the Hyprland base config (`default/hypr/`), keybinds, `nagi keys` |
| `clipboard.md` | the clipboard history (cliphist, `nagi clipboard`, `nagi-clipboard.service`), Clipboard and Math in the launcher |
| `launcher-extensions.md` | the launcher (`shell/launcher`), its extensions (Apps, Downloads, Screenshots, Clipboard, Math, Emoji, the Nagi menu), Favorites, `nagi launcher`, `launcher.json`, `menu.json` |
| `windows.md` | minimize / restore, thumbnails, scale changes |
| `monitors.md` | `nagi monitor`, hyprmoncfg, display profiles |
| `system.md` | `nagi welcome` (the first login), `nagi wifi`, `bluetooth`, `audio`, `volume`, `power profile`, `battery`, `timezone`, `locale`, `default-app`, `nagi apps`, `login-shell` (the terminals' shell, `default/zsh`), `snapshot`, `nagi-update`; the installers (`nagi install`, `remove`, `update aur\|firmware`); the fake system (`tests/fake-bin`) |
| `extras.md` | nagi-shell × nagi-extras: classifying something, `extras/`, `nagi extras` |
| `extra-applets.md` | the extra applets (Docker, Tailscale, GitHub, LocalSend, Agents, removable media) |
| `capture.md` | screenshots and screen recording (`nagi capture`, `nagi record`) |
| `lock-idle.md` | lock screen, PAM, idle, suspend, logind |
| `nested.md` | testing in the nested Hyprland |
| `greeter.md` | the greeter (`shell/greeter*`), `nagi greeter`, greetd |
| `polkit.md` | the polkit agent (`shell/polkit`), `nagi polkit`, `hyprpolkitagent` |
| `branding.md` | `branding/` (symbol, emblem, wordmark), the symbol in the bar / About, the greeter's emblem |
| `theme.md` | the icon theme: `nagi theme icons`, GTK / qt6ct / shell, `theme.json`, folder colors |
| `install.md` | `install.sh`, `nagi doctor`, `nagi shell`, `packages*.txt`, adding a dependency; the release package (`nagi-dev release build`, `nagi dev setup`), adding a file that ships |
