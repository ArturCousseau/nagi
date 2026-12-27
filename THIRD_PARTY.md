# Third-party material

## Fonts (`shell/fonts/`)

All bundled fonts are under the SIL Open Font License 1.1. Each folder carries
its own `OFL.txt`. Loaded at runtime with `FontLoader` (see `shell/Theme.qml`).

| Font | Files | Source | Version | License |
|---|---|---|---|---|
| Departure Mono | `departure-mono/DepartureMono-Regular.otf` | [rektdeckard/departure-mono](https://github.com/rektdeckard/departure-mono), release [`v1.500`](https://github.com/rektdeckard/departure-mono/releases/tag/v1.500) (`DepartureMono-1.500.zip`, sha256 `bf3e4805…c5c3a`) | 1.500 | OFL 1.1, © 2022–2024 Helena Zhang |
| JetBrains Mono | `jetbrains-mono/JetBrainsMono-Regular.ttf` (400) | [JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono), release [`v2.304`](https://github.com/JetBrains/JetBrainsMono/releases/tag/v2.304) (`JetBrainsMono-2.304.zip`, sha256 `6f6376c6…f7bbf`) | 2.304 | OFL 1.1, © 2020 The JetBrains Mono Project Authors |
| Shippori Mincho | `shippori-mincho/ShipporiMincho-Medium.ttf` (500), `ShipporiMincho-Bold.ttf` (700) | [google/fonts `ofl/shipporimincho`](https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/shipporimincho) at commit `5026800714d07231937d92eb4cceabf06e05d74e` | font revision 3.110 | OFL 1.1, © 2021 The Shippori Mincho Project Authors |
| Zen Kaku Gothic New | `zen-kaku-gothic-new/ZenKakuGothicNew-Regular.ttf` (400), `ZenKakuGothicNew-Medium.ttf` (500) | [google/fonts `ofl/zenkakugothicnew`](https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/zenkakugothicnew) at commit `5026800714d07231937d92eb4cceabf06e05d74e` | font revision 1.002 | OFL 1.1, © 2022 The Zen Kaku Gothic Project Authors |

Downloaded on 2026-11-29 (JetBrains Mono: 2026-12-03). The files are unmodified.

## Brand lettering (`branding/wordmark.svg`)

The wordmark's "nagi" is the outline of **Titan One** (`TitanOne-Regular.ttf`) converted to paths by
[`dev/branding/build.mjs`](https://github.com/ArturCousseau/nagi/blob/main/dev/branding/build.mjs); no font file is kept in the repo and none is loaded at runtime.

| Font | Source | Version | License |
|---|---|---|---|
| Titan One | [google/fonts `ofl/titanone`](https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/titanone) at commit `5026800714d07231937d92eb4cceabf06e05d74e` (`TitanOne-Regular.ttf`, sha256 `563ff6de…`) | as in that commit | OFL 1.1, © 2011 Rodrigo Fuenzalida (Reserved Font Name "Titan") |

The wordmark uses the text converted to outlines, which the OFL permits in artwork. That doesn't
change the font's license: Titan One stays under the OFL 1.1, and the CC BY-SA 4.0 of the wordmark
(`branding/LICENSE`) covers Nagi's artwork, not the font. Downloaded on 2026-12-07. The shapes were
only converted, not edited; the Reserved Font Name is not used as a font name.

## Not bundled

Installed from `packages.txt` / `packages-aur.txt`, each under its own license: Hyprland,
Quickshell, hyprmoncfg (`hyprmoncfg-bin`), the Gruvbox-Plus icon theme (and Papirus, optional), adw-gtk3,
and the rest of the list. Nothing of them is copied into this repo.

## Adapted code

In the dock, two pieces follow the design of the magnification follower in
[thepathless/omadock](https://github.com/thepathless/omadock) (MIT): the same structure
(a pointer value cushioned per event by a time-based decay, a rest timer that eases the
last pixels out, a separate ease for how much of the effect shows) and the same names for
its parts (`tracking`, `presence`, `tau`, `rest`, `settle`). The code is rewritten, with
extra parts of its own (`hold`, `reset`, durations from tokens), but it is treated as derived.

| Nagi file | What |
|---|---|
| `shell/dock/MagnifyFollower.qml` | the follower as a whole |
| `shell/dock/js/magnify.js` | `follow()`: the decay step and its 1..50 ms clamp |

Both files carry the notice below. License of the original:

```
MIT License

Copyright (c) 2026 thepathless

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The prompt of Nagi's zsh, `default/zsh/prompt.zsh`, is cut down from `config/p10k-lean.zsh` of
[romkatv/powerlevel10k](https://github.com/romkatv/powerlevel10k) (MIT), as its wizard writes it. The file carries
the notice; Powerlevel10k itself is a package, not in this repo. License of the original:

```
Copyright (c) 2009-2014 Robby Russell and contributors (see https://github.com/robbyrussell/oh-my-zsh/contributors)
Copyright (c) 2014-2017 Ben Hilburn <bhilburn@gmail.com>
Copyright (c) 2019 Roman Perepelitsa <roman.perepelitsa@gmail.com> and contributors (see https://github.com/romkatv/powerlevel10k/contributors)

MIT LICENSE

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Reviewed, not derived

Nagi's code was compared line by line (runs of five lines) against omadock, Omarchy and
omarchy-hyprmoncfg. The only matches are boilerplate: QML imports, the Quickshell popup
anchor properties, a `MouseArea` and a layer mask for rounded images. The dock's other files,
the window thumbnails (`shell/components/thumbnails/`) and the capture and recording commands
(`bin/nagi-capture.mjs`) were also checked by structure and names: a similar role and the
usual `Dock*` names, but different contents, so they are Nagi's own. The Nagi menu, the
monitor settings and the bar applets share nothing with those projects beyond the toolkit's API.

[Omarchy](https://omarchy.org) (MIT, © David Heinemeier Hansson) and omarchy-hyprmoncfg
(MIT, © 2026 Carmine Paolino) were read to learn; none of their code or scripts is in this repo.
The app-id spellings in [`tests/dock/badges.test.mjs`](https://github.com/ArturCousseau/nagi/blob/main/tests/dock/badges.test.mjs) and some default dock timings
([`docs/agents/tokens.md`](https://github.com/ArturCousseau/nagi/blob/main/docs/agents/tokens.md)) are values observed in omadock: facts, not expression.

## Icons (`shell/icons/icons.json`)

The icons are Nagi's own drawings. They came out of the project's design canvas, were
redrawn in a 24 px box and not traced, and were compared against Lucide: no path is the same.
They are under the repo's license.

## Emoji data (`shell/launcher/extensions/emoji/data.json`)

The launcher's Emoji extension (45d) embeds names, groups, skin-tone variants and keywords built by
[`dev/emoji/build.mjs`](https://github.com/ArturCousseau/nagi/blob/main/dev/emoji/build.mjs) from two Unicode files (not kept in the repo; the generator takes them as arguments).

| Data | Source | Version | License |
|---|---|---|---|
| Emoji names, groups, sequences | [`emoji-test.txt`](https://www.unicode.org/Public/emoji/latest/emoji-test.txt) (Unicode Emoji Keyboard/Display Test Data, UTS #51), sha256 `8f3735cda1f92a779d78af67cf86066bb1f07143dc22f2ac29394d9bc57ab21a` | Emoji 18.0, file dated 2026-04-30 | Unicode License v3 (© 2026 Unicode, Inc.) |
| Keywords (English annotations) | [unicode-org/cldr](https://github.com/unicode-org/cldr) tag `release-49`, `common/annotations/en.xml`, sha256 `14d0e9bb5003c085250df4ac7bd7ba1e26d92e74174d7a3a2f42dc16e07fb155` | CLDR 49 | Unicode License v3 (SPDX `Unicode-3.0`, © 1991–2026 Unicode, Inc.) |
| Countries by hour cycle and first day of the week (`shell/js/clock.js`, 49c) | CLDR's `timeData` and `weekData`, read through Node's `Intl` | CLDR 48 | Unicode License v3 |

The license text is in `shell/launcher/extensions/emoji/LICENSE-unicode.txt`. Downloaded on 2026-12-19.
The data is reshaped (a compact JSON; skin-tone variants kept with their base emoji), the words are unchanged.
The emoji *pictures* are the system's font (Noto Color Emoji on this setup); none is bundled.
