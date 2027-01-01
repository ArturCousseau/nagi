**Read when** the task touches `branding/` (the logos), the Nagi symbol in the shell, the greeter's emblem, or the wordmark.

# Branding

`branding/README.md` has the files and the rules of use; the spec is the identity document (the three logos: symbol,
emblem, wordmark).

- **Symbol** `branding/symbol.svg` (stroke, `currentColor`): in the shell it is `components/NagiSymbol.qml`, drawn from the
  same path data in `Theme.color.fg` at `Theme.size.symbol` (16). Used by the bar's left end (`applets/system`) the top
  of the About page (`shell/settings/AboutView.qml`, `settings.heroSymbol` in `fgStrong`). `tests/components/branding.test.mjs` fails if the QML and the SVG
  paths differ: change both. Never the old blue.
- **Emblem** `branding/emblem.svg` (`emblem-light.svg` in a theme whose `scheme` is light, the preview's too): the greeter's blurred decoration (`shell/greeter/GreeterEmblem.qml`, tokens
  `greeter.emblem*`). The greeter's copy in `/usr/local/share/nagi-greeter` carries `branding/`
  (`install/greeter-files.sh`): a change here needs `nagi greeter install` (mine to run, it uses sudo).
- **Wordmark**: text converted to outlines (Titan One, OFL: `THIRD_PARTY.md`). Rebuilt by `dev/branding/build.mjs`
  (also `ascii.txt`); PNGs by `rsvg-convert`.
- **Logo for the terminal** `branding/logo.txt`: one file, read by the three drawers: `install/screen.sh` (the installer and, through
  `bin/nagi-ui.sh`, the day-to-day commands) and `bin/nagi-look.mjs` (Node: the steps). Where it shows and the common rules of those
  screens: `system.md`, "The look of the terminal screens".
- License of the files and the wallpapers: **CC BY-SA 4.0** (`branding/LICENSE`); the code is MIT. A new SVG gets
  the SPDX comment on its second line.
