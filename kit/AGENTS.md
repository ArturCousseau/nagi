# Nagi kit: instructions for agents

Nagi (凪) is a desktop: Hyprland, a Quickshell shell and the `nagi` command, in use now on the
machine you are helping with. This kit covers two things: **themes** (how it looks) and
**applets** (what the bar shows).

## Two layers

- **Hama** (浜, "use what's there"): a theme in `~/.config/nagi/themes/<id>/`, an applet in
  `~/.config/nagi/applets/<id>/`, made only of what Nagi already offers. It survives `nagi update`.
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
| the bar's look, windows, gaps, corners, blur | `themes.md`: "The bar", "Windows" |
| wallpaper, lock screen | `themes.md`: "Wallpaper and lock screen" |
| "make it look like…", a different arrangement | `themes.md`: "How a theme works", "Arrangements" |
| what a theme changes, how to see a screen | `themes.md`: "Every screen a theme changes" |
| a theme is wrong or didn't change; undo | `themes.md`: "Check", "Common mistakes", "Undo" |
| a value not in the guide | the base's file, `../themes/<base>/theme.json` |
| something new on the bar, a panel | `applets.md`: "How an applet works", "Draft and preview", "Recipes" |
| an icon that Nagi doesn't have, a big number, columns | `applets.md`: "Draft and preview", "The last answer kept" |
| where an applet's data comes from, the person's options, secrets | `applets.md`: "none, poll or stream" |
| an applet's colors and parts | `applets.md`: "Looks" |
| an applet is gone, empty or stuck; undo | `applets.md`: "Check", "Common mistakes", "Undo" |
| a manifest field, the contract | `../applets/README.md` |
| which applets show, and their order | `nagi applet list`, `enable`, `move`, `disable` |
| neither | say the kit doesn't cover it yet; `nagi help` lists what the command does |

## Previews

Run `nagi kit preview` first. What the person says in their request wins over it.

| It says | Do |
|---|---|
| `on` | draft, show the preview, wait for their choice, then make it |
| `ask` | ask whether they want to see previews first |
| `off` | make it directly |

A draft goes in a temporary folder: a theme's in one folder per variation, an applet's in one file
per variation. For an open request ("something calm and green", "something for my battery") make 2
or 3 variations; for a precise one, one.

```sh
d=$(mktemp -d); mkdir "$d/a" "$d/b"
# themes: write "$d/a/theme.json" and "$d/b/theme.json" (each with "name" and "base")
nagi theme preview "$d/a" "$d/b" --out "$d/preview.html" --open
# applets: write "$d/a.json" and "$d/b.json", which only describe ("Draft and preview")
nagi applet preview "$d/a.json" "$d/b.json" --out "$d/preview.html" --open
```

Show the person the file. If you have a canvas or panel that shows HTML, show the same file
there (then leave out `--open`). Fix what the command warns about before showing. Asked for a
change, draft and show again. Don't install a theme or write an applet's code to show a draft.

## Making the theme

1. `nagi theme get`: note the theme in use, so you can go back.
2. Copy the chosen draft's folder to `~/.config/nagi/themes/<id>/`. If it exists, don't
   overwrite it: use another id, or ask.
3. `nagi theme check`: no errors. Fix each contrast warning, or say why it stays.
4. Say you are about to change the theme in use and **wait for an ok**, also with previews
   `off`. Then `nagi theme set <id>`, and `nagi theme check` once more.
5. Say what you changed, where the file is and how to go back.

## Making the applet

1. After the choice: `nagi applet new <id>`. It refuses an id that exists: take another, or ask.
2. Write the manifest, `Widget.qml`, `Panel.qml` and `backend.sh` to match the draft, starting
   from the nearest recipe. Delete the template's files you don't need.
3. `nagi applet check <id> --theme <id> --theme <id>` (the theme in use and one of the other kind, light
   or dark): no errors. Fix each warning, or say why it stays. **Look at the PNG it draws**: the bar and the
   panel, without data and with it, against the draft chosen. It runs the applet's code.
4. Anything to be seen that isn't as chosen (a text, a button, the arrangement): **show it again and
   wait for an ok before going on**. Don't leave it to be told at the end.
5. Say you are about to change the bar and **wait for an ok**, also with previews `off`. Then
   `nagi applet enable <id> <left|center|right>`.
6. `nagi applet list` says `loaded`, and `timeout 2 nagi shell log` has no warning about it. That
   command follows the log and never ends by itself: always give it a `timeout` (exit code 124 is expected).
7. Say what you made, where it is and how to undo it.

## Never

- Enable an applet without an ok, or write over an applet's folder that was there.
- Install what an applet's `requires` lacks: give the person the command.
- Run an action that changes the system only to test it: say it wasn't tested.
- Change the wallpaper the person chose (`nagi theme wallpaper …`), even if it hides the theme's.
- Use a font or picture without a license that allows it, kept beside the file. Never copy a
  brand's logo, mascot or art: a reference is for inspiration.
- Edit anything inside Nagi's installation (the folder above this one).
- Run `sudo` or a package manager. Give the person the command.
- Run `nagi power confirm`, `nagi system …`, `nagi lock …` or `loginctl`: they lock or end
  the session. Look at those screens in the preview.
- Change monitors, Wi-Fi, Bluetooth, audio, power profile or default apps.
- Edit `~/.config/hypr/` or an app's own config without asking. `nagi theme apps` edits GTK
  and Qt files: ask first.
- Delete or overwrite the person's files. Ask for, type or print a password or a token.
