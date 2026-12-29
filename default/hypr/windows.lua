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

-- Floating or tiling per app (`nagi app mode`; its rules are <config>/hypr/app-modes.lua).
-- A window Hyprland floats by itself (a dialog, a fixed size) is tagged nagi-dialog as it
-- opens, so a "tile" chosen later leaves it where it is. The rule's own tag can't say that
-- alone: it also lands on a window floated afterwards.
hl.window_rule({ name = "nagi-float-probe", match = { float = true }, tag = "+nagi-float-probe" })
hl.on("window.open_early", function(w)
  for _, tag in ipairs(w.tags or {}) do
    if tag:match("^nagi%-float%-probe%*?$") then
      hl.dispatch(hl.dsp.window.tag({ window = "address:" .. w.address, tag = "+nagi-dialog" }))
    end
  end
end)

-- global: `nagi app mode` floats an open window with it. width, height 0: most of the
-- monitor (Hyprland would give it the tile's size, partly off the screen)
function nagi_app_float(address, width, height)
  local selector = "address:" .. address
  local window = hl.get_window(selector)
  if not window or not window.monitor then return end
  local monitor = window.monitor
  local scale = monitor.scale or 1
  local w, h = monitor.width / scale, monitor.height / scale
  if width > 0 then width, height = math.min(width, w - 80), math.min(height, h - 120)
  else width, height = w * 0.6, h * 0.7 end
  hl.dispatch(hl.dsp.window.float({ window = selector, action = "enable" }))
  hl.dispatch(hl.dsp.window.resize({ window = selector, x = math.floor(width), y = math.floor(height) }))
  hl.dispatch(hl.dsp.window.center({ window = selector }))
end
