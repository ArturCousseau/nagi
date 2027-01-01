# Nagi branding

凪 = the frame of "wind" (几) with "stop" (止) inside: **the wind stopped**, a calm sea.
Spec: the identity document of the project (the three logos below). Nagi's red stamp (`#db4b4b`) is the
only accent of the interface; nothing in these files changes that.

| File | What | Use it | Don't |
|---|---|---|---|
| `symbol.svg` | logo 1: the frame and a horizon line inside. 64 × 64 grid, stroke 4, square caps, mitered joins, no fill, `currentColor` | launcher icon, bar, favicon, `nagi doctor`, repo avatar. Works down to 16 px | fill it, round its corners, add the glitch below 64 px |
| `symbol-16.png` … `symbol-512.png` | the symbol in `#c0caf5` (`color.fg` of nagi-shizuka), transparent: 16, 24, 32, 48, 64, 128, 256, 512 | where an SVG can't go (icons, avatars). Dark backgrounds | put it on a light background: use the SVG with a dark `color` |
| `emblem.svg` | the "commercial" logo: sun, horizon and reflection in bands, **ocean** palette (`#b4f9f8 #7dcfff #7aa2f7 #3d59a1 #394b70`) | wallpaper, greeter, site. From about 48 px | use below 48 px (use the symbol) |
| `emblem-light.svg` | the same for light backgrounds (`#7dcfff #2ac3de #2e7de9 #3d59a1 #283457`) | light backgrounds | put it on dark |
| `wordmark.svg`, `wordmark.png` (1280 px) | retro badge V3: hinomaru sun setting on a calm sea, "nagi" straight, no stars. Text is outlines (Titan One, OFL, `THIRD_PARTY.md`): no font needed | README header, banners, posts, slides | retype it with a font, change the sun's color (`#db4b4b`) |
| `ascii.txt` | the symbol in half blocks | `nagi doctor`, fastfetch | |
| `logo.txt` | "nagi" in blocks, 40 × 9 characters, for a terminal: the text's color, its first two lines (the dot of the i) in the terminal's red | the installer, and each `nagi` command that installs, removes, updates or sets up | color the rest of it, redraw it in a command: the three drawers read this file |

Other emblem palettes in the identity document (dusk, night) are not files: use them only by asking.
In the shell the symbol is drawn by `shell/components/NagiSymbol.qml` in `color.fg`, never in the old
blue (`#7dcfff`). The glitch (a copy shifted 1.2 px in `#f7768e`, opacity 0.55) is for large sizes only
and isn't in the files.

`wordmark.svg` and `ascii.txt` come from [`dev/branding/build.mjs`](https://github.com/ArturCousseau/nagi/blob/main/dev/branding/build.mjs) (needs the Titan One file and
`opentype.js`; neither is kept in the repo). The rest is plain SVG.

The wallpapers (`default/wallpapers/`, sources in [`src/`](https://github.com/ArturCousseau/nagi/tree/main/default/wallpapers/src)) are brand art too and follow the same license.

## License

These files and the wallpapers are © 2026 Artur Cousseau, under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode) (full text in `LICENSE` here).
The project's code is MIT. You may:

- use them, also commercially;
- adapt them;
- redistribute them, original or adapted,

as long as you give credit, link the license, say what you changed, and publish your adaptations
under the same license.

Suggested credit (for an adaptation, add what changed):

> Nagi (凪) artwork © 2026 Artur Cousseau, licensed under CC BY-SA 4.0
> (https://creativecommons.org/licenses/by-sa/4.0/).
