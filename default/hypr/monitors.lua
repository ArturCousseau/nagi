-- ════════════════════════════════════════════════════════════════════════
-- MONITORS
-- ════════════════════════════════════════════════════════════════════════

-- Any screen: its preferred mode, placed and scaled by Hyprland.
hl.monitor({ output = "", mode = "preferred", position = "auto", scale = "auto" })

-- The layout of the active hyprmoncfg profile (`nagi monitor`, Settings > Displays), when
-- the daemon has written one. NAGI_HYPR_USER_DIR: another folder, for tests.
local dir = os.getenv("NAGI_HYPR_USER_DIR")
  or ((os.getenv("XDG_CONFIG_HOME") or (os.getenv("HOME") .. "/.config")) .. "/hypr")
local generated = io.open(dir .. "/hyprmoncfg-monitors.lua", "r")
if generated then
  generated:close()
  dofile(dir .. "/hyprmoncfg-monitors.lua")
end
