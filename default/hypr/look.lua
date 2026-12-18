-- ════════════════════════════════════════════════════════════════════════
-- LOOK
-- ════════════════════════════════════════════════════════════════════════

local root = nagi_path or os.getenv("NAGI_PATH")

-- THEME COLORS
-- ────────────
-- From the theme the shell reads, so a color lives in one place: appearance.theme of
-- <config>/settings.json (`nagi theme set`, which reloads Hyprland), as shell/Theme.qml
-- reads it. An old id is converted; none, or one with no theme folder: nagi-shizuka.
-- A missing color: magenta and a warning, as in the shell.
local function read(file)
  local h = io.open(file, "r")
  if not h then return nil end
  local text = h:read("a")
  h:close()
  return text
end

local function theme_id()
  local config = os.getenv("NAGI_CONFIG_DIR")
    or (os.getenv("XDG_CONFIG_HOME") or (os.getenv("HOME") .. "/.config")) .. "/nagi"
  local settings = read(config .. "/settings.json") or ""
  local appearance = settings:match('"appearance"%s*:%s*(%b{})') or ""
  local id = appearance:match('"theme"%s*:%s*"([^"]*)"') or ""
  local renamed = { ["nagi-dark"] = "nagi-shizuka" }
  id = renamed[id] or id
  if id ~= "" and id:match("^[%w._-]+$") and id:sub(1, 1) ~= "_"
      and read(root .. "/themes/" .. id .. "/theme.json") then
    return id
  end
  if id ~= "" then print("Nagi: theme '" .. id .. "' is not installed; using nagi-shizuka") end
  return "nagi-shizuka"
end

local theme = root .. "/themes/" .. theme_id() .. "/theme.json"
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
