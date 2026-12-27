**Read when** a task adds, moves or classifies something as shell or extra, touches
`extras/`, or `nagi extras`. The extra *applets* (Docker, Tailscale…) are `extra-applets.md`.

# nagi-shell × nagi-extras (41a)

One repo, two parts (decided 2026-12-07):

- **nagi-shell:** what Nagi needs to work: interface (bar, applets, dock, menu, alt-tab,
  overview, OSD, lock, idle, notifications, settings, greeter, polkit, capture), theme and
  wallpapers, branding, the base (`install.sh`, `install/`, `default/`, `nagi doctor`,
  `nagi-update`, snapshots, `bin/nagi`). Everything outside `extras/`.
- **nagi-extras:** what is optional, in `extras/<id>/` (format: `extras/README.md`).

**Rule (hard):** the shell works without any extra. An extra may use the shell's commands;
the shell never imports, sources, calls or names something in `extras/`. The only link is
the lookup in `bin/nagi` (`extra_dirs`, `extra_command`, `cmd_extras`), which knows folders,
not extras. `tests/extras/boundary.test.mjs` enforces it (paths `extras/<id>` and calls to
an extra's commands outside `extras/`, docs and `*.md` aside); `tests/extras/cli.test.mjs`
tests the lookup.

- An unknown `nagi <command>` runs `extras/<id>/bin/nagi-<command>` (repo, then
  `~/.local/share/nagi/extras`; the later folder wins per id). A built-in always wins.
- **In the release package:** `extras/` goes whole, like the shell. An extra's tests go to `tests/`, not
  inside its folder (`tests/release/package.test.mjs` fails on one there), and a new extra's files into
  `dev/release/files.txt`.
- `nagi extras list [--json]`: id, name, description, dir, commands.
- Something new: if the shell would break or lose a feature without it, it is shell;
  otherwise it goes in `extras/`. In doubt, ask the maintainer.

## Milestones

Shell V1 (what exists + review → tag v1.0, public repo) → Extras V1 (the extra applets) → Shell
V2 (new Settings and launcher) → later: Shell V3 (skills / agents, Raycast extensions),
Extras V2 (a notes app and other apps).

**Out of Extras V1 (50b):** the zsh, once planned as the first extra. The installer offers it, so it is shell: `nagi login-shell`,
`default/zsh/` (`system.md`).

**Out of Extras V1 (48a):** the installers of packages, TUIs and web apps. The Nagi menu opens
them, so they are shell: `nagi install | remove | update` (`system.md`, "Installers").

## The extra applets (decision pending)

Docker, Tailscale, GitHub, LocalSend, Agents and removable media are in `applets/<id>/`
(and `bin/nagi-extra-applets.mjs`), not in `extras/`, until that is decided: they are optional already (loaded
only when their tool exists, `requires`), but the shell names them in `bin/nagi` (`nagi
docker|tailscale|github|localsend|agents|media`), `default/nagi/bar.json`, `nagi doctor`
(orphan streams) and the fake system. Moving them needs an applet lookup in `extras/<id>/applets/`
(BarConfig, LockView, `nagi applet`) and their commands as `extras/<id>/bin/nagi-*`. Proposed
for Extras V1.
