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

local config = os.getenv("NAGI_CONFIG_DIR")
  or (os.getenv("XDG_CONFIG_HOME") or (os.getenv("HOME") .. "/.config")) .. "/nagi"

local function theme_id()
  local settings = read(config .. "/settings.json") or ""
  -- its own keys only: `accents` holds names of themes
  local appearance = (settings:match('"appearance"%s*:%s*(%b{})') or ""):sub(2, -2):gsub("%b{}", "")
  local id = appearance:match('"theme"%s*:%s*"([^"]*)"') or ""
  local renamed = { ["nagi-dark"] = "nagi-shizuka" }
  id = renamed[id] or id
  if id ~= "" and id:match("^[%w][%w._-]*$") then
    if read(root .. "/themes/" .. id .. "/theme.json") then return id, false end
    if read(config .. "/themes/" .. id .. "/theme.json") then return id, true end
  end
  if id ~= "" then print("Nagi: theme '" .. id .. "' is not installed; using nagi-shizuka") end
  return "nagi-shizuka", false
end

-- the accent chosen for that theme (`nagi theme accent`): appearance.accents, { "<theme>": "<accent>" }
local function accent_id(id)
  local settings = read(config .. "/settings.json") or ""
  local appearance = settings:match('"appearance"%s*:%s*(%b{})') or ""
  local all = appearance:match('"accents"%s*:%s*(%b{})') or ""
  for theme, accent in all:gmatch('"([^"]*)"%s*:%s*"([^"]*)"') do
    if theme == id then return accent end
  end
end

local function quote(s)
  return "'" .. s:gsub("'", "'\\''") .. "'"
end

-- A theme of the user's goes over its base by the shell's own rule (shell/js/themes.js), run
-- by `nagi theme resolve`; without node, or an answer: nagi-shizuka
local id, own = theme_id()
local theme = root .. "/themes/" .. id .. "/theme.json"
local text
if own then
  local p = io.popen("NAGI_PATH=" .. quote(root) .. " NAGI_CONFIG_DIR=" .. quote(config) .. " node "
    .. quote(root .. "/bin/nagi-theme.mjs") .. " resolve " .. quote(id) .. " 2>/dev/null")
  if p then text = p:read("a"); p:close() end
  if not text or text == "" then theme = root .. "/themes/nagi-shizuka/theme.json"; text = nil end
end
local tokens = text or read(theme) or ""

-- the text from a top-level key on ("": not there): a plain search, so a pattern never runs over
-- the whole theme (it took ten times longer)
local function from(key)
  local at = tokens:find('\n  "' .. key .. '"', 1, true) or tokens:find('"' .. key .. '"', 1, true)
  return at and tokens:sub(at) or ""
end
local colors = tokens:match('"color"%s*:%s*(%b{})') or ""

-- A theme of Nagi's with a list of accents: the chosen one's color, else the first's. Read here,
-- so a login in one starts no node; `resolve` gives a user's theme with it already in
local accent
if not own then
  local want, list = accent_id(id), from("accents"):match('^%s*"accents"%s*:%s*(%b[])') or ""
  for entry in list:gmatch("%b{}") do
    local active = entry:match('"active"%s*:%s*("#%x+")')
    if active and (not accent or entry:match('"id"%s*:%s*"([^"]*)"') == want) then accent = '"active": ' .. active end
  end
end

local function color(name)
  local hex = (name == "active" and accent or colors):match('"' .. name .. '"%s*:%s*"#(%x+)"')
  -- #aarrggbb, as Qt writes it: Hyprland takes rrggbbaa
  if hex and #hex == 8 then return "rgba(" .. hex:sub(3) .. hex:sub(1, 2) .. ")" end
  if not hex or #hex ~= 6 then
    print("Nagi: theme color '" .. name .. "' missing in " .. theme)
    hex = "ff00ff"
  end
  return "rgb(" .. hex .. ")"
end

-- The theme's `window` group. Nagi's two: a 1 px border, square, opaque, no blur
local group = from("window"):match('^%s*"window"%s*:%s*(%b{})') or ""
local function window(name, fallback)
  return tonumber(group:match('"' .. name .. '"%s*:%s*(-?[%d%.]+)')) or fallback
end
local blur = window("blur", 0)

-- WINDOWS
-- ───────
-- Native borders: the active window in the theme's active color. No shadow.
hl.config({
  general = {
    gaps_in = window("gapsIn", 4),
    gaps_out = window("gapsOut", 8),
    border_size = window("border", 1),
    col = {
      active_border = color("active"),
      inactive_border = color("border"),
    },
    layout = "dwindle",
    resize_on_border = true,
  },
  decoration = {
    rounding = window("radius", 0),
    active_opacity = window("opacity", 1),
    inactive_opacity = window("inactiveOpacity", 1),
    -- a film, a game: nothing shows through a window that has the whole screen
    fullscreen_opacity = 1,
    shadow = { enabled = false },
    -- one number: how far it spreads, and from 4 on one pass more, or it would show as blocks
    -- (none: Hyprland's own size stays, for a user.lua that only turns it on)
    blur = blur > 0 and { enabled = true, size = blur, passes = blur >= 7 and 3 or blur >= 4 and 2 or 1 } or { enabled = false },
  },
  dwindle = {
    -- a split keeps its direction (SUPER + J turns it), new windows go right / below
    preserve_split = true,
    force_split = 2,
  },
})

-- Always whole: the settings window (text to read) and a recording's camera window. Here, before
-- animations.lua: the last rule wins, and the minimize fade must
hl.window_rule({
  name = "nagi-opaque",
  match = { class = "^nagi-(settings|camera)$" },
  opacity = "1 override 1 override 1 override",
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
