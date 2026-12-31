# Nagi's wallpapers

Offered in Settings > Appearance and by `nagi theme wallpaper --list`. Each theme has its own
(`themes/<id>/theme.json` `wallpaper`: Shizuka `nagi-horizon-ocean`, Akane `nagi-sun-akane`, Shizuka Light
`nagi-horizon-day`, Akane Light `nagi-sun-dawn`),
shown while the user has chosen none; `default/nagi/settings.json` has the last fallback.

- [`src/<name>.svg`](https://github.com/ArturCousseau/nagi/tree/main/default/wallpapers/src): the approved art, 1920x1080, as delivered. `<name>` is `nagi-<concept>-<palette>`.
- [`src/<name>.mjs`](https://github.com/ArturCousseau/nagi/tree/main/default/wallpapers/src): art drawn by code, for what SVG can't keep the same in every renderer (the
  grain of `nagi-sun-akane`, Nagi Akane's own). `draw(width, height)` gives the pixels; fixed seed.
  `nagi-sun-dawn` is that drawing in other colors, its pale sky dithered (a fixed 4x4 pattern) so it shows no arcs.
- `<name>/<width>x<height>.png`: 1920x1080, 2560x1440, 3440x1440. Generated, never edited by hand:
  [`dev/bin/nagi-dev wallpapers`](https://github.com/ArturCousseau/nagi/blob/main/dev/bin/nagi-dev) (needs `rsvg-convert`, from `librsvg`, in `packages-dev.txt`; a few minutes, the `quiet` ones are slow).

- `lock/<name>/<width>x<height>.png`: another picture of the same art (44d: Akane's lock screen, the
  sun bigger and lower, as the canvas has it). The same script writes it (`variants` in
  [`src/nagi-sun-akane.mjs`](https://github.com/ArturCousseau/nagi/tree/main/default/wallpapers/src)), in the same sizes. Not offered as a wallpaper to choose: the lock
  screen uses it only while the user has chosen no wallpaper of their own.
- `greeter/<name>/<width>x<height>.png`: a third picture (44f: Akane's login screen, the sun in the
  middle with the form inside it). Same script, sizes and license. The greeter's installed copy
  carries this folder and `LICENSE` (`install/greeter-files.sh`); it never shows the user's own.

The PNGs are versioned (about 18 MB in all: the dawn's nine 9.6 MB, Akane's nine 7.6 MB), so installing and updating render nothing.

A new concept also needs its anchor in [`dev/wallpapers.mjs`](https://github.com/ArturCousseau/nagi/blob/main/dev/wallpapers.mjs) (where its pieces sit on a wider screen).

License: © 2026 Artur Cousseau, CC BY-SA 4.0, like the rest of the brand art: `LICENSE` here, full
text and suggested credit in `branding/` (`LICENSE`, `README.md`).
