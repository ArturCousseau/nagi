-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                        NAGI EMERGENCY CONFIG                         ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  For when the base config or user.lua leaves the session unusable.   ║
-- ║  From a TTY:  Hyprland -c /path/to/nagi/default/hypr/fallback.lua    ║
-- ║  Depends on nothing else in the repo.                                ║
-- ║                                                                      ║
-- ║  SUPER + RETURN         terminal                                     ║
-- ║  SUPER + Q              close window                                 ║
-- ║  SUPER + SHIFT + ESCAPE leave Hyprland                               ║
-- ║  SUPER + 1–4            workspace (+ SHIFT: move the window)         ║
-- ╚══════════════════════════════════════════════════════════════════════╝

hl.monitor({ output = "", mode = "preferred", position = "auto", scale = "auto" })
hl.config({ input = { kb_layout = "us" } })

-- the first terminal that exists
local terminal = [[sh -c 'for t in "$TERMINAL" foot ghostty alacritty kitty xterm; do ]]
  .. [[[ -n "$t" ] && command -v "$t" >/dev/null && exec "$t"; done']]

hl.bind("SUPER + RETURN", hl.dsp.exec_cmd(terminal), { description = "Terminal" })
hl.bind("SUPER + Q", hl.dsp.window.close(), { description = "Close window" })
hl.bind("SUPER + SHIFT + ESCAPE", hl.dsp.exit(), { description = "Leave Hyprland" })
for i = 1, 4 do
  hl.bind("SUPER + " .. i, hl.dsp.focus({ workspace = tostring(i) }), { description = "Workspace " .. i })
  hl.bind("SUPER + SHIFT + " .. i, hl.dsp.window.move({ workspace = tostring(i) }),
    { description = "Move window to workspace " .. i })
end
