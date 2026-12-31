# Nagi kit: instructions for agents

Nagi (凪) is a desktop: Hyprland, a Quickshell shell and the `nagi` command, in use now on the
machine you are helping with. This kit changes its looks. Today it covers **themes** only.

## Two layers

- **Hama** (浜, "use what's there"): a theme in `~/.config/nagi/themes/<id>/theme.json`, made
  only of what Nagi already offers. It survives `nagi update`.
- **Oki** (沖, "build what isn't"): changing the code in `shell/`.

**Always start in Hama.** If it can't do what was asked, say what is missing and why, and
**ask before going to Oki**. Oki starts with `nagi dev setup` and the clone's `AGENTS.md`;
never edit the installed files.

## What to read

Paths are in this folder unless they start with `../` or `~`.

| The request is | Read |
|---|---|
| colors, a light or dark theme, accents | `themes.md`: "Colors" |
| fonts | `themes.md`: "Fonts" |
| the bar, windows, gaps, corners, blur | `themes.md`: "The bar", "Windows" |
| wallpaper, lock screen | `themes.md`: "Wallpaper and lock screen" |
| "make it look like…", a different arrangement | `themes.md`: "How a theme works", "Arrangements" |
| what a theme changes, how to see a screen | `themes.md`: "Every screen a theme changes" |
| something is wrong or didn't change | `themes.md`: "Check", "Common mistakes" |
| undo | `themes.md`: "Undo" |
| a value not in the guide | `../themes/nagi-shizuka/theme.json`, `../themes/nagi-akane/theme.json` |
| not about themes | say the kit doesn't cover it yet; `nagi help` lists what the command does |

## Previews

Run `nagi kit preview` first. What the person says in their request wins over it.

| It says | Do |
|---|---|
| `on` | draft, show the preview, wait for their choice, then make the theme |
| `ask` | ask whether they want to see previews first |
| `off` | make the theme directly |

A draft goes in a temporary folder, one folder per variation. For an open request ("something
calm and green") make 2 or 3 variations; for a precise one, one.

```sh
d=$(mktemp -d); mkdir "$d/a" "$d/b"
# write "$d/a/theme.json" and "$d/b/theme.json" (each with "name" and "base")
nagi theme preview "$d/a" "$d/b" --out "$d/preview.html" --open
```

Show the person the file. If you have a canvas or panel that shows HTML, show the same file
there (then leave out `--open`). Read the warnings the command prints and fix hard-to-read
text before showing. Don't install a theme to show a draft.

## Making the theme

1. `nagi theme get`: note the theme in use, so you can go back.
2. Copy the chosen draft's folder to `~/.config/nagi/themes/<id>/`. If it exists, don't
   overwrite it: use another id, or ask.
3. `nagi theme check`: no errors. Fix each contrast warning, or say why it stays.
4. Say you are about to change the theme in use and **wait for an ok**, also with previews
   `off`. Then `nagi theme set <id>`, and `nagi theme check` once more.
5. Say what you changed, where the file is and how to go back.

## Never

- Change the wallpaper the person chose (`nagi theme wallpaper …`), even if it hides the theme's.
- Use a font or picture from elsewhere without a license that allows it, kept beside the file.
  Never copy a brand's logo, mascot or art: a reference is for inspiration.
- Edit anything inside Nagi's installation (the folder above this one).
- Run `sudo` or a package manager. Give the person the command.
- Run `nagi power confirm`, `nagi system …`, `nagi lock …` or `loginctl`: they lock or end
  the session. Look at those screens in the preview.
- Change monitors, Wi-Fi, Bluetooth, audio, power profile or default apps.
- Edit `~/.config/hypr/` or an app's own config without asking. `nagi theme apps` edits GTK
  and Qt files: ask first.
- Delete or overwrite the person's files. Ask for or type a password.
