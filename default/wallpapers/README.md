# Nagi's wallpapers

Offered in Settings > Appearance and by `nagi theme wallpaper --list`. The default is
`nagi-horizon-ocean` (`default/nagi/settings.json`).

- `src/<name>.svg`: the approved art, 1920x1080, as delivered. `<name>` is `nagi-<concept>-<palette>`.
- `<name>/<width>x<height>.png`: 1920x1080, 2560x1440, 3440x1440. Generated, never edited by hand:
  `dev/bin/nagi-dev wallpapers` (needs `rsvg-convert`; a few minutes, the `quiet` ones are slow).

The PNGs are versioned (under 1 MB in all), so installing and updating render nothing.

A new concept also needs its anchor in `dev/wallpapers.mjs` (where its pieces sit on a wider screen).

License: © 2026 Artur Cousseau, CC BY-SA 4.0, like the rest of the brand art: `LICENSE` here, full
text and suggested credit in `branding/` (`LICENSE`, `README.md`).
