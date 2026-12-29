-- ════════════════════════════════════════════════════════════════════════
-- WINDOWS
-- ════════════════════════════════════════════════════════════════════════

-- The settings window (shell/settings, `nagi settings open`): the shell's one toplevel,
-- app id nagi-settings (shell.qml's AppId pragma), titled "Settings". It floats, centred, at the size the shell asks for (theme.json
-- settings.width × height); it can still be moved, resized and tiled by hand.
hl.window_rule({
  name = "nagi-settings",
  match = { class = "^nagi-settings$" },
  float = true,
  center = true,
})

-- The installers (`nagi install|remove|update … --terminal`, the menu's way in), the update and
-- the snapshot of Settings: a terminal, app id org.nagi.terminal, over the other windows.
hl.window_rule({
  name = "nagi-terminal",
  match = { class = "^org\\.nagi\\.terminal$" },
  float = true,
  center = true,
  size = "900 600",
})

-- The terminal programs added with `nagi install tui`: org.nagi.tui.float.<name> floats,
-- org.nagi.tui.tile.<name> is a window like the others (no rule).
hl.window_rule({
  name = "nagi-tui-float",
  match = { class = "^org\\.nagi\\.tui\\.float\\..+$" },
  float = true,
  center = true,
  size = "900 600",
})

-- The camera window of a recording (`nagi capture camera`, mpv, app id nagi-camera): it floats
-- over the other windows on every workspace, never takes the focus when it opens, has no border,
-- shadow or corner of its own, and is not in the dock, alt-tab or the overview (the shell hides
-- it). mpv sizes it to the camera's aspect; the supervisor places it where it was last (a drag
-- is mpv's own).
hl.window_rule({
  name = "nagi-camera",
  match = { class = "^nagi-camera$" },
  float = true,
  pin = true,
  no_initial_focus = true,
  no_shadow = true,
  no_blur = true,
  border_size = 0,
  rounding = 0,
  no_anim = true,
})
