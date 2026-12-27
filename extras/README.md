# nagi-extras

Nagi has two parts in this one repo:

- **nagi-shell**: everything Nagi needs to work. The interface (bar and applets, dock,
  menu, alt-tab, overview, OSD, lock, settings, greeter, polkit), the theme and the
  wallpapers, and the base (`install.sh`, the Hyprland config, `nagi doctor`,
  `nagi-update`, snapshots, the `nagi` CLI). It is everything outside this folder.
- **nagi-extras**: everything optional. It lives here, one folder per extra.

## The rule

**The shell works without any extra.** An extra may use the shell's commands (`nagi …`),
its files and its theme. The shell never imports, sources or calls something inside
`extras/`, and never names an extra. It only looks in this folder.

[`tests/extras/boundary.test.mjs`](https://github.com/ArturCousseau/nagi/blob/main/tests/extras/boundary.test.mjs) fails when a file outside `extras/` (docs and Markdown
aside) has a path into an extra (`extras/<id>/…`) or calls an extra's command.

## An extra

```
extras/<id>/
├── extra.json            required: { "name": "…", "description": "…" }
├── bin/nagi-<command>    optional: executables, one per `nagi` command
└── …                     whatever else it needs (its own README, tests, files)
```

- `<id>` and `<command>` are lowercase words with hyphens (`[a-z0-9][a-z0-9-]*`).
- A folder without `extra.json` is not an extra.

## How an extra registers in the CLI

There is nothing to register. `bin/nagi` handles its own commands first. For a command it
doesn't know, it looks for `bin/nagi-<command>` in each extra and runs it with the rest of
the arguments and `NAGI_PATH` set (the repo, so the extra can call `"$NAGI_PATH/bin/nagi"`).

- **Where it looks:** the repo's `extras/<id>/`, then
  `~/.local/share/nagi/extras/<id>/` (`$XDG_DATA_HOME`). For the same id, the later folder
  wins.
- **A built-in command always wins.** An extra can't replace `nagi theme` or `nagi doctor`.
- `nagi extras list [--json]`: the extras found, each with its id, name, description,
  folder and commands.

With no extra, the list is empty and nothing else changes.

## Now

No extra exists yet. The first one is planned for Extras V1: a default zsh. (The installers,
`nagi install | remove | update`, are part of the shell.) The extra applets (Docker,
Tailscale, GitHub, LocalSend, Agents, removable media) are still in `applets/`: see
[`docs/agents/extras.md`](https://github.com/ArturCousseau/nagi/blob/main/docs/agents/extras.md).
