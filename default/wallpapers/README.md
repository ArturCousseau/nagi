# Nagi's wallpapers

Offered in Settings > Appearance and by `nagi theme wallpaper --list`. Each theme has its own
(`themes/<id>/theme.json` `wallpaper`: Shizuka `nagi-horizon-ocean`, Akane `nagi-sun-akane`),
shown while the user has chosen none; `default/nagi/settings.json` has the last fallback.

- `src/<name>.svg`: the approved art, 1920x1080, as delivered. `<name>` is `nagi-<concept>-<palette>`.
- `src/<name>.mjs`: art drawn by code, for what SVG can't keep the same in every renderer (the
  grain of `nagi-sun-akane`, Nagi Akane's own). `draw(width, height)` gives the pixels; fixed seed.
- `<name>/<width>x<height>.png`: 1920x1080, 2560x1440, 3440x1440. Generated, never edited by hand:
  `dev/bin/nagi-dev wallpapers` (needs `rsvg-convert`; a few minutes, the `quiet` ones are slow).

The PNGs are versioned (under 1 MB in all), so installing and updating render nothing.

A new concept also needs its anchor in `dev/wallpapers.mjs` (where its pieces sit on a wider screen).

License: © 2026 Artur Cousseau, CC BY-SA 4.0, like the rest of the brand art: `LICENSE` here, full
text and suggested credit in `branding/` (`LICENSE`, `README.md`).
