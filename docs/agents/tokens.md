**Read when** the task touches how anything looks or moves: colors, fonts, sizes, spacing, durations, a new or changed token, or any QML view.

# Design tokens and UI rules

## Design tokens

Every color, font, size, radius, spacing and duration lives in `themes/<name>/theme.json`
and reaches QML only through `Theme`. No literals in QML. Check:
`rg -n '#[0-9a-fA-F]{6}' shell/` must print nothing. If the theme fails to load, use the
named color `magenta` so it's obvious, and log a warning. If it fails at startup, load
`themes/_fallback/theme.json` (same tokens; backgrounds magenta, text black) so the bar still shows up and stays readable.

| Token | Value | Use |
|---|---|---|
| `color.bg` / `bgAlt` | `#16161e` / `#1a1b26` | desktop, bar |
| `color.surface` / `surfaceAlt` | `#24283b` / `#292e42` | panels / open chip, focused item |
| `color.border` | `#3b4261` | empty blocks, inactive window border |
| `color.line` / `barLine` | `#3b4261` / `#292e42` | panel lines: dividers and the thin border round surfaces (`SurfaceBorder`) / the line under the bar. Akane: both `#23253a` |
| `color.fgStrong` / `item` | `#c0caf5` / `#c0caf5` | an item's name: `layout.focus` square's current / focused one / the others (`PanelItem`'s default tint). Akane `#eef1ff` / `#b7bfe2` |
| `color.valueTop` / `valueBottom` | `#c0caf5` / `#c0caf5` | the big number's vertical gradient (`ValueText`; the same two: no gradient). Akane: left to right (the canvas's 100deg, drawn horizontal), `#f3f5ff` up to 25% of the text's width, then to `#8d96c2`. Muted (`#8f97bd` → `#5c6389`): `valueMutedTop` / `valueMutedBottom` |
| `color.fg` / `fgMuted` / `fgSubtle` | `#c0caf5` / `#a9b1d6` / `#9aa5ce` | text |
| `color.off` / `offMuted` / `offDim` | `#737aa2` / `#565f89` / `#414868` | "turned off" grey |
| `color.active` / `activeFg` | `#db4b4b` / `#16161e` | stamp red, see below |
| `color.warning` | `#e0af68` | network needs login, Caps Lock |
| `color.charging` | `#9ece6a` | charging |
| `color.scrim` | `#000000` | screen behind system dialogs and the power menu, at `dialog.scrimOpacity` |
| `ansi.blue` / `magenta` | `#7aa2f7` / `#bb9af7` | only outside the shell (`nagi theme apps`: Qt's links); the rest of that palette is `color.*`. Not in `Theme`. No token is for one app's theme (`theme.md`) |
| `settings.thumbWidth` / `thumbHeight` / `thumbGap` | 151 / 85 / 12 | the wallpaper grid (Appearance): four across, the current one with the stamp in its corner |
| `font.display` | Shippori Mincho 500/700 | numbers, kanji, date/time |
| `font.text` | Zen Kaku Gothic New 400/500 | text |
| `font.mono` | Departure Mono, `NativeRendering` | nothing yet: the block bars take `Theme.font.blocks`, always the bundled Departure Mono (53b; a theme may change the four roles, `theme.md`). Pixel font: crisp only when the *physical* size is a multiple of 11 px (see `size.monoTarget`) |
| `font.monoSmall` | JetBrains Mono (bundled, `shell/fonts/jetbrains-mono/`) | small mono (the menu: commands, section labels, key caps), `size.monoSmall` |
| `size.monoSmall` | 11 | its size |
| `motion.launcherCopied` / `launcherRegrab` / `launcherUndo` | 1500 / 300 / 5000 | ms: the launcher's footer notice ("Copied", an action's); after a drag that came back, its focus grab returns this late; a notice with an Undo ("Moved to trash · Undo") stays this long (`launcher-extensions.md`) |
| `font.renderType` | `native` | `native` = `Text.NativeRendering` (greyscale, sharp at scale 1.5), `qt` = `Text.QtRendering`. Applied by `Label` |
| `size.bar` / `text` / `chip` | 36 / 13 / 22 px | logical px |
| `size.monoTarget` | 14 | logical px wanted; real size = nearest multiple of 11 *physical* px for that screen's scale (min 11), divided by the scale. Scale 1.5 → 14.67 |
| `space.xs/sm/md/lg/xl` | 4 / 6 / 12 / 16 / 24 | |
| `layout.focus` square, menus of actions | — | **Rule (44c2):** a menu of actions with no "current" item (the Nagi menu, the power menu) puts the stamp square (with `applet.markGlow`) on the item under the pointer or with the keyboard focus (`PanelItem.markOnHover`). Lists with a state (devices, profiles) keep it only on the current one; there hover only lights the name |
| `radius.*` | 0 | square corners everywhere, except the dock and its popups (`dock.radius`, `dock.popupRadius`, `dock.thumbRadius`: task 19) |
| `bar.gap` / `iconGap` / `edge` | 14 / 6 / 16 | the top bar (35b): ONE spacing between applets and around a divider; icon ↔ number inside an applet (audio "◁ 64", battery "82% ▭"); inset at both ends. Icons `size.icon` (14), text `size.text` (13) |
| `applet.width` | 340 | applet panels (35b): one grammar for all, `AppletPanel` → `PanelBody`'s applet mode. Notifications: `notification.panelWidth` (380) |
| `applet.paddingTop` / `paddingX` / `paddingBottom` | 24 / 26 / 22 | inside the panel |
| `applet.zoneGap` | 20 | header → body → footer |
| `applet.titleSize` / `kanjiSize` / `headerGap` | 17 / 10 / 12 | header: title (`textMediumWeight`; off: `off`), the kanji as superscript (`font.display`, its top on the title's top); the controls on the right (state text such as "↻ searching…" `metaSize` `fgSubtle`, the switch) `headerGap` apart |
| `applet.switchWidth` / `switchHeight` / `switchSmallWidth` / `switchSmallHeight` | 52 / 20 / 36 / 16 | the header's switch; the small one in an item (Audio: the chosen mic's mute) |
| `applet.labelSize` / `itemGap` / `sectionGap` | 12 / 12 / 18 | body in sections (`PanelSection`): the label (`off`; panel off: `offMuted`), `itemGap` under it and between items; a 1 px divider (`border`) between sections, `sectionGap` above and below |
| `applet.itemSize` / `metaSize` / `secondarySize` / `iconGap` | 15 / 12 / 14 / 12 | an item's name (`PanelItem`, `fg`); the meta on the right (`off`: "eDP-1", "focused", "connecting…"; a failure `warning`; urgent `active`); secondary text ("3 h 40 min left", the calendar's date, a notification's body, `fgSubtle` / `fgMuted`); icon ↔ text |
| `applet.valueSize` / `unitSize` / `valueGap` / `blockSize` | 44 / 20 / 18 / 22 | big value (`font.display`: volume, battery, the calendar's day), its "%", the gap to the blocks; the blocks (`BlockMeter` `targetSize`: Departure Mono at the nearest multiple of 11 physical px, 22 at 1.5) |
| `applet.headlineSize` / `headlineSmallSize` / `headlineUnitSize` / `headlineBlockSize` | Akane 36 / 36 / 36 / 22 (44c: the open applets' main number is as small as the input's) | `layout.headline` stacked: the big number (`font.display` bold, `ValueText`), the secondary one (Audio's input: blocks at `blockSize`), the "%", the main meter's blocks (Departure Mono, multiples of 11). Shizuka 44 / 44 / 20 / 22, not drawn |
| `applet.headlineDateSize` | 19 | the calendar's date (`Wednesday, December 2026`) beside the big day: `font.display` bold with the gradient (`ValueText`), on the day's baseline. It never elides or shrinks: the longest date (`Wednesday, September 2026`) that doesn't fit the line beside the day goes on two lines (weekday / month and year), the last on the day's baseline. Shizuka does not draw it |
| `applet.connectionSize` / `connectionSmallSize` / `connectionLongName` / `connectionHeight` / `connectionButtonGap` | 34 / 24 / 15 / 42 / 8 | `layout.connection` headline (`components/ConnectionHeadline`): the connection's name (`ValueText`; Akane only draws it), `connectionSmallSize` from `connectionLongName` letters on, elided if still too wide; its line's height; Disconnect · Forget this far apart |
| `applet.markGlow` / `markGlowOpacity` / `switchGlow` / `switchGlowOpacity` | Akane 10 / 0.9 / 14 / 0.75; Shizuka 0 | the red glow of the stamp square (`StampMark`, not when hollow) and of an applet switch's red knob when on (`PixelSwitch`); blur px and opacity of `color.active`. 0: none |
| `applet.markSize` / `markGap` | 8 / 10 | the chosen item's stamp (`StampMark`, `active`; panel off: hollow, `offMuted` outline), this far after the name |
| `applet.cellSize` | 22 | the workspaces panel's label cell (the current one: the stamp, `active` with `activeFg`) |
| `applet.columnWidth` / `closeSize` | 26 / 10 | fixed columns at an item's right (`PanelSlot`; Wi-Fi: × · lock · signal, always in that order and place); the × icon |
| `applet.actionSize` / `linkSize` | 12 / 13 | footer: the light action (underlined, left: "Today", "Clear all", "Open overview"), the settings link (underlined, right); both `fgSubtle`, hover `fg`, on one line |
| `applet.dayHeight` | 32 | the calendar's grid rows (today: the stamp filling the cell, `space.xs / 2` in) |
| `applet.poll` / `scan` / `spin` | 2000 ms / 30 s / 1200 ms | Wi-Fi and Bluetooth panels: how often they read `nagi wifi list` / `nagi bluetooth devices` while open; one Bluetooth scan; one turn of the "searching…" icon (still when `motion.enabled` is false) |
| `panel.width` / `padding` / `gap` | 280 / 20 / 4 | `PanelBody` outside the applets (dialogs, the keep card, polkit, the greeter's confirm): width, inner padding; `gap`: the applet panels' gap under the bar. Background `color.bgAlt`. The applet panels use `applet.*` (35b) |
| `panel.itemHeight` | 27 | list rows outside the applet panels (dialogs, the greeter's sessions) |
| `panel.switchWidth/Height`, `switchSmallWidth/Height` | 42×18, 28×12 | pixel switch outside the applet panels (Settings) |
| `panel.kanjiSize` / `valueSize` / `unitSize` | 9 / 32 / 16 | superscript kanji of dialogs and settings pages; `valueSize` / `unitSize`: no longer used by the applets (35b: `applet.*`) |
| `workspace.labelMaxWidth` | 96 | the widest a workspace's label gets on the bar and in the panel (custom text, `settings.json` `workspaces.labels`); past it, elided. The style itself is behaviour: `settings.json` `workspaces.style` |
| `button.height` / `paddingX` / `border` / `gap` | 22 / 10 / 1 / 6 | outline button in panels and dialogs (`Button`): no fill, text `size.textSmall`. Border `off` (hover `fgSubtle`); `primary` filled `fg`, text `bg`; `destructive` border and text `active`; `warning` border and text `warning`. `enabled: false`: border `border`, text `off`, never filled (27d). `link`: underlined text (line `button.border`, at the bottom of the box), no frame, no padding (notification actions) |
| `button.focusGap` | 2 | keyboard focus ring (dialogs): an outline in `fgSubtle`, this far outside the border |
| `motion.enabled` | true | false on battery profile: no animation |
| `motion.blockMin` / `blockMax` | 260 / 520 ms | block bar animation |
| `motion.osdFade` | 160 ms | OSD fade in/out (none when `motion.enabled` is false) |
| `motion.toast` | 160 ms | toast fade in/out and the stack sliding into place (none when `motion.enabled` is false) |
| `motion.idleDim` | 300 ms | the idle dim fading in and out (none when `motion.enabled` is false) |
| `motion.dockTooltipDelay` | 400 ms | hover on a dock icon → its tooltip (moving to another icon while one shows: at once). Not on the canvas |
| `motion.dockRevealDelay` / `dockHideDelay` | 160 / 550 ms | autohide: the pointer resting on the reveal strip this long brings the dock up (passing by doesn't); after leaving the dock's window, this long before it hides. From omadock's defaults |
| `motion.dockSlide` | 300 ms | autohide: the card slides down out of the screen (and fades) or back, `OutCubic`; none when `motion.enabled` is false |
| `motion.dockMagnify` | 170 ms | magnification: the wave growing in when the pointer comes onto an item, and back when it leaves the dock (a part of the way takes that part of the time), `OutCubic`; none when `motion.enabled` is false |
| `motion.dockMagnifyFollow` | 40 ms | magnification: the time constant of the damped pointer the wave follows (stepped per pointer event, no frame loop; a pause eases the rest over 3×); 0 when `motion.enabled` is false |
| `motion.dockItem` | 160 ms | a dock item coming into its row (an app opens, a window is minimized, a pin) grows from nothing (width, size, opacity), `OutCubic`; one leaving stays as a ghost and shrinks out, `InCubic`, then goes (`PresenceList`, `dock/js/presence.js`). Nothing animates in the dock's first second; none when `motion.enabled` is false |
| `motion.dockDrag` | 120 ms | dragging a dock item: the gap opening between the others; the dragged icon shrinking away when dropped to unpin (task 37a). None when `motion.enabled` is false |
| `motion.minimizeFade` | 200 ms | dock.json `minimizeAnimation` fade: the window fades out this long before it is parked (Hyprland draws it: its `fade` leaf, speed 2 in `default/hypr/animations.lua`; the shell waits this long). Also how long `no_anim` stays on a window restored with `none`. `motion.enabled` false: no fade |
| `motion.ellipsis` | 400 ms | the lock screen's "verifying": one more dot every step (`.` → `..` → `...`); `motion.enabled` false: a still "verifying…" |
| `osd.width` / `height` | 240 / 56 | OSD card, the same size for every type, centred at the bottom of the focused monitor. Background `color.bgAlt`, `radius.panel`, no border. Value types: icon + meter + number as one centred group, `space.md` gaps, number box as wide as "100", right aligned |
| `osd.marginBottom` | 16 | gap above the dock's **resting** height (card + margin, `ScreenInsets.rest`, published by the dock always): the OSD ignores exclusive zones (`ExclusionMode.Ignore`), so it sits at the same height with the dock shown, hidden (autohide), reserving a zone (`off`), on another monitor or under a fullscreen window (task 39a) |
| `border.surface` | 1 | thin line round applet panels, dialogs, toasts, the OSD and the capture bar / countdown (`components/SurfaceBorder`: color `color.border`, same corners, square with `radius.panel` 0). Off with settings `appearance.surfaceBorders` (default on; Settings > Appearance > Surface borders). Not the topbar (it keeps its own line under it). The menu (`menu.border`, its card, action panel and chips) and the dock with its popups (`dock.border`, `surfaceAlt`) have a border of their own and follow the same setting (40a); a divider line inside the menu and a key cap outline stay |
| `osd.padding` | 16 | left/right padding of the state types (icon + label left, status + mark right; the label elides). The value group (202 wide at scale 1.5) is centred, ~19 each side |
| `osd.valueSize` | 20 | the OSD's number (`font.display`) |
| `osd.markSize` / `markBorder` | 7 / 1 | the on/off square: stamp red when on, an outline in `off` when off |
| `osd.timeout` | 1500 ms | time the OSD stays after the last event |
| `osd.capsPoll` | 250 ms | Caps Lock LED poll (no event exists for it), only when `osd.capsLock` is on in settings.json |
| `osd.groupDelay` / `groupWindow` | 400 / 2000 ms | one OSD per action (44d2, `shell/js/osdgroup.js`): a real Wi-Fi or Bluetooth change waits `groupDelay` (longer while the rfkill read is pending) in case airplane mode is behind it; radio changes for `groupWindow` after an airplane change are part of it; `nagi airplane`'s intent counts for `groupWindow` (44e, `commands.md`). Same in every theme |
| `dock.iconSize` | 36 | dock icons: the apps' own (`AppIcon` with `backing: false`; no icon: a `surface` square); folders: the theme's icons. **Task 19: Artur's decision, not the canvas** (it was 52, measured on the crops): for the dock, these sizes and the rounded card replace the canvas. Every `dock.*` size below was scaled by 36/52 and rounded to an even number (whole physical px at 1.5) |
| `dock.paddingX` / `paddingTop` / `paddingBottom` | 18 / 10 / 4 | dock card (`bgAlt`): sides; above the icons; under the marks. Card 10 + 36 + 6 + 2 + 4 = 58 |
| `dock.radius` / `border` | 14 / 1 | the card's corners and its border, in `surfaceAlt` (a step lighter than the card) |
| `dock.gap` | 12 | between icons of a section (pitch 48); apps = pinned then open, one section |
| `dock.dividerWidth` / `dividerHeight` / `dividerGap` | 1 / 26 / 12 | the thin line between two sections that both show (apps · minimized · folders), `color.border`, centred on the icon row (~70% of the icon); `dividerGap` each side (= `gap`, as on the reference) |
| `dock.marginBottom` | 6 | card → screen's bottom edge. The window is card + this (64) tall and as wide as the screen (input mask: the card; task 21); autohide `off`: that height is the exclusive zone |
| `dock.revealHeight` | 6 | autohide: the strip at the bottom edge, as wide as the card, that takes the pointer while the dock is hidden |
| `dock.indicatorGap` | 6 | icon → its mark |
| `dock.focusWidth` / `focusHeight` | 16 / 2 | mark of the app with the focused window: a line in `active` (whatever its window count) |
| `dock.dashWidth` / `dashHeight` / `dashGap` | 4 / 2 / 2 | open: one dash, 2+ windows: two dashes, in `fg` |
| `dock.tooltipGap` | 4 | card top → bottom of the tooltip and of the menu. Not on the canvas |
| `dock.tooltipHeight` / `tooltipPaddingX` | 30 / 10 | hover chip (`bgAlt`, `popupRadius`, the card's border), centred over the icon: app name `fgMuted`, then (2+ windows) "N windows" `off`, `space.xs` apart; a minimized tile: app name `fgMuted`, then the window's title `off` (none: only the name). An xdg popup with an empty input mask (never takes the hover) |
| `dock.menuWidth` | 220 | right-click menu (`bgAlt`, `popupRadius`, the card's border), centred over the icon |
| `dock.menuPaddingX` / `menuPaddingY` | 16 / 12 | its sides (text, and the mark at the right) / above the first row and under the last |
| `dock.menuItemHeight` / `menuGroupGap` | 36 / 12 | rows; space between the groups (New window · Pin/Unpin, then Windows N · window rows · Close all), no divider. Rows `fgMuted`, selected `fg`; title "Windows" `off`, N `font.display` `fgSubtle` |
| `dock.menuMarkSize` | 8 | the selected row's mark (hover or arrow keys): `active` square at the row's right, centred |
| `dock.badgeSize` / `badgeTextSize` | 12 / 8 | notification badge: `active` square (wider for "9+"), count `font.display` bold `activeFg` |
| `dock.badgeOffset` | 2 | the badge's top-right corner this far up and right of the icon's |
| `dock.folderColumns` / `folderGridSize` | 4 / 64 | folder popover (`FolderPopover`, the menu's look): grid columns × cell; its width = columns × cell + 2 × `folderPadding` (288). Not on the canvas |
| `dock.folderGridIconSize` | 32 | grid: the file's icon (its freedesktop thumbnail when the cache has one, else the theme's icon for its kind), over the name (`textSmall`, elided in the middle, `fgMuted`; selected `fg`, cell `surfaceAlt`) |
| `dock.folderListIconSize` / `folderRowHeight` | 20 / 46 | list rows: icon, name (`fgMuted`, selected `fg` + the menu's red mark) over "1.4 MB · 3 days ago" (`textSmall`, `off`). 46: two lines of Zen Kaku need it |
| `dock.folderPadding` | 16 | inside the popover; header (name `fg` medium, "24 items" `off`; sort and view as `textSmall` `off` text on the right) → items → footer ("Open in Files", the trash: "Empty trash": the panels' links), `space.md` apart |
| `dock.folderMaxHeight` | 360 | items area height before it scrolls |
| `dock.thumbWidth` / `thumbHeight` / `thumbBorder` / `thumbRadius` | 56 / 38 / 1 / 10 | a minimized window's tile (`MinimizedTile`), centred on the icon row (1 px taller than the icons each side): `thumbRadius` corners (the card's 14/58, rounded), a border in `surfaceAlt`, `bg` inside, its still frame cropped to fill and cut to the corners (`components/RoundedImage`; no frame: plain `bg`); no mark. Task 19: scaled from the crop's 82 / 56 |
| `dock.thumbIconSize` / `thumbIconOffset` | 16 / 2 | the app's icon on the tile's bottom-right corner, this far out of it (right and down). Task 19: scaled from 22 / 4 |
| `dock.magnifyScale` / `magnifyRange` | 1.5 / 120 | magnification (task 20): the item under the pointer grows to this scale (36 → 54; dock.json `magnifyScale` overrides it), its neighbours less by a raised cosine of their distance, 0 from `magnifyRange` px on (measured between resting centres). Items grow up from the card's bottom and out to both sides; dividers keep their size and move along; the card follows the row's width, centred |
| `dock.marginSide` / `minIconSize` | 12 / 32 | overflow (task 37a): the card, grown by the magnification too, stays `marginSide` from the screen's sides; first the icons shrink from `iconSize` to `minIconSize` (the card keeps its height, icons stay on the baseline), then items go into the "⋯" item |
| `dock.overflowDot` / `overflowDotGap` | 4 / 3 | the "⋯" item: three `fgMuted` squares |
| `dock.dragOut` / `dragOutOpacity` | 24 / 0.5 | dragging: more than `dragOut` above the card (or past its sides) is out of the dock; the dragged icon at `dragOutOpacity` where dropping unpins |
| `dock.tooltipMaxWidth` | 360 | the tooltip's widest; longer text elides |
| `dock.popupRadius` | 10 | the corners of the dock's popups (tooltip, menu, folder popover), which also take the card's border: they round like the card, the rest of the shell stays square. Inside: the folder grid's selected cell uses `thumbRadius` |
| `dialog.width` | 410 | system dialog (`ConfirmDialog`): the panels' body (`PanelBody`) at this width, centred on the focused monitor |
| `dialog.scrimOpacity` | 0.5 | how dark the screen gets behind a dialog or the power menu (`color.scrim`) |
| `idle.dimOpacity` | 0.5 | the idle dim: `color.scrim` at this opacity over every monitor, the bar included (overlay layer, no input: clicks go through). No canvas: value chosen in task 14 |
| `dialog.countdown` | 10000 ms | Shut down / Restart (and Log out with no app open) act on their own after this; a BlockMeter empties over it |
| `dialog.appIconSize` | 16 | app icons in Log out's "apps still open" list |
| `power.tileWidth` / `tileHeight` | 76 / 68 (Akane 116 / 112, icon 26) | power menu tiles (icon over label, `size.textSmall`); selected tile `surfaceAlt`, text `fg`, others `fgMuted` |
| `power.padding` / `gap` / `iconSize` | 12 / 4 / 16 | power menu card padding (`bgAlt`), gap between tiles, icon size |
| `notification.width` / `gap` | 360 / 8 | toast card width; gap under the bar, from the screen's right edge and between cards. Top right of the focused monitor, overlay layer, no keyboard focus. Background `bgAlt`, `radius.panel`, no border |
| `notification.padding` / `rowGap` | 16 / 8 | inside the card; between header, title, body and actions |
| `notification.iconSize` / `iconGap` | 16 / 8 | app icon (or the notification's image) in a square (`AppIcon`, `surface` behind); none, failed, or Qt's magenta "missing" placeholder: `bell` in `fgSubtle` at `iconGlyph`. Gap icon → app name and time → × |
| `notification.iconGlyph` | 10 | that fallback bell inside the toast's icon square |
| `notification.titleSize` | 14 | title, `textMediumWeight`, `fg` (critical: `active`). App name and time `size.textSmall` `fgSubtle`; body `size.text` `fgMuted`, links `fg` |
| `notification.bodyLines` | 3 | body lines before it elides (markup kept: b, i, a) |
| `notification.closeSize` | 10 | the × icon (`fgMuted`, hover `fg`) |
| `notification.progressHeight` | 2 | time bar at the card's bottom edge: track `border`, fill `fg` that shrinks; hover pauses it. Not on critical |
| `notification.markSize` | 7 | critical: stamp square before "stays until dismissed" (`danger`, `size.textSmall`) |
| `notification.moreHeight` | 28 | the "+N" row under the stack (`bgAlt`, `font.display`, `fgMuted`): N waiting |
| `notification.maxVisible` | 3 | cards shown at once, newest on top; the rest wait (first in, first out). A critical one jumps the queue: it comes in on top at once and the oldest shown non-critical card goes back to the front of the queue, its time frozen. All shown critical: it waits ahead of the non-critical ones |
| `notification.timeout` | 6000 ms | a normal/low toast's time; the app's own expire timeout wins when > 0. Critical: no timeout |
| `notification.panelWidth` | 380 | the bell's panel (history): wider than `panel.width`, as on the canvas. Padding, background, header and footer are `PanelBody`'s |
| `notification.listIconSize` / `listIconGlyph` | 20 / 12 | the panel's app icon square (`AppIcon`) and its fallback bell. Text starts `iconGap` after it |
| `notification.listBodyLines` | 2 | body lines in the panel before it elides. Title `titleSize` (critical: `active`), app name `textSmall` `fgSubtle`, time HH:MM in `font.display` `textSmall` `fgSubtle` (× instead on hover, row `surfaceAlt`) |
| `notification.previewHeight` | 150 | a toast with a picture (hint `x-nagi-preview`, the finished capture): the picture fitted in a well this tall (`color.bg`), first in the card; no icon in the header; actions as outline buttons (`space.sm` apart) |
| `notification.listMaxHeight` | 400 | the panel's list height before it scrolls. Day groups ("today", "yesterday", "sat 28 nov": `textSmall` `off`) apart by `space.xl`, no divider |
| `polkit.cursorWait` / `registerWait` / `demoDelay` / `demoCancel` | 300 / 5000 / 300 / 4000 ms | the polkit window (`dialog.width`, `dialog.scrimOpacity`, `lock.field*`): how long the cursor's screen is asked for; how long the agent has to register; the pretend polkit's pace and when its program gives up |
| `polkit.messageLines` | 3 | the request's message (`fgMuted`) before it scrolls (no indicator, as the other lists) |
| `polkit.identityGap` / `stampSize` / `stampGap` | 20 / 8 / 8 | the identities (only when more than one): `user` icon + name, chosen `fg` with the stamp (`active`) `stampGap` after it, others `fgSubtle` (hover `fg`); this far apart |
| `lock.marginX` / `offsetY` | 160 / -77 | lock screen: the clock group's left inset; its centre's offset from the screen's centre. Background `color.bg` (the wallpaper in blur once Nagi has one) |
| `lock.timeSize` | 132 | the big time, `font.display` `displayWeight`, `fg` |
| `lock.dateSize` / `dateGap` | 15 / 14 | the date ("Sat 5 Dec", as the bar; 35b), `font.text` `fgMuted`; its top this far under the time's baseline |
| `lock.userGap` / `fieldGap` | 38 / 13 | date → user row (`user` icon + login name, `textSmall` `fgSubtle`, gap `space.xs`) → field |
| `lock.fieldWidth` / `fieldHeight` / `fieldBorder` / `fieldPadding` | 340 / 40 / 1 / 15 | password field: no card, only a border. Border `fg`; Caps Lock `warning`; verifying `border` (the typed dots stay, in `off`, read-only; no cursor; Esc does nothing until PAM answers); wrong `active`; locked out `surfaceAlt`. Placeholder "Enter password" `off` (locked out: "Wait to try again" `offDim`), `fieldPadding + cursorWidth + space.xs` in |
| `lock.dotSize` / `dotGap` | 11 / 6 | the dots (`fg`; verifying `off`) for typed characters, from `fieldPadding` |
| `lock.cursorWidth` / `cursorHeight` / `cursorGap` | 1 / 16 / 10 | the cursor (`fg`), `cursorGap` after the dots; not shown while verifying, wrong or locked out |
| `lock.keySize` / `keyBorder` | 20 / 1 | the line under the field (`space.md` below it, `textSmall`): "↵ unlock" with ↵ in a box (border `border`, text `off`); else "verifying" `off` with `motion.ellipsis` dots (13b: replaces the canvas's BlockMeter in the field), "Caps Lock on" `warning`, "Wrong password. N attempts left." / "Too many attempts. Try again at HH:MM." `active` |
| `lock.cornerMargin` / `markSize` | 40 / 20 | corners: 凪 (`font.display`, `fgSubtle`) bottom left; bottom right the bar's battery and network applets (their `Widget.qml` with settings `muted: true`, battery `spacing: "lg"`: "82%" and Wi-Fi in `fgMuted`, battery icon `fg`; charging and low keep their color; the bar itself is unchanged) and the layout, lowercase (`fgMuted`), `space.lg` apart; all centred `cornerMargin` above the bottom, `cornerMargin` from the sides |
| `lock.retryPoll` | 1000 ms | while locked out: when the lockout's end has passed, the faillock tally is read again |
| `lock.verifyTimeout` | 15000 ms | a PAM check with no result by then is cancelled: back to empty, "Couldn't verify. Try again." (`active`). PAM's own info (`off`) / error (`active`) text shows on the same line while idle or verifying |
| `greeter.markSize` / `timeSize` / `headerBaseline` / `itemGap` | 22 / 17 / 58 / 14 | greeter, top left (`lock.cornerMargin` in): 凪 (`font.display`, `fg`), time (`display`, `fgMuted`), date (`textSmall`, `fgSubtle`, "sat 28 nov") on one baseline, `itemGap` apart. The form's left edge is `lock.marginX`; the password field is `lock.field*` / `dot*` / `cursor*`, centred on the screen's height |
| `greeter.userOffset` / `userHeight` / `userSize` / `userIconGap` / `userGap` / `usersWidth` | 62 / 20 / 15 / 13 / 28 / 640 | the people's row, its centre this far above the field's: `user` icon + login name (chosen `fg`, others `fgSubtle`), `userGap` apart; past `usersWidth` it scrolls |
| `greeter.stampSize` / `stampGap` | 8 / 12 | the stamp (`color.active` square) after the chosen user; also marks the session in use in the list |
| `greeter.sessionOffset` / `listBottom` | 60 / 80 | "session  <name>  ›" (`text`), its centre this far under the field's (lower when PAM's lines need it); the list under it (`bgAlt`, `lock.fieldWidth`, rows `panel.itemHeight`, highlighted `surface`) ends `listBottom` above the screen's bottom |
| `greeter.buttonHeight` / `buttonPaddingX` / `buttonGap` / `actionsBottom` | 30 / 15 / 10 / 32 | Suspend / Restart / Shut down: outline `border` (hover and focus `fgSubtle`, plus the dialogs' focus ring), text `fg`, `lock.cornerMargin` from the right, this far above the bottom |
| `greeter.keyboardBottom` | 41 | "keyboard br" (`textSmall`, `fgSubtle` + `fgMuted`), its centre above the bottom |
| `greeter.emblemWidth` / `emblemInset` | 380 / 224 | the emblem behind (every screen): `branding/emblem.svg` (square, ocean palette) at this width, its centre `emblemInset` from the right, centred in height. The greeter's copy carries `branding/` |
| `greeter.emblemBlur` / `emblemOpacity` | 36 / 0.14 | its blur (`MultiEffect` `blurMax`) and strength |
| `size.symbol` | 16 | the Nagi symbol (`components/NagiSymbol`, `branding/symbol.svg`) in `color.fg`: the bar's left end. The About page: `settings.heroSymbol` |
| `greeter.successFade` | 300 ms | signed in: the form fades out, then the session is launched (motion off: at once) |
| `greeter.cursorWait` | 500 ms | how long the cursor's screen is asked for before the form goes to the first |
| `greeter.screensPoll` | 2000 ms | how often the greeter reads the lid, the cursor and the monitors again (where the form goes, task 41b) |
| `greeter.settle` | 150 ms | real greetd only: wait after a cancelled or failed session before the next (`greeter.md`) |
| `greeter.demoDelay` | 300 ms | the pretend greetd's pace, one answer a step |
| `greeter.demoBand` | 28 | the demo only, every screen: a band on top, `color.warning`, "DEMO — password: nagitest · Esc to exit" (`textSmall`, `color.bg`) centred |
| `greeter.demoTimeout` / `demoNotice` | 120000 / 2500 ms | the demo leaves after this long without a key or the pointer (Esc leaves at once); a power button's "Disabled in demo" (`textSmall`, `fgMuted`, `space.md` over the buttons, right-aligned) stays this long |
| `alttab.cellWidth` / `cellHeight` / `cellMinWidth` / `cellGap` / `cellInset` | 236 / 150 / 180 / 18 / 6 | alt-tab cells (the canvas's sizes): they shrink to `cellMinWidth`, then the row scrolls; the thumbnail sits `cellInset` inside |
| `alttab.padding` / `screenMargin` | 22 / 24 | inside the card (`bgAlt`, `radius.panel`, no border) / the least left at each side of the screen |
| `alttab.border` | 2 | the selected cell's border, `active` |
| `alttab.labelGap` / `labelHeight` / `labelSpacing` / `iconSize` | 11 / 18 / 8 / 18 | thumbnail → app icon, name (`fgSubtle`, selected `fg`), window title (`off`) |
| `alttab.kanjiInset` / `kanjiPadding` | 6 / 4 | the workspace kanji (`font.display`, `fgSubtle`, on `bgAlt`) in the top right corner; "minimized" (`textSmall`, `off`) at the bottom |
| `alttab.hintsGap` / `hintGap` / `keyHeight` / `keyPaddingX` / `keyBorder` | 27 / 48 / 21 / 7 / 1 | the hints under the card: key in a `border` box over its word (`textSmall`, `fgSubtle`); the box sizes are `components/KeyHint`'s (the overview's hints too) |
| `alttab.scrimOpacity` / `minimizedOpacity` | 0.5 / 0.45 | the screen behind (`color.scrim`) / a minimized window's thumbnail |
| `motion.altTabDelay` | 80 | ms alt-tab is open before it draws (a quick tap just switches); kept with `motion.enabled` false |
| `motion.notificationWait` | 400 | ms after a click on a notification invoked the app's action for the app to open a window or ask attention for one, before its last used window gets the focus (`NotificationClick`, 58b) |
| `motion.layerCloseWait` | 300 | ms alt-tab / the overview wait for Hyprland's `closelayer` before focusing the picked window anyway (`Windows.activateAfterLayer`) |
| `overview.marginX` / `marginTop` / `marginBottom` | 150 / 40 / 20 | the overview (24c): sides of the strip and the windows' area / above the strip / under the hints |
| `overview.stripCellWidth` / `stripCellHeight` / `stripGap` / `stripInset` | 168 / 102 / 22 / 6 | a strip workspace: a miniature of its monitor (windows at their place, one frame each; `surface` block until it comes), inset inside the frame; cells shrink (same proportion) when they don't fit |
| `overview.stripBorder` / `dash` | 1 / 4 | the cell's frame: `border`, current `active`, a dragged window over it dashed `fgSubtle` (px of line, then of gap) |
| `overview.stripLabelGap` / `stampPaddingX` | 8 / 6 | the label under the cell (kanji, `font.display`, `fgSubtle`); current: `activeFg` on an `active` stamp, padded this much at the sides |
| `overview.sectionGap` / `hintsGap` / `hintGap` | 44 / 32 / 18 | strip → the monitor's miniature / area → hints / between hints (`KeyHint`, `alttab.key*` sizes) |
| `overview.asideWidth` / `asideHeight` / `asideLabel` / `asideGap` / `asideSpacing` | 112 / 63 / 42 / 20 / 18 | the row of windows that can't be seen where they are (52c): a cell, its two lines of text, the gap above the row, between cells |
| `overview.edgeGrab` / `labelInset` | 16 / 6 | how wide the edge between two windows takes hold / a window's name from its picture's edges |
| `motion.overviewMove` / `overviewNotice` | 160 / 2500 | ms a window takes to its new place / a refusal stays at the foot |
| `overview.scrimOpacity` | 0.95 | the screen behind (`color.scrim`): almost covered |
| `overview.dragWidth` / `dragOpacity` / `dragTilt` | 150 / 0.85 / -3 | the window being dragged follows the pointer: this wide, this opacity, tilted (degrees) |
| `capture.dimOpacity` / `border` | 0.55 / 1 | the selection layer (26b): `color.scrim` outside the selection; its frame, `active` |
| `capture.handleSize` / `handleHit` | 8 / 18 | region corner handles (`active` squares) / how wide the grab around a corner is |
| `capture.sizeSize` / `sizeHeight` / `sizePaddingX` / `sizeGap` | 18 / 30 / 8 / 8 | "W × H" (`font.display`) on `bgAlt`, this far over the selection's top left corner (no room: inside) |
| `capture.barMargin` / `barAvoidGap` | 24 / 16 | the mode bar with its hints: their bottom this far over the screen's (plus an autohide dock that shows, `ScreenInsets`); a selection within `barAvoidGap` of them puts them that far over it (26c) |
| `capture.barPadding` / `barGap` | 8 / 5 | mode bar (`bgAlt`, `radius.panel`): padding, gap between chips and dividers |
| `capture.chipHeight` / `chipPaddingX` / `chipGap` / `dividerHeight` | 34 / 12 / 8 / 20 | a chip: icon + label (`fgMuted`; selected `fg` on `surfaceAlt`; unavailable `offMuted`) / dividers (`border`) |
| `capture.markSize` / `markBorder` | 8 / 1 | the audio chip's square: `active` when on, an outline in `off` when off |
| `capture.hintsGap` / `hintGap` | 13 / 32 | key hints under the bar, one line each (`CaptureHint`; the key box takes `alttab.key*`) |
| `motion.captureHide` | 60 | ms the confirmed selection layer stays up invisible before it closes (a host that fades layers fades nothing); the countdown's last ms are drawn invisible too |
| `motion.captureSettle` | 400 | ms after a workspace switch before a capture shoots or freezes (the slide, `default/hypr/animations.lua`, is 350) |
| `motion.shellSettle` | 150 | ms after a restarted shell's first bar (`Startup`): then the dock and the right of the bar show, whole, and the launcher, the overview… are read |
| `motion.wallpaperIn` | 200 | a restarted shell's wallpaper fading in over `bg`. `motion.enabled` false: at once |
| `recording.chipPaddingX` / `chipGap` / `markSize` | 6 / 7 / 7 | the recording chip on the bar (26c): `size.chip` tall, `surface` (panel open: `surfaceAlt`), the stamp square (`danger`; paused `off`) and the time (`font.display` `size.text`) |
| `recording.panelWidth` / `timeSize` / `timeGap` | 360 / 44 / 10 | its panel: wider than `panel.width` (the canvas); the time (`font.display`), the file's size (`textSmall` `fgSubtle`) this far after it, on its baseline |
| `recording.poll` | 1000 | ms between reads of `record.json` and checks of the recorder (also the clock's tick) |
| `settings.width` / `height` / `minWidth` / `minHeight` / `screenMargin` | 1040 / 820 / 760 / 480 / 12 | the settings window (46a; `a` · `b` below: Shizuka · Akane): the size it opens at, smallest it can be made, least space to the free area's edges. Background `bg` |
| `settings.sidebarWidth` / `sidebarPaddingX` / `sidebarPaddingY` | 248 / 12 · 20 / 18 | the sidebar (on `bg`; akane: a `line` at its right) |
| `settings.itemHeight` / `itemPaddingX` / `itemIconGap` / `itemGap` / `itemSize` / `markGap` | 32 / 12 · 0 / 12 / 2 · 0 / 13 · 14 / 10 | a page: TileIcon + title. plain `fg`, current on `surfaceAlt` with the stamp at the right; akane `fgMuted`, current `fgStrong` with the stamp `markGap` after its name |
| `settings.fadeHeight` / `overFade` | 36 / 24 | the sidebar's list fades into `bg` this high under the search (47d; twice as high at the bottom) while there is more that way; the fade before a line's buttons that sit over its texts (`ListItem.over`) |
| `settings.tileSize` / `tileRadius` / `tileGlyph` / `tileStroke` | 18 · 20 / 5 / 10 · 11 / 2 · 1.8 | TileIcon: filled with the tint, glyph `bg`, in every theme (47a) |
| `settings.searchHeight` / `searchPaddingX` / `searchGap` / `searchIcon` | 32 · 34 / 12 · 0 / 8 · 10 / 14 · 15 | plain a `surfaceAlt` box, akane a line under it (`border`, focused `fieldLine`) |
| `settings.userTop` / `userBottom` / `userGap` / `avatarSize` / `avatarGlyph` / `userSize` / `hostSize` | 14 · 18 / 6 · 4 / 12 / 30 / 16 / 13 · 26 / 11 · 13 | user and machine: plain a square with the initial and two lines; akane the name in `font.display`, the machine after it |
| `settings.groupSize` / `groupTop` / `groupBottom` / `dividerGap` | 11 · 12 / 12 / 4 · 5 / 10 | a group's label (`fgSubtle` · `off`); around the line before About |
| `settings.contentPaddingX` / `contentPaddingY` / `columnWidth` / `columnMax` | 48 / 30 / 640 / 860 | the page (`bgAlt`); its column's most at the opening size, and in a larger window (centred), the same on every page (58b) |
| `settings.titleSize` / `titleHeight` / `titleGap` / `kanjiSize` / `commandGap` | 22 / 30 · 44 / 24 · 22 / 12 / 16 | page title (`fgStrong`, `textMediumWeight`), its kanji (`fgSubtle`, superscript), the `nagi` line at the right (`size.monoSmall`, `offMuted`) |
| `settings.sectionGap` / `sectionTitleSize` / `sectionTitleGap` | 37 · 33 / 12 / 10 · 4 | between sections, a `barLine` line in the middle (akane across the page); a section's label (`fgSubtle` · `off`) |
| `settings.rowHeight` / `rowSpacing` / `rowGap` / `rowSize` / `detailSize` / `detailGap` / `leadGap` | 40 · 48 / 10 · 0 / 2 · 8 / 15 / 12 · 13 / 3 · 0 / 12 | a row: least height, space between rows, extra height with a detail; label `color.label`, detail `fgSubtle` · `off` (refused: `warning`). Reached from search: `surfaceAlt` behind it for `settings.flash` ms |
| `settings.controlWidth` / `controlHeight` / `controlPaddingX` / `controlSize` / `chevronSize` / `chevronGap` / `chevronStroke` | 220 / 26 · 28 / 12 / 13 · 14 / 10 · 12 / 6 · 9 / 2.5 · 2 | a select: its value (`item`, hover / focus `fgStrong`) and ⌄, no box; `controlWidth`: its most, a text box's and the slider's width. A text box: border `border` (hover / focus `fgSubtle`) |
| `settings.buttonHeight` / `buttonPaddingX` / `buttonSize` / `switchWidth` / `switchHeight` / `keysGap` | 26 · 28 / 12 / 12 · 13 / 52 / 20 / 12 | SettingsButton (outline, `border` at rest), the pixel switch, between two binds of a keys row |
| `settings.segmentPaddingX` / `segmentGap` / `segmentSize` / `segmentMarkGap` | 10 · 0 / 0 · 20 / 12 · 14 / 6 · 10 | a select with few short options: plain an outlined box, the chosen one on `surfaceAlt`; akane apart, the stamp after the chosen one |
| `settings.resultHeight` / `leadWidth` / `leadHeight` | 48 / 72 / 45 | a search result; the picture in the Wallpaper row |
| `settings.theme*` / `mini*` | 200 × 124, gap 20 / … | the themes' miniatures (Appearance): size, label, the red outline of the one in use (`themeBorder`, `themeOffset`); the drawing inside (ThemeMini) |
| `color.label` / `tintNeutral` … `tintYellow` | `#c0caf5` · `#dfe4fb` / … | a settings row's name; the page icons' colors (never the stamp red) |
| `settings.sliderKnob` / `sliderValueWidth` / `sliderValueGap` | 10 / 44 / 12 | slider: the value (`font.display` `segmentSize`, `fg`; not set "—" `off`) right aligned in `sliderValueWidth`, the track (`size.dividerWidth`, `border`; filled `fgSubtle`), the square knob `fg` (not set `offMuted`) |
| `settings.menuRowHeight` / `menuMaxRows` | 30 / 8 | the select menu: `surface`, border `border`; rows `textSmall` `fgMuted`, highlighted `surfaceAlt` `fg`, chosen with the stamp; more rows scroll |
| `settings.pickerWidth` / `appIcon` | 360 / 20 | "Add layout…"'s list (LayoutPicker: a search line of `searchHeight`, then the menu's rows, the code in `monoSmall` `off`); an app's icon in a select and its menu |
| `settings.footerGap` / `flash` | 24 / 1200 | space above "Reset to defaults" (outline `Button`, right); ms a row found by search stays highlighted (fades over half of it when `motion.enabled`) |
| `settings.promptWidth` | 180 | a button row's text box (Create snapshot) |
| `settings.heroTop` / `heroSymbol` / `heroSize` / `heroGap` / `heroBottom` | 0 / 52 · 72 / 22 · 44 / 10 · 8 / 26 · 30 | the top of About: `NagiSymbol` in `fgStrong` (never the stamp red), "Nagi" (`font.display`), version, commit and license (`controlSize`, `fgSubtle` · `off`), centred (akane: across the page) |
| `settings.listRowHeight` / `listPad` / `spin` | 38 / 6 / 1200 | a list's item (`ListItem`, 46b): least height, space above and below its two lines; name `rowSize` `label` (dim: `off`) with the stamp, description `detailSize`; hover `surfaceAlt` (akane: the name `fgStrong`). "↻ searching…" turns once per `spin` ms when `motion.enabled` |
| `settings.headlineTop` / `headlineSize` / `headlineSmallSize` / `headlineHeight` | 0 · 20 / 22 · 44 / 16 · 30 / 30 · 54 | `layout.connection` headline on Network and Bluetooth (Akane only draws it) |
| `settings.levelNumberSize` / `levelBlockSize` / `levelMeterWidth` / `levelColumn` | 22 · 56 / 22 · 33 / 200 · 296 / 0 · 104 | Sound's levels, output and input alike (`LevelControl`; `a` · `b`: Shizuka · Akane): the number, the blocks, the meter's width, Akane's number column |
| `settings.noticeHold` | 5000 | ms a Bluetooth device's failure (its reason as the detail, `warning`) stays before the line goes back to its state (27e-c) |
| `displays.arrangeHeight` / `arrangePadding` | 200 / 24 | Displays page (27d): the arrangement box (`bg`), the least space around the group of monitors (fitted, centred) |
| `displays.border` / `selectedBorder` / `numberSize` | 1 / 2 / 22 | a monitor's rectangle: border `border` (hover `fgSubtle`); selected `surfaceAlt` with a `selectedBorder` `active` border; its number `font.display` `numberSize` `fg` over its label (`textSmall`, `fgMuted`). Monitors that are off: "2 HDMI-A-1 · off" (`textSmall`, `off`) in the box's corner |
| `displays.snap` | 12 | screen px within which a dragged monitor snaps to a neighbour's ends or centre; the place it would go shows as a dashed outline (`DashedFrame`, `fgSubtle`) |
| `displays.gap` | 20 | between the arrangement and the selected monitor |
| `displays.keepPoll` / `reloadDelay` | 1000 / 300 ms | `nagi monitor status` read this often while a change waits; wait after a Hyprland monitor event before reading again |
| keep card | — | "Keep these settings?" 保: the dialogs' card (`PanelBody`, `dialog.width`) over the dialogs' scrim, in the settings window; the time left as a `BlockMeter` (of 15 s); Revert outline, Keep `primary` |
| `identify.size` / `numberSize` / `duration` | 220 / 120 / 2000 ms | `nagi monitor identify`: on each screen a square `bg` (no border) with the number (`font.display`, `fg`) and the port (`textSmall`, `off`), for `duration` |
| countdown | — | the delay's countdown takes the OSD's sizes (`osd.*`): timer icon, "Capture in" `fg`, the seconds `font.display` `osd.valueSize`, an `esc` key hint (`CaptureHint`) |

**The launcher** (`shell/launcher`, 45a; `launcher-extensions.md`). The same window in both themes, each with its canvas' measures (47d); Shizuka → Akane where they differ. "Quiet" text is `color.launcherNote` (`fgSubtle` → `off`):

| Token | Value | Where |
|---|---|---|
| `launcher.width` / `height` / `topFraction` / `border` | 760 / 480 / 0.25 / 1 | the window, centred, its top at this fraction of the screen; `bgAlt`, a `color.border` line round it (`appearance.surfaceBorders`), `color.line` between its parts |
| `launcher.searchHeight` / `paddingX` / `searchGap` / `searchSize` | 56 → 60 / 18 / 12 / 17 | the search row; the side inset of rows, labels and the footer's left; gaps 凪 → ‹ → field; the field's text (`fgStrong`, placeholder `off`) |
| `launcher.markSize` / `markRadius` / `markGlyph` / `backSize` / `cursorWidth` / `cursorHeight` | 24 → 26 / 5 → 0 / 14 → 15 / 26 / 1 / 22 | 凪's red square and its glyph; ‹; the text cursor |
| `launcher.filterHeight` / `filterPaddingX` | 26 → 32 / 10 → 12 | a command's filter chip (outline `border`, `filter` icon, title `fgStrong`) |
| `launcher.sectionTop` / `sectionBottom` / `sectionSize` | 12 → 13 / 6 → 5 / 12 | a section label ("Results", "Today"), quiet |
| `launcher.rowHeight` / `listTop` / `tileSize` / `tileRadius` / `glyphSize` / `iconGap` / `accessoryIcon` / `bandInset` | 38 / 8 / 22 → 26 / 5 → 6 / 13 → 14 / 12 / 16 → 14 / 8 → 0 | a row; the space over a list without sections; its icon (`LauncherIcon`, an app's too) and the gap to the title; a glyph among the accessories and in the ctrl K panel; the selected row's band, this far from the sides |
| `launcher.titleSize` / `subtitleSize` / `titleGap` / `accessorySize` / `accessoryGap` | 14 (Akane 15) / 13 / 10 / 12 / 12 | title (`item`, focused `fgStrong`), subtitle quiet, the stamp's and subtitle's gap; accessories quiet |
| `launcher.matchHeight` / `matchGap` | 1 / 2 | the underline of what matched (`active`) |
| `launcher.footerHeight` / `footerPaddingLeft` / `footerPaddingRight` / `footerGap` / `footerTextSize` | 40 → 44 / 14 → 18 / 14 / 12 → 14 / 12 → 13 | the footer (its top line counts); place `fgSubtle` (a notice `fgStrong`), the action labels `fgMuted` |
| `launcher.footerTile` / `footerTileRadius` / `footerGlyph` / `footerIconGap` / `footerKeyGap` / `dividerHeight` | 16 → 20 / 5 / 9 → 11 / 8 → 9 / 8 / 16 | the place's icon and its glyph; label → caps; the divider (`border`) |
| `launcher.keyHeight` / `keyPaddingX` / `keySize` / `keySpacing` | 18 → 20 / 5 / 11 / 3 | a key cap (`KeyCap`, text `item`) |
| `launcher.panelWidth` / `panelRight` / `panelBottom` | 320 / 12 / 8 | the ctrl K panel (`color.raised`, a `border` line), from the window's right and above the footer |
| `launcher.panelHeaderTop` / `panelHeaderBottom` / `panelPaddingX` / `panelRowHeight` / `panelTextSize` | 12 / 6 / 14 / 36 / 14 | its title (`sectionSize`, `off`) and rows |
| `launcher.panelSearchHeight` / `panelSearchGap` / `panelListHeight` | 44 / 6 / 216 | its search (a `line` over it); the actions scroll past this |
| `launcher.dimOpacity` | 0.45 → 1 | the body while the panel is open |
| `launcher.gridColumns` / `gridGap` / `gridLabelHeight` / `gridTileHeight` / `emojiSize` | 4 / 14 / 30 / 106 / 48 | a grid command (its manifest may say its own `columns` and `tileRatio`): tiles (`bg`, a `line` frame, selected `active`) over their title; `emojiSize`: the text of a tile with a `glyph` (Emoji) |
| `launcher.detailListWidth` / `detailPaddingX` / `detailRowHeight` / `detailTextSize` / `detailPreviewHeight` | 330 / 20 / 37 / 13 / 136 | the detail panel: the list's width beside it; the text or picture box (`bg`, `line`), "Information" and its rows (label `off`, value `fg`, a `line` under each) |
| `launcher.noticeSize` | 13 | "Searching…", "No results", a command's error (`warning`) |
| `launcher.configRowHeight` / `configGap` / `configValueSize` | 52 / 20 / 14 | the Configure page (45b): a row's height, the gap between its text and its control, the value's text (`item`) |
| `launcher.controlHeight` / `selectGap` / `inputWidth` | 28 / 9 / 220 | the control at a row's right: its height, a select's value → chevron gap, the widest a value gets; a toggle is the applets' `PixelSwitch` |
| `launcher.heroInset` / `heroHeight` / `heroSize` / `heroMinSize` / `heroLabelSize` / `heroNoteSize` / `heroArrowSize` | 18 → 0 / 132 → 150 / 28 → 40 / 18 / 13 / 12 / 14 | a `hero` row (Math's answer, `LauncherHero`): the box (`bg`, a `line` down its middle), the value in the display font (`fgStrong`, its unit `fgMuted`), smaller when long down to `heroMinSize`, then wrapped, the label under it and the note under the box (`off`), the arrow |
| `color.raised` | `#24283b` / `#171823` | the launcher's ctrl K panel |
| `color.keyTop` / `keyBottom` / `sheen` | Akane `#2c2e40` / `#1a1b27` / `#38c0caf5` (Shizuka: not drawn) | layout.launcher akane: a key cap (gradient top → bottom) and its light top edge |

## Danger, scheme, accents and windows (53a)

| Token | Shizuka / Akane | Use |
|---|---|---|
| `color.danger` / `dangerText` / `dangerFg` | = `active` / `activeText` / `activeFg` | a button that deletes or ends (border, text), × that forgets (hover), a wrong password and an error of PAM, a critical notification (ring, glow, title, stamp), an urgent workspace, a low battery, the recording chip's mark. `dangerFg`: text on a fill of it (GTK) |
| `scheme` (top level) | `dark` | `dark` or `light`. `Theme.scheme` |
| `accents` (top level) | none | the accents a theme offers (`theme.md`); `Theme.accented` puts the chosen one over `color.active*` |
| `color.backdrop` | `#000000` | the overview's cover, at `overview.scrimOpacity`; its text is the theme's, so a light theme's is light |
| `color.scrim` | `#000000` | behind dialogs, alt-tab, the capture, the idle dim: dark in every scheme |
| `color.scrimText` / `scrimValueTop` / `scrimValueBottom` | `#9aa5ce` / `#a9b1d6`; the gradient of `valueTop` / `valueBottom` | what is written on the scrim itself: the capture's hints, Akane's "W × H" |
| `color.scrimHint` / `scrimBorder` | `fgSubtle` / `border` | alt-tab's key hints on the scrim, their text and box (`KeyHint.onScrim`). In a light theme over a dark base these get lighter and `alttab.scrimOpacity` / `capture.dimOpacity` are at least 0.6: legible over a white window |
| `lock.veil` | 0 | how much of `color.bg` goes over the lock screen's picture (0–1) |
| `window.border` / `radius` | 1 / 0 | Hyprland's border and corners, px (0–10, 0–30) |
| `window.gapsIn` / `gapsOut` | 4 / 8 | on each side of a window (two side by side: twice), and to the screen's edge (0–50, 0–100) |
| `window.opacity` / `inactiveOpacity` | 1 / 1 | the focused window, the others (0.5–1, 0.3–1); never in fullscreen, Settings or the camera window |
| `window.blur` | 0 | behind a see-through window: 0 none, 1–10 |

| `meter.style` | `blocks` | a level's bar (53b): `blocks` ▓▓▒░ \| `bar`, a smooth line \| `slider`, the line with a knob where it can be set (panels, Settings › Sound); read only (battery, countdowns, OSD): no knob. Muted: `offDim`, a smooth one `offMuted` (told from its track) |
| `meter.height` / `radius` | 6 / 0 | the smooth ones' thickness and corners, px (1–24, 0–12) |
| `meter.knob` / `knobRadius` | 14 / 0 | the knob's side and corners, px (4–32, 0–16) |
| `meter.hit` | 28 | how tall the area that takes the pointer is at least; it takes no room (16–48) |

Limits: `WINDOW` and `METER` in `shell/js/themes.js`; the reader: `default/hypr/look.lua` (`hypr.md`).
A piece that writes on a picture or a scrim uses these, never `fg*` (dark in a light theme).

## Themes and layout tokens

Four themes: `themes/nagi-shizuka/` (the first) and `themes/nagi-akane/` (44b: its palette, its wallpaper, the new
layouts), and their light ones `nagi-shizuka-light` (cool greys) and `nagi-akane-light` (warm) (55a): the dark one's
arrangement and sizes, other colors, no glow on marks, a denser scrim (`alttab.scrimOpacity`, `capture.dimOpacity`) and
`alttab.frame` 1 in both. No QML per theme: a theme picks colors, fonts and the **arrangement** of the common
pieces, never content, order of items, actions or commands. `themes/<id>/theme.json` has a
top-level `name` (shown), `wallpaper` and `layout`. Every theme has the same tokens
(`tests/theme/select.test.mjs`); the tables above give Shizuka's values, Akane's where it differs, not the light ones'.

- **Which theme:** `appearance.theme` of `settings.json` (default `nagi-shizuka`), written by
  `nagi theme set <id>`; `nagi theme list|get [--json]`. `Theme.qml` reads that file itself
  (not through `Settings`: the greeter's installed copy has no `Settings.qml`), blocking at
  startup, and **switches live** when it changes: no restart. An unknown id: a warning, Shizuka.
- **The user's own** (47c, `theme.md`): `<config>/themes/<id>/theme.json` over its `base`, by
  `shell/js/themes.js`. `Theme.tokens` is the result; a theme of Nagi's is its own file.
- **`pair`** (63a, `theme.md`): beside `name` and `scheme`, the id of the theme it turns into at the other time of day. Not a token:
  the shell doesn't draw with it, `_fallback` has none and a user's theme doesn't take its base's.
- **Hyprland:** `default/hypr/look.lua` reads the same choice (borders `active` / `border`,
  background `bg`); `nagi theme set` reloads Hyprland when it runs Nagi's config (`NAGI_HYPR`)
  or in nested, as `nagi settings`.
- **The greeter** (44f): its own copy of the choice, `appearance.json` in the installed copy,
  written by `install/greeter.sh` from `appearance.theme`; it changes only on the next install
  (`nagi theme set` says so, `nagi doctor` `greeter-theme` warns). `greeter.md`.
- **Wallpaper:** each theme's `wallpaper` (a name of Nagi's: Shizuka `nagi-horizon-ocean`,
  Akane `nagi-sun-akane`, the light ones `nagi-horizon-day` and `nagi-sun-dawn`) shows while the user has chosen none. The user's own: `<config>/theme.json`
  `wallpaper` (`nagi theme wallpaper <file>|none`, Settings > Appearance) or the user's
  `settings.json` `wallpaper`; it stays when the theme changes. `nagi theme wallpaper default`
  removes it (back to the theme's).
- **Layout tokens** (`Theme.layout.*`, in `theme.json` `layout`). A value the pieces don't draw
  yet is read as the first, with one warning in the log per value.

| Token | Values (Shizuka first) | Piece that reads it |
|---|---|---|
| `layout.headline` | `inline` (number beside the blocks) \| `stacked` (big number on top in `ValueText`, the section's label / battery's status at its right on its baseline, the meter under it) | `VolumeRow` (+ `PanelSection.labelInHeadline`), the calendar's day |
| `layout.meter` | `fixed` (at most 14 blocks) \| `full` (as many as the width holds) | `BlockMeter` (with a `maxWidth`), whatever `meter.style`: a smooth one is as wide as the 14 blocks, or the whole width |
| `layout.divider` | `space` (the line inside the padding) \| `line` (edge to edge, `color.line`) | `Divider` (`bleed`: `PanelSection`, the notifications' day groups) |
| `layout.connection` | `row` \| `headline` (44c: the connected Wi-Fi network / Bluetooth device on top: name big, state, Disconnect · Forget, a divider; out of the list. Bluetooth: one only, the one playing audio, else the last that connected; the others "also connected". Nothing connected: "Not connected", "No device in use". The height only grows while the panel is open) | `components/ConnectionHeadline`, the Wi-Fi and Bluetooth panels (`applets/*/js/rows.js`); Settings keeps the list |
| `layout.focus` | `marker` (stamp after the chosen; hover: `surfaceAlt` band) \| `square` (the stamp only after the chosen one's name; it and the hovered / focused one in `fgStrong`, no band; the power menu: selected tile with the stamp, lines between the tiles) | `PanelItem`, `dialogs/PowerMenu` |

| `layout.feedback` | `plain` \| `akane` (44d: the toasts and the OSD. Toast: app icon, name and time (display font) side by side, title `fgStrong`, underlined actions never red, a time bar with no track, a critical card with a red ring and glow. OSD: one grid (44d2, below): a square frame the card's height inside the margin, the label and the number (same size) on one row and the meter the column's width under it, a state's label big with its status under it; the workspace OSD has the workspace's label in the frame) | `notifications/Toast`, `Toasts`, `osd/OsdAkane` (in `OsdWindow`) |
| `layout.dialog` | `plain` \| `akane` (44d: `PanelBody` with `dialog.*`'s padding, gaps and title; the countdown's number big on its baseline (`components/CountLine`); buttons `dialog.button*`) | `PanelBody`, `PanelHeader`, `dialogs/ConfirmDialog`, `polkit/PolkitWindow`, `settings/KeepCard` |
| `layout.lock` | `plain` \| `akane` (44d: the picture behind (`Settings.lockWallpaper`), the time in `ValueText`, the user's name above the field, "Enter to unlock" inside it, `LockStatus` at the bottom left, 凪 at the top right) | `lock/LockView`, `PasswordField`, `SecretField`, `LockStatus` |
| `layout.switcher` | `plain` \| `akane` (44e: alt-tab and the overview. The selected thumbnail's red border glows (`alttab.glow`), the others framed in `color.line` (`alttab.frame`), the kanji at the top left, the stamp (`StampMark`) after the selected one's name, names `fgStrong` / `item`; alt-tab's card has `SurfaceBorder`; the overview's current workspace frame glows too. Order, keys and behaviour as before) | `windows/AltTabCell`, `AltTabWindow`, `overview/OverviewWorkspace` |
| `layout.dock` | `plain` \| `akane` (44e: the card's border and the popups' in `color.line`; the dividers the card's whole height in `color.line`; with `dock.radius` / `popupRadius` 0 the card and popups are square; the focus line glows, `dock.focusGlow`. Icons, order, marks' meaning and magnify unchanged) | `dock/DockRow`, `DockIndicator`, `DockTooltip`, `DockMenu`, `DockOverflow`, `FolderPopover` |
| `layout.greeter` | `plain` \| `akane` (44f: the picture `greeter.wallpaper` behind on every screen, no emblem; 凪 top left centred on the time; the time in `ValueText` (`greeter.timeSize`) and the date (`font.display`, `dateSize`, `fgStrong`) centred on top; the people centred above the field: the chosen one's name in `ValueText` (`userSize`) with `StampMark`, the others `font.display` `otherSize` `item`, no icon; the field `greeter.field*` centred on the screen, filled with `bgAlt` at `lock.fieldFill`, border `color.fieldLine` with the focus; "Session Hyprland ⌄" centred under it (`sessionSize`, `item` / `fgStrong`); "Keyboard BR" (the layout in capitals, `font.display` `fgStrong`); the buttons `greeter.button*` (Akane 28 high). Words drawn with a capital; the same people, order, keys and actions) | `greeter/GreeterScreen`, `GreeterView`, `GreeterUsers`, `GreeterField`, `GreeterSession`, `GreeterSessionList`, `GreeterButton` |
| `layout.launcher` | `plain` \| `akane` (45a: key caps filled (`keyTop` → `keyBottom`, `sheen`), quiet text (`color.launcherNote`) `off`. Plain: caps outlined, quiet text `fgSubtle`. In both, 凪 in a stamp-red square in the search row; Nagi's own icons, the footer's 凪 included, are the settings' (`components/TileIcon`: a square filled with the item's `tint`, the glyph in `bg`: 47b; Shizuka too since 47d), at `launcher.tile*` / `footerTile*` sizes; an app's icon the tile's size. The focus follows `layout.focus`. Same window, content, order, keys and actions) | `launcher/LauncherWindow`, `LauncherIcon`, `KeyCap` |
| `layout.settings` | `plain` \| `akane` (46a): the settings window: the page icons, the current page, the user, section lines, selects (rows above) |
| `layout.capture` | `plain` \| `akane` (44e: the frame and handles in `color.selection`; "W × H" big in `ValueText` (`capture.sizeSize`), no backing, over the selection's top left, else under its bottom left, else inside (`capture.js sizeLabelPlace`); chosen chips not filled, `fgStrong` with the stamp after the name; an option's red square glows; dividers the bar's height in `color.line`; filled key hints; the chips' and hints' words drawn with a capital (the text is the same)) | `capture/CaptureWindow`, `ModeBar`, `ModeChip`, `BarDivider`, `CaptureHint` |

A piece reads the token as a `readonly property` (see those files); to draw a new value,
branch on it there and add the value to the `drawn` list in `Theme._layout`.

### 44d: tokens of the toasts, OSD, dialogs and lock screen

Shizuka's values are what each thing was before the token existed (Shizuka does not change);
only the arrangement above reads the ones marked "Akane".

| Token | Shizuka / Akane | Use |
|---|---|---|
| `color.activeText` | `#db4b4b` / `#ff8a84` | red text on a card: a critical title, a destructive button's text (its border stays `active`) |
| `color.valueBigTop` / `valueBigBottom` | `#c0caf5` both / `#ffffff` `#a9b1d6` | the lock screen's time gradient (`lock.timeStop` of its width, then the bottom colour) |
| `notification.padding` / `rowGap` / `iconSize` / `iconGap` / `iconRadius` | 16 / 8 / 16 / 8 / 0 → Akane 20 / 5 / 22 / 10 / 5 | the card (the radius only shows behind a missing icon) |
| `notification.titleSize` / `bodySize` / `metaSize` / `actionSize` / `actionGap` | 14 / 13 / 12 / 12 / 16 → Akane 16 / 14 / 13 / 13 / 18 | title, body, app name and time, action links |
| `notification.halo` / `glow` / `glowOpacity` / `ringOpacity` | 0 / 0 / 0 / 1 → Akane 48 / 50 / 0.3 / 0.75 | room the toast window leaves round the stack for a critical card's red glow, its blur, opacity, and the red ring's opacity |
| `osd.width` / `height` / `padding` / `valueSize` | Akane 360 / 84 / 18 / 26 | the card; `padding` is the margin on all four sides (44d2); `valueSize` is only the capture countdown's in Akane |
| `osd.frameIcon` / `labelSize` / `subSize` / `titleSize` / `rowGap` / `meterMin` | Akane 22 / 14 / 13 / 24 / 7 / 16 | the frame's icon, the label and number, a state's status, a state's title, the least gap between the top row's baseline and the meter, the meter's least height |

**Akane OSD grid (44d2, the approved sketch; `osd/OsdAkane`).** One margin `osd.padding` on the four
sides. The frame: a square at the left, the whole height inside the margin (`osd.height − 2 ×
padding`: 84 − 36 = 48), 1 px (`osd.markBorder`), stamp red when on, `border` when muted/off.
The column: one margin right of the frame, to the right margin (x 84 → 342), exactly as tall as
the frame. Value OSDs (volume, mute, mic, brightness): the label at the left and the number at the
right, both `osd.labelSize` (number in `font.display` with the value gradient) on one baseline,
the top of their ink on the frame's top; the meter the column's whole width, its bottom on the
frame's bottom, the biggest crisp pixel-font size (physical px a multiple of 11) that fits under
the row and `osd.rowGap`, never under `osd.meterMin` (1.5: 22 px, 28 tall); as many blocks as
cover the width, the last cut at the number's end. Muted: the same, grey, number 0, meter empty.
State and workspace OSDs: the same frame and margin, title and status centred on the frame's
height. The card's border is `SurfaceBorder` with the window's scale (`windowScale`): inside the
OSD `QsWindow.window` was null and `Screen` read 1, so the line was 1.5 px at 1.5, half blurred.
Shizuka keeps its plain card.
| `dialog.paddingX` / `paddingY` / `zoneGap` / `bodyGap` / `buttonsTop` | 20 / 20 / 12 / 12 / 0 → Akane 26 / 24 / 16 / 14 / 10 | `PanelBody` as a dialog (`layout.dialog` akane); `buttonsTop`: extra space over the buttons |
| `dialog.titleSize` / `kanjiSize` / `bodySize` / `countSize` / `countGap` / `meterSize` | 13 / 9 / 13 / 60 / 12 / 33 → Akane 17 / 10 / 15 | title, its kanji, text, the countdown's big number, its gap to the text, the meter |
| `dialog.buttonHeight` / `buttonPaddingX` / `buttonSize` / `buttonGap` | 22 / 10 / 12 / 6 → Akane 36 / 18 / 14 / 12 | dialog buttons (the panels' own: `button.height`, Akane 28) |
| `dialog.appIconSize` / `appRadius` / `itemHeight` | 16 / 0 / 27 → Akane 26 / 6 / 40 | Log out's list of open apps |
| `lock.marginX` / `offsetY` / `timeSize` / `dateSize` / `userGap` / `fieldGap` | Akane 96 / -40 / 120 / 14 / 34 / 10 (44e: the time 176 → 120, 180 physical px at 1.5; the date, its gap 10 and `timeSpacing` -2.4 in proportion) | the group (Shizuka's in the table above) |
| `lock.fieldWidth` / `fieldHeight` / `fieldPadding` / `dotSize` / `dotGap` / `cursorHeight` | Akane 400 / 52 / 18 / 8 (squares) / 9 / 20 | the field |
| `lock.userSize` / `hintSize` / `fieldFill` / `timeStop` / `timeSpacing` | 12 / 12 / 0 / 0.25 / 0 → Akane 14 / 13 / 0.86 / 0.35 / -3.5 | the name above the field, the hint in it, how much of `bgAlt` fills it, the time's gradient start, its letter spacing |
| `lock.statusSize` / `statusGap` / `statusIcon` / `statusBottom` / `markTop` / `markRight` | Akane 15 / 22 / 16 / 48 / 40 / 48 | the status line (`LockStatus`) and the 凪 at the top right (`markSize` 26) |
| `lock.wallpaper` | `""` / `nagi-sun-akane` | a name in `default/wallpapers/lock/` (a user theme: also a picture of its folder, 53b): the lock screen's picture; `Settings.lockWallpaper` is that picture of the folder, else the user's own wallpaper when they chose one (as on the desktop), else this; Shizuka's lock is flat |

### 44e: tokens of alt-tab, the overview, the dock and the capture

| Token | Shizuka / Akane | Use |
|---|---|---|
| `color.selection` | `#db4b4b` / `#eef1ff` | the capture selection's frame and corner handles |
| `alttab.labelSize` / `frame` / `glow` / `glowOpacity` | 13 / 0 / 0 / 0 → Akane 14 / 1 / 14 / 0.9 | the name and title; the others' frame; the selected border's glow (alt-tab and the overview's current workspace). Akane also: `padding` 26, `cellInset` 5, `labelGap` 14, `labelHeight` 20, `labelSpacing` 10, `iconSize` 20. The strip is clipped `glow` wider on every side, so the glow shows |
| `dock.focusGlow` / `focusGlowOpacity` | 0 / 0 → Akane 14 / 0.9 | the focus line's glow. Akane `radius` / `popupRadius` 0 |
| `capture.barInsetX` / `labelSize` / `hintSize` / `keySize` | 0 / 13 / 12 / 12 → Akane 8 / 14 / 13 / 11 | the bar's extra side padding, the chips' text, the hints' words, their keys. Akane also: `dimOpacity` 0.66, `sizeSize` 32, `sizeGap` 12, `barPadding` 0, `barGap` 0, `chipHeight` 48, `chipPaddingX` 14, `chipGap` 10, `dividerHeight` 48, `hintsGap` 18, `hintGap` 26 |
| `recording.timeSize` | 44 / 36 | Akane (`layout.headline` stacked): the panel's time in `ValueText` like the applets' main number, the size at the right on its baseline |

The Akane capture notice (`layout.feedback` akane with a picture): the picture edge to edge on top, a
`color.line` under it, the time at the header's right. Its text stays `doneNotice`'s.

Panels' borders (44d): `SurfaceBorder`'s width is `border.surface` × scale rounded to whole physical
pixels (1.5 → 2 px, 1.25 → 1 px), and an applet panel's x is a multiple of the smallest step whose
physical size is whole (1.5: 2, 1.25: 4): the same border at any place, run after run.
Test only: `NAGI_FIXED_TIME=<ISO time>` (honoured only with `NAGI_NESTED=1`) freezes the bar's,
the calendar's and the lock screen's clock; `tests/visual/shots.sh` sets it.

### 44f: tokens of the greeter

Shizuka's greeter draws as before (`plain`; pixel for pixel, `tests/theme/select.test.mjs` checks
the values it keeps); the new ones are read only by `layout.greeter` akane.

| Token | Shizuka / Akane | Use |
|---|---|---|
| `color.fieldLine` | `#a9b1d6` (= `fgMuted`) / `#6b7299` | the field's border with the focus (akane) |
| `greeter.wallpaper` | `""` / `nagi-sun-akane` | a name in `default/wallpapers/greeter/` (the copy carries it, with `LICENSE`); size by the screen (`wallpaper/js/source.js`) |
| `greeter.markSize` / `timeSize` / `headerBaseline` / `dateSize` | 22 / 17 / 58 / 12 → Akane 26 / 40 / 69 / 16 | 凪, the time, the time's baseline from the top, the date (44f decision: the canvas's size, the time is already small) |
| `greeter.userSize` / `otherSize` / `userHeight` / `userGap` / `stampGap` | 15 / 15 / 20 / 28 / 12 → Akane 34 / 20 / 41 / 30 / 11 | the chosen name, the others, the row, the gap between people, name → stamp (`applet.markSize`, glow `applet.markGlow`) |
| `greeter.fieldWidth` / `fieldHeight` / `fieldPadding` / `cursorHeight` / `hintSize` | = `lock.*` (340 / 40 / 15 / 16) / 13 → Akane 360 / 46 / 14 / 19 / 15 | the akane field; plain keeps `lock.field*` |
| `greeter.sessionOffset` / `sessionSize` / `sessionGap` | 60 / 13 / 14 → Akane 51 / 14 / 10 | the session line's centre under the field's, its text, its gaps |
| `greeter.keyboardBottom` / `keyboardSize` | 41 / 12 → Akane 46 / 14 | "Keyboard BR" |
| `greeter.buttonHeight` / `buttonPaddingX` / `buttonSize` | 30 / 15 / 13 → Akane 28 / 18 / 14 | Suspend, Restart, Shut down (and the demo's Start over) |

### What follows the theme (44f)

Live with `nagi theme set`: the bar and its applets, the applet panels, OSDs, toasts and the
capture notice, dialogs (power menu, confirmations, polkit, the keep card), the lock screen,
alt-tab and the overview, the dock, the capture layer and recording panel, the wallpaper
(unless the user chose one), Hyprland's borders and background (`look.lua`, in a Hyprland that
loads Nagi's config). On the next `nagi greeter install`: the greeter. Colors and fonts only, the
arrangement still Shizuka's (to be redone): the launcher (Nagi menu) and Settings.

## UI rules

- **All text uses the Label component; never a bare Text.** (`shell/components/Label.qml`;
  check: `rg -n '\bText\s*\{' shell/ applets/` finds only `Label.qml`.)
- **One "active" color per theme** (`color.active`; stamp red in Nagi's two, or the accent chosen): current workspace, selected
  item, on, today, unread, focus, active window border. **Danger is apart** (53a, `color.danger*`), whatever the accent.
- **UI text is in English.** The date is capitalized: `Sat 5 Dec  14:00` on the bar, the
  greeter and the lock screen (force `en_US` locale).
- **Kanji is decoration only** (but the workspace labels, `workspaces.style`), never the only way to understand something. Panel titles
  carry a small superscript kanji (Audio 音, Battery 電). Workspace kanji 一 二 三 is a theme
  option (alternatives: numbers, app icon). The OSD uses icons.
- **"Empty" style**: no borders on panels; space and background separate things. Open panel =
  chip with `surfaceAlt` background, no underline. Bar dividers only after 凪, between the
  date and the toggles, and between collapsible applets and fixed ones.
- **Applet panels (35b)**, one grammar: header (title + kanji + controls), body in labelled
  sections with a divider between them, footer with the light action on the left and the
  settings link on the right. A click on an item's name does its main action (connect /
  disconnect / go); × on the right forgets (asks first); state actions are icon buttons;
  outline buttons only where there is no item to click. No keyboard shortcuts shown in the
  applets. Off (the header's switch) = the whole panel cools to grey.
- **Level bars** (`BlockMeter`, 53b): `meter.style` says how they look. Smooth ones: a drag follows the pointer in steps of
  1 %, 0 included; edges on whole physical pixels. The wheel and the keys step as ever. Muted: greyed, in all.
- **Block bar** (`meter.style` `blocks`): 14 fixed blocks `▓▓▓▓▓▓▓▓▓░░░░░`, never stretches. The displayed value animates
  continuously to the new value: duration from `blockMin` to `blockMax` by jump size, cubic
  ease-in-out. Each block has a fractional fill: char `░ → ▒ → ▓`, color mixes `border → fg`.

## 36a

- `applet.listMax` (480): the extra applets' panel body scrolls past this height
  (`components/PanelList`). `applet.dotSize` (6): Tailscale's online / offline square.
- Block meters in a panel never cross its padding: `BlockMeter.maxWidth` leaves out the
  blocks that don't fit (`VolumeRow` sets it, keeping room for "100").
- `Divider` draws a whole number of physical pixels starting on one (fractional scales).
- **Battery charging, on the bar: the bolt stays inside the icon** (the maintainer's decision;
  replaces "no bolt" wherever it is written).

**Settings › Shortcuts** (46c, 56b, `settings.*`): `tableRowHeight` (a shortcut, a big group), `tableGroupHeight` (a small
one), `tableGap` (from the key to the box and to ↺ too), `tableStackBelow` (narrower: a default app's mark goes under the name),
`checkSize` / `checkGlyph` (the on / off square and its ✓ or –, `color.active` / `activeFg`),
`offOpacity` (a key that is off or read only). `layout.settings` akane: lines between rows, the
search on a line; plain: a filled field and a band under the cursor.
