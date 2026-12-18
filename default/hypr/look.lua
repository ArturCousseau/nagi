-- ════════════════════════════════════════════════════════════════════════
-- LOOK
-- ════════════════════════════════════════════════════════════════════════

local root = nagi_path or os.getenv("NAGI_PATH")

-- THEME COLORS
-- ────────────
-- From the theme the shell reads, so a color lives in one place. A missing one: magenta
-- and a warning, as in the shell.
local theme = root .. "/themes/nagi-shizuka/theme.json"
local colors = ""
local f = io.open(theme, "r")
if f then
  colors = f:read("a"):match('"color"%s*:%s*(%b{})') or ""
  f:close()
end

local function color(name)
  local hex = colors:match('"' .. name .. '"%s*:%s*"#(%x%x%x%x%x%x)"')
  if not hex then
    print("Nagi: theme color '" .. name .. "' missing in " .. theme)
    hex = "ff00ff"
  end
  return "rgb(" .. hex .. ")"
end

-- WINDOWS
-- ───────
-- Native borders: the active window in stamp red. Square, flat, no blur, no shadow.
hl.config({
  general = {
    gaps_in = 4,
    gaps_out = 8,
    border_size = 1,
    col = {
      active_border = color("active"),
      inactive_border = color("border"),
    },
    layout = "dwindle",
    resize_on_border = true,
  },
  decoration = {
    rounding = 0,
    shadow = { enabled = false },
    blur = { enabled = false },
  },
  dwindle = {
    -- a split keeps its direction (SUPER + J turns it), new windows go right / below
    preserve_split = true,
    force_split = 2,
  },
})

-- COMPOSITOR
-- ──────────
hl.config({
  misc = {
    disable_hyprland_logo = true,
    disable_splash_rendering = true,
    force_default_wallpaper = 0,
    background_color = color("bg"),
    -- a Nagi shell restarted while the session is locked takes the lock over again
    -- (shell/lock/Lock.qml); without this Hyprland keeps its "lockscreen app died" screen
    allow_session_lock_restore = true,
  },
  ecosystem = {
    no_update_news = true,
    no_donation_nag = true,
  },
})
