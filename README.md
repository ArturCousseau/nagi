<img src="docs/images/nagi-overview.jpg" alt="Nagi overview: a grid of its parts (applets, dock, workspaces, alt-tab, capture, wallpapers, OSD, doctor and lock screen) around the Nagi wordmark on a sunset wallpaper" width="100%">

*A render of the design, not a screenshot.*

# Nagi (凪)

凪, *nagi*: the wind stopped, a calm sea.

A personal Linux desktop: Hyprland (Lua config), a shell written in Quickshell (QML/JS) and
the `nagi` command line. Inspired by [Omarchy](https://omarchy.org), not a fork: it doesn't
use or need Omarchy.

## Two parts, one repo

- **nagi-shell**: everything Nagi needs to work. The interface (top bar and its applets,
  dock, launcher menu, alt-tab, overview, OSD, lock screen, settings, greeter, polkit agent),
  the theme and wallpapers, and the base: the installer, the Hyprland config, `nagi doctor`,
  `nagi-update`, snapshots and the `nagi` CLI. Each app can be set to always open floating or tiled
  (ctrl T on it in the launcher, or `nagi app mode`).
- **nagi-extras**: everything optional, in [`extras/`](extras/README.md). The shell works
  without any extra; an extra may use the shell's commands, never the reverse.
  The extra bar applets (Docker, Tailscale, GitHub, LocalSend, Agents, Removable media) are
  in development and come switched off; for now they are in `applets/`, with the shell's.

## Milestones

- **Shell V1**: what exists today, reviewed. Tagged v1.0, when the repo goes public.
- **Extras V1**: the extra bar applets.
- **Shell V2**: new Settings and launcher.
- Later: **Shell V3** (skills and agents, Raycast extensions) and **Extras V2** (a notes app
  and other apps).

## Status

Work in progress, in daily use on one laptop.

## Requirements

- [CachyOS](https://cachyos.org), installed with **Btrfs + Limine** (for snapshots).
- Hyprland with the Lua config (0.57 or later) and Quickshell 0.3. The installer
  installs them, with the rest of [`packages.txt`](packages.txt) and
  [`packages-aur.txt`](packages-aur.txt).

## Installation

1. Install CachyOS (x86_64): in its installer choose **No Desktop** and, for snapshots, **Btrfs + Limine**.
2. Restart, log in on the text screen, and connect: a cable just works; for Wi-Fi run `nmtui`.
3. Run

   ```bash
   curl -fsSL https://raw.githubusercontent.com/ArturCousseau/nagi/main/boot.sh | bash
   ```

   It shows what it found and what it will do before it changes anything. After **Install** it asks for your
   password once, makes a snapshot, and installs everything. If it stops, run the same command again: it goes on from there.
4. Restart and log in on Nagi's login screen. The first time, a window helps you choose your apps (browser, files, editor, viewers) and the
   terminal's shell: Zsh with Nagi's prompt, or Fish or Bash as they come. **Later** closes it; `nagi welcome` opens it again.

`nagi doctor` tells what is missing. The whole output of the installation is in `~/.local/state/nagi/install.log`.

### Updating

```bash
nagi update                 # the system and Nagi, together
nagi update nagi            # only Nagi
nagi update nagi --undo     # back to the version of Nagi before; again, forward
```

Also in the 凪 menu, under Update. It lists what comes and asks before it changes anything, makes a snapshot where the system has them
(Btrfs + Limine), and keeps your settings, wallpapers and extras. If the new shell doesn't start, the version before comes back by itself.
To take the whole system back, choose a snapshot in Limine's menu. In a clone, Nagi itself is updated with `git pull`.

### Where it is

Nagi goes to `~/.local/share/nagi/app`. To work on it, clone this repository where you want it to stay and run `./install.sh` there
(`--dry-run` only shows what it would do).

**Tested on real hardware:** AMD graphics. NVIDIA is prepared (CachyOS's own driver, the variables it needs) but not tried yet;
Intel, laptops with two graphics cards and installing over Wi-Fi are not tested either.

## Themes

Four themes, two arrangements, each dark and light:

| | Dark | Light |
|---|---|---|
| **Shizuka**, quiet and compact | `nagi-shizuka` (the default) | `nagi-shizuka-light`: a day at sea |
| **Akane**, big numbers and the red sun | `nagi-akane` | `nagi-akane-light`: the same sun at dawn |

A theme changes colors, fonts, the wallpaper and the arrangement of the pieces, never what
they say or do.

- `nagi theme list | get` shows them and the one in use; `nagi theme set <id>` switches the
  shell live (Hyprland's borders too).
- Your own: `nagi theme new <name>` makes `~/.config/nagi/themes/<id>/theme.json`, a base
  theme plus what you change. The guide is [kit/themes.md](kit/themes.md): by hand, or with an
  agent (`nagi kit` prints a line to paste into one). `nagi theme preview` draws themes side by
  side in one HTML file.
- `nagi theme wallpaper <file> | none | default`: your own wallpaper stays when the theme
  changes; `default` goes back to the theme's.
- The login screen keeps a copy of the theme and the clock's format from when it was installed:
  after changing them, run `nagi greeter install` again (`nagi doctor` says when they differ).

## Good to know

- Pasting with the middle mouse button is off. Turn it on in Settings > Keyboard & input >
  Middle-click paste.
- On battery the computer suspends after 10 minutes without use; plugged in, never. Change
  it in Settings > Power.
- The interface and its dates are in English. The clock's format and the week's first day
  follow your system's locale (Settings > Date & time).
- `Print` captures the screen.

## The HYPR key (optional)

The launcher opens with `SUPER + SPACE`, the Nagi menu with `SUPER + SHIFT + SPACE`;
[docs/keys.md](docs/keys.md) has every key and Settings > Shortcuts changes them.

If you have one key that holds `CTRL + ALT + SUPER` together (Nagi calls it **HYPR**), the
launcher's six keys can live there and leave `SUPER` alone:

```
nagi keys scheme hyper    # HYPR + SPACE, HYPR + SHIFT + SPACE, HYPR + A, HYPR + SHIFT + V / D / S
nagi keys scheme super    # back to the defaults
nagi keys scheme          # which one is in use: super, hyper or custom
```

Any app can have a key: Settings > Shortcuts lists them all, or `nagi keys set app/<desktop-id> 'SUPER + O'`. It goes
to the app's window, or opens it.

The shortcuts are drawn with one "HYPR" key only while that scheme is in use. A key you changed
or turned off yourself stays as it is. To make Caps Lock that key, with
[keyd](https://github.com/rvaiya/keyd) (Nagi does not install or configure it), an example
`/etc/keyd/default.conf` (not shipped, not tested here):

```
[ids]
*

[main]
capslock = layer(hyper)

[hyper:C-A-M]
```

Your keyboard layouts are in Settings > Input and your monitors in Settings > Displays; the
defaults are `us` and Hyprland's automatic placement. Anything the pages don't cover goes in
`~/.config/hypr/user.lua` (start from `default/hypr/user-template.lua`).

## Developing

Releases leave out the tests and the development tools. To change Nagi itself, run `nagi dev setup`:
it clones the full repository (to `~/nagi`, after asking) and says what is left to do. If you cloned this
repository, you have it all. Then read
[CONTRIBUTING.md](https://github.com/ArturCousseau/nagi/blob/main/CONTRIBUTING.md).

## A note before you try it

Nagi is a personal project, made in my free time. It is developed with AI (Claude Code),
and it is tested only on my own machine. It comes without any promise of support: issues
and ideas are welcome, but I may not get to them.

## Known issues

- A screenshot can rarely show another workspace. The image comes wrong from Hyprland's
  screencopy (grim). Wait a second after switching workspaces and check the preview.
- The extra applets are work in progress and off by default.

## License

- **Code:** [MIT](LICENSE).
- **Brand and wallpapers** (`branding/`, `default/wallpapers/`):
  [CC BY-SA 4.0](branding/LICENSE), © 2026 Artur Cousseau. How to credit:
  [branding/README.md](branding/README.md#license).

Third-party material (bundled fonts and adapted code) keeps its own license: see
[THIRD_PARTY.md](THIRD_PARTY.md).
