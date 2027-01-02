<img src="docs/images/shizuka.jpg" alt="The Nagi desktop in its default theme, Shizuka: a blue sun on the horizon of a dark sea, a small terminal at its left, the bar on top with the audio panel open, the dock below" width="100%">

# Nagi (凪)

A quiet Linux desktop for CachyOS: Hyprland for the windows, a shell of its own written in Quickshell (bar, dock,
launcher, settings, lock and login screens), and one command, `nagi`, behind all of it. Inspired by
[Omarchy](https://omarchy.org), not a fork: it doesn't use or need Omarchy.

*Nagi* is the calm when the wind stops and the sea goes flat.

> [!WARNING]
> **Tested only on my own laptop (AMD, CachyOS). It hasn't been tried on other machines yet; NVIDIA and Intel are prepared, not tested.**
>
> The installer changes the system: packages, the login screen, services. Use a new installation or a test machine.
> It makes a snapshot first where the system can have one (Btrfs + Limine).

It is a personal project, made in my free time and developed with AI (Claude Code). It comes without any promise of support.

## What it has

- **A launcher** for apps, files, the clipboard history, emoji, sums and Nagi's own menu (`SUPER + SPACE`).

  <img src="docs/images/launcher.jpg" alt="The launcher open over the desktop, with its list of commands" width="720">

- **An overview** of windows and workspaces, where you drag windows to swap, move and resize them (`SUPER + TAB`).

  <img src="docs/images/overview.jpg" alt="The overview: four workspaces in a row and the windows of the first one below" width="720">

- **Settings** for the desktop and the system: displays, sound, network, power, and a key for any app (`SUPER + I`).

  <img src="docs/images/shortcuts.jpg" alt="The Shortcuts page of the settings, with the keys of the default apps" width="720">

- **Lock and login screens** in the same look.

  <img src="docs/images/lock.jpg" alt="The lock screen: a large clock, the user's name and the password field" width="720">

- **Screenshots and screen recording**, notifications, and panels in the bar for audio, battery, Bluetooth, Wi-Fi and the calendar.

## Requirements

- An x86_64 computer with [CachyOS](https://cachyos.org), installed with **No Desktop**. Nagi doesn't install beside another desktop.
- **Btrfs + Limine**, both in CachyOS's installer, if you want snapshots. Without them Nagi installs, but there is no snapshot to go back to.
- 10 GB free and an internet connection.

Hyprland 0.57, Quickshell 0.3 and the rest of [`packages.txt`](packages.txt) and [`packages-aur.txt`](packages-aur.txt)
come with the installer.

## Installation

1. Install CachyOS as above, restart and log in on the text screen. A cable just works; for Wi-Fi run `nmtui`.
2. Run

   ```bash
   curl -fsSL https://raw.githubusercontent.com/ArturCousseau/nagi/main/boot.sh | bash
   ```

   It shows what it found and what it will do, and changes nothing before you choose **Install**. If it stops, run the same
   command again: it goes on from there. To only look: `… | bash -s -- --dry-run`.

   It installs the newest [release](https://github.com/ArturCousseau/nagi/releases), or the `main` branch while there is none.
   For `main` itself, with what isn't released yet, end the command with `| NAGI_REF=main bash`.
3. Restart and log in on Nagi's login screen. The first time, a window helps you choose your apps and the terminal's shell.

Nagi lives in `~/.local/share/nagi/app`. `nagi doctor` tells what is missing; the installation's whole output is in
`~/.local/state/nagi/install.log`.

## Updating and going back

```bash
nagi update                 # the system and Nagi, together
nagi update nagi            # only Nagi
nagi update nagi --undo     # back to the version of Nagi before; again, forward
```

It lists what comes, asks before it changes anything, makes a snapshot where the system has them, and keeps your settings.
If the new shell doesn't start when the update restarts it, the version before comes back by itself. To take the whole
system back, choose a snapshot in Limine's menu.

## Themes

| | Dark | Light |
|---|---|---|
| **Shizuka**, quiet and compact | `nagi-shizuka` (the default, at the top) | `nagi-shizuka-light` <br> <img src="docs/images/shizuka-light.jpg" alt="Shizuka Light: a pale sun over a grey-blue sea, with the Wi-Fi panel open" width="400"> |
| **Akane**, big numbers and the red sun | `nagi-akane` <br> <img src="docs/images/akane.jpg" alt="Akane: a red sun setting on a black sea, with the audio panel open" width="400"> | `nagi-akane-light` <br> <img src="docs/images/akane-light.jpg" alt="Akane Light: the same sun at dawn, with the calendar open" width="400"> |

Change it in Settings > Appearance, or with `nagi theme set <id>`. The light and the dark one can take turns at two times
of the day: turn it on there, or with `nagi theme auto on`. To make your own, by hand or with an agent, see
[kit/themes.md](kit/themes.md), and [kit/applets.md](kit/applets.md) for an applet on the bar. The login screen keeps its own copy: after a change, run `nagi greeter install`.

## Main keys

| Keys | |
|---|---|
| `SUPER + SPACE` | Launcher |
| `SUPER + SHIFT + SPACE` | Nagi menu |
| `SUPER + RETURN` | Terminal |
| `SUPER + W` | Close window |
| `SUPER + TAB` / `ALT + TAB` | Overview / next window |
| `SUPER + 1` … | Go to a workspace; with `SHIFT`, take the window there |
| `SUPER + I` | Settings |
| `SUPER + CTRL + L` | Lock |
| `PRINT` | Screenshot |

All of them: [docs/keys.md](docs/keys.md). Settings > Shortcuts changes them. What the settings don't cover goes in
`~/.config/hypr/user.lua`.

## Limits and known issues

- Not tried on real hardware: NVIDIA, Intel, laptops with two graphics cards, and installing over Wi-Fi.
- Rarely, the shell (bar, dock, open panels) closes when a window ends while its live thumbnail is on the screen. It
  starts again by itself; your windows stay.
- The thumbnails in `ALT + TAB` and in the overview show windows opaque and with square corners, whatever the theme says.
- The interface is in English only.
- On battery the computer suspends after 10 minutes without use (Settings > Power), and pasting with the middle mouse button
  is off (Settings > Keyboard & input).

## What's next

First, real installations on other machines. Then the extra bar applets (Docker, Tailscale, LocalSend, Agents,
Removable media): they are here, unfinished and switched off. The first one, GitHub, is done: switch it on in Settings >
Bar & applets (it needs `gh`, signed in).

## Developing

`nagi dev setup` clones the full repository, with the tests and tools that releases leave out. Then read
[CONTRIBUTING.md](https://github.com/ArturCousseau/nagi/blob/main/CONTRIBUTING.md). Ideas and questions go to
[Discussions](https://github.com/ArturCousseau/nagi/discussions); issues are my own work list.

## License

- **Code:** [MIT](LICENSE).
- **Brand and wallpapers** (`branding/`, `default/wallpapers/`):
  [CC BY-SA 4.0](branding/LICENSE), © 2026 Artur Cousseau. How to credit:
  [branding/README.md](branding/README.md#license).

Third-party material (bundled fonts and adapted code) keeps its own license: see
[THIRD_PARTY.md](THIRD_PARTY.md).
