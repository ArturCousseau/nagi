**Read when** you touch the extra applets (Docker, Tailscale, GitHub, LocalSend, Agents,
removable media), `bin/nagi-extra-applets.mjs` or their `nagi` commands.

# Extra applets (36a)

The panels follow the grammar of 35b (`AppletPanel`).
Each is `applets/<id>/` (pure parsing in `js/data.js`, shared by the panel and the CLI),
in the right section's collapsible zone, **off by default since 41d** (not in `default/nagi/bar.json`).
**GitHub is done (67a)** and the model for the others, which are still `"status": "wip"` in the manifest
(redone one by one in the Extras V1 milestone; code, tests and commands stay). They stay in `applets/` (`extras.md`). An applet that is not in `bar.json` has no slot: no backend poll or stream
runs. Loaded only when its tools exist
(`requires`). `nagi applet disable|enable <id> right`.

| Applet (kanji) | requires | data (backend) | footer |
|---|---|---|---|
| docker 箱 | docker | stream: `nagi docker watch` | Logs… |
| tailscale 繋 | tailscale | poll 10 s: `nagi tailscale status` | Admin console |
| github 版 | gh | poll 300 s: `nagi github status` | Mark all read · Open on GitHub |
| localsend 送 | localsend | poll 15 s: `nagi localsend status` | Open received folder · Open LocalSend |
| agents 機 | claude | poll 30 s: `nagi agents status` | none |
| media 盤 | udisksctl, lsblk | stream: `nagi media watch` | Eject all (asks first) |

- **Polling:** `settings.batteryFactor` (3) multiplies a poll applet's interval on battery.
  Opening a panel, and any `nagi` command that changes something (IPC `appletRefresh`),
  reads at once.
- **Streams end with the shell** (38a): the unit's `KillMode=process` stops only the shell, so
  `bin/nagi` execs each `watch` under `setpriv --pdeathsig TERM`, its sources too (`docker
  events`, `udisksctl monitor`, `findmnt --poll`), and the node side stops when its parent
  changes. A new stream does the same. `nagi doctor` (`orphans`) names any left, with the `kill`.
- **Commands:** `nagi docker list|start|stop|logs|watch`, `nagi tailscale
  status|up|down|exit-node|ssh|copy-ip`, `nagi github
  status|read <id>|read-all [--before <ISO>]`, `nagi localsend
  status|open|folder`, `nagi agents status`, `nagi media list|mount|unmount|eject|watch`
  (`nagi media play-pause|next|previous` stay the players'). `--json` on data and actions.
- **Dialogs:** "Eject all" and GitHub's "Mark all read" (neither destructive: nothing is deleted).
  Stop, exit node and up / down don't ask.
- **Docker:** with `docker.socket` listening and `docker.service` inactive, nothing is
  asked (a request would start the daemon).
- **Switching Tailscale off** (37a): the panel runs `nagi tailscale connections` first (`ss`
  established TCP between this device's tailnet addresses and a machine's) and asks only
  when there is one, or when it can't tell; the dialog is destructive (red button, focus on
  Cancel): an Enter by mistake would end an SSH session. Not seen: Tailscale SSH (served by tailscaled),
  UDP, subnet routes. `nagi tailscale down` itself never asks.
- **Tailscale:** up / down / exit node need, once, `sudo tailscale set --operator=$USER`.
- **GitHub** (67a): `gh`'s own sign-in; no token is read or printed.
  - Four queries at once, 50 items each, each on its own: `review` and `issues` (assigned to me) from `gh
    search`, `notifications` (only the unread ones), `mine` from a GraphQL search (for the checks). One that fails
    is in `errors` (`{ "mine": "HTTP 502" }`) and its section says so; `error`, exit 1 and the grey icon only when all
    fail. The JSON has the whole lists; the panel cuts at 5 ("N more on GitHub"). 50 is shown as "50+".
  - `until`: the newest unread one's `updated_at` and 1 s, GitHub's clock, never the machine's. "Mark all read"
    sends the one that was on the screen at the click (`read-all --before`), so what arrives later stays unread.
  - Marking read can't be undone. ✓ runs `nagi github read <id>` and the row goes only when the next
    reading says so; a click opens the page and marks, two detached commands. The commands never ask; the panel
    asks for "Mark all read". **Never run `read`, `read-all`, a PATCH or a PUT on a real account in a test.**
  - Dot: unread, or a review asked of me. `color.dangerText` only on "checks ✕", never on the title.
- **LocalSend:** no CLI or control API; only what its `shared_preferences.json` says
  (alias, destination, receive history) and whether the process runs. Never read or print
  the rest of that file (it holds the app's private key).
- **Agents, source of each number:**
  - open sessions: `~/.claude/sessions/<pid>.json` (cwd, start, busy/idle), kept only if
    that pid is alive with the same start time; title and model from the session's
    transcript;
  - "today" (since local midnight): the `usage` of assistant lines in
    `~/.claude/projects/**/*.jsonl`, once per message id + request id. Tokens = input +
    output + cache writes; cache reads apart; sessions = distinct session ids;
  - Codex (only with `~/.codex`): processes named `codex`, and the last
    `total_token_usage` of today's rollouts. Never checked against a real Codex.
  - This machine only; no limits or percentages (nothing local says them).
- **Removable media:** only volumes of drives that are removable / hotplug / USB and hold
  no system mount or swap; `mount|unmount|eject` refuse any other device. Locked (LUKS)
  volumes aren't listed.
- **Tests:** `tests/system/extra-applets-cli.test.mjs`; shims `tests/fake-bin/{docker,tailscale,ss,
  gh,lsblk,udisksctl,localsend,claude,ssh}`, files `tests/fake-home.mjs`.
