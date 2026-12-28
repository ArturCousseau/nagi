# Nagi keybinds

The binds of Nagi's base config (`default/hypr/bindings.lua`). Generated, don't edit by hand:
`nagi keys --markdown --defaults` (from the file itself: your own changes never go in here).
On a running system `nagi keys` lists yours, `~/.config/hypr/user.lua`'s included, and
Settings > Shortcuts (or `nagi keys set`) changes them.

The launcher's other commands (Emoji, Files, Math…), a second key to close a window
(`window.close-alt`) or to open the browser (`browser-alt`) and pseudo-tile (`window.pseudo`)
have no key until you give them one: `nagi keys list`, `nagi keys set <id> <keys>`.
`nagi keys scheme hyper` moves the launcher, the Nagi menu, Applications, Clipboard, Downloads
and Screenshots to HYPR (`CTRL + ALT + SUPER` on one key). A key you choose wins over a default
on the same one. `~/.config/hypr/user.lua` loads after these; the Settings pages' file loads after it.

"code:49": bound by the physical key (left of 1). "also locked": works on the lock screen too.

| Keys | Does | Notes |
|---|---|---|
| `SUPER + RETURN` | Terminal |  |
| `SUPER + SHIFT + RETURN` | Browser |  |
| `SUPER + SHIFT + F` | File manager |  |
| `SUPER + SHIFT + N` | Editor |  |
| `SUPER + SPACE` | Launcher |  |
| `SUPER + SHIFT + SPACE` | Nagi menu |  |
| `SUPER + CTRL + C` | Capture menu |  |
| `SUPER + A` | Applications |  |
| `SUPER + V` | Clipboard History |  |
| `SUPER + D` | Downloads |  |
| `SUPER + SHIFT + S` | Screenshots |  |
| `SUPER + ESCAPE` | Power menu |  |
| `XF86PowerOff` | Power menu (power button) |  |
| `SUPER + CTRL + L` | Lock the screen |  |
| `SUPER + I` | Settings |  |
| `SUPER + CTRL + D` | Display settings |  |
| `SUPER + CTRL + A` | Audio panel |  |
| `SUPER + CTRL + B` | Bluetooth panel |  |
| `SUPER + CTRL + N` | Network panel |  |
| `SUPER + CTRL + P` | Battery panel |  |
| `SUPER + CTRL + I` | Stay awake on / off |  |
| `SUPER + SHIFT + comma` | Dismiss all notifications |  |
| `PRINT` | Screenshot |  |
| `ALT + PRINT` | Record the screen / stop recording |  |
| `SUPER + W` | Close window |  |
| `SUPER + M` | Minimize window |  |
| `SUPER + T` | Float / tile window |  |
| `SUPER + F` | Full screen |  |
| `SUPER + ALT + F` | Maximize |  |
| `SUPER + J` | Turn the split |  |
| `SUPER + LEFT` | Focus left |  |
| `SUPER + SHIFT + LEFT` | Swap window left |  |
| `SUPER + RIGHT` | Focus right |  |
| `SUPER + SHIFT + RIGHT` | Swap window right |  |
| `SUPER + UP` | Focus up |  |
| `SUPER + SHIFT + UP` | Swap window up |  |
| `SUPER + DOWN` | Focus down |  |
| `SUPER + SHIFT + DOWN` | Swap window down |  |
| `SUPER + minus` | Resize: narrower |  |
| `SUPER + equal` | Resize: wider |  |
| `SUPER + SHIFT + minus` | Resize: shorter |  |
| `SUPER + SHIFT + equal` | Resize: taller |  |
| `SUPER + left button` | Move window (drag) |  |
| `SUPER + right button` | Resize window (drag) |  |
| `ALT + TAB` | Next window |  |
| `SHIFT + ALT + TAB` | Previous window |  |
| `ALT + code:49` | Next window of this app (key left of 1) |  |
| `SHIFT + ALT + code:49` | Previous window of this app (key left of 1) |  |
| `SUPER + TAB` | Overview |  |
| `SUPER + SHIFT + TAB` | Overview, previous workspace |  |
| `SUPER + 1` | Workspace 1 |  |
| `SUPER + SHIFT + 1` | Move window to workspace 1 |  |
| `SUPER + SHIFT + ALT + 1` | Send window to workspace 1 (stay here) |  |
| `SUPER + 2` | Workspace 2 |  |
| `SUPER + SHIFT + 2` | Move window to workspace 2 |  |
| `SUPER + SHIFT + ALT + 2` | Send window to workspace 2 (stay here) |  |
| `SUPER + 3` | Workspace 3 |  |
| `SUPER + SHIFT + 3` | Move window to workspace 3 |  |
| `SUPER + SHIFT + ALT + 3` | Send window to workspace 3 (stay here) |  |
| `SUPER + 4` | Workspace 4 |  |
| `SUPER + SHIFT + 4` | Move window to workspace 4 |  |
| `SUPER + SHIFT + ALT + 4` | Send window to workspace 4 (stay here) |  |
| `SUPER + 5` | Workspace 5 |  |
| `SUPER + SHIFT + 5` | Move window to workspace 5 |  |
| `SUPER + SHIFT + ALT + 5` | Send window to workspace 5 (stay here) |  |
| `SUPER + 6` | Workspace 6 |  |
| `SUPER + SHIFT + 6` | Move window to workspace 6 |  |
| `SUPER + SHIFT + ALT + 6` | Send window to workspace 6 (stay here) |  |
| `SUPER + 7` | Workspace 7 |  |
| `SUPER + SHIFT + 7` | Move window to workspace 7 |  |
| `SUPER + SHIFT + ALT + 7` | Send window to workspace 7 (stay here) |  |
| `SUPER + 8` | Workspace 8 |  |
| `SUPER + SHIFT + 8` | Move window to workspace 8 |  |
| `SUPER + SHIFT + ALT + 8` | Send window to workspace 8 (stay here) |  |
| `SUPER + 9` | Workspace 9 |  |
| `SUPER + SHIFT + 9` | Move window to workspace 9 |  |
| `SUPER + SHIFT + ALT + 9` | Send window to workspace 9 (stay here) |  |
| `SUPER + 0` | Workspace 10 |  |
| `SUPER + SHIFT + 0` | Move window to workspace 10 |  |
| `SUPER + SHIFT + ALT + 0` | Send window to workspace 10 (stay here) |  |
| `SUPER + CTRL + TAB` | Last workspace |  |
| `SUPER + wheel down` | Next workspace (wheel) |  |
| `SUPER + wheel up` | Previous workspace (wheel) |  |
| `SUPER + S` | Scratchpad |  |
| `SUPER + ALT + S` | Send window to the scratchpad |  |
| `CTRL + ALT + TAB` | Next monitor |  |
| `SHIFT + CTRL + ALT + TAB` | Previous monitor |  |
| `SUPER + SHIFT + ALT + LEFT` | Move workspace to the monitor left |  |
| `SUPER + SHIFT + ALT + RIGHT` | Move workspace to the monitor right |  |
| `SUPER + SHIFT + ALT + UP` | Move workspace to the monitor up |  |
| `SUPER + SHIFT + ALT + DOWN` | Move workspace to the monitor down |  |
| `XF86AudioRaiseVolume` | Volume up | also locked |
| `XF86AudioLowerVolume` | Volume down | also locked |
| `ALT + XF86AudioRaiseVolume` | Volume up 1% | also locked |
| `ALT + XF86AudioLowerVolume` | Volume down 1% | also locked |
| `XF86AudioMute` | Mute | also locked |
| `XF86AudioMicMute` | Mute microphone | also locked |
| `XF86MonBrightnessUp` | Brightness up | also locked |
| `XF86MonBrightnessDown` | Brightness down | also locked |
| `ALT + XF86MonBrightnessUp` | Brightness up 1% | also locked |
| `ALT + XF86MonBrightnessDown` | Brightness down 1% | also locked |
| `SHIFT + XF86MonBrightnessUp` | Brightness to maximum | also locked |
| `SHIFT + XF86MonBrightnessDown` | Brightness to minimum | also locked |
| `XF86AudioPlay` | Play / pause | also locked |
| `XF86AudioPause` | Play / pause | also locked |
| `XF86AudioNext` | Next track | also locked |
| `XF86AudioPrev` | Previous track | also locked |
