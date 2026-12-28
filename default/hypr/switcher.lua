-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                      ALT-TAB AND OVERVIEW KEYS                       ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  What the keys of alt-tab and the overview run (bindings.lua binds   ║
-- ║  them). The shell is told by events on Hyprland's own socket, which  ║
-- ║  it reads already: no process between the key and the screen.        ║
-- ║      nagi-switch,<alttab|overview>,<action>[,<argument>]             ║
-- ║  shell/windows/js/switcher.js reads them.                            ║
-- ╚══════════════════════════════════════════════════════════════════════╝

local nagi = "'" .. (nagi_path or os.getenv("NAGI_PATH")) .. "/bin/nagi' "

-- TELLING THE SHELL
-- ─────────────────
-- A shell that isn't there has none of its layers: then the command runs, and a notice of
-- Hyprland's says why nothing opened. True when the shell was told.
function nagi_tell(event, command)
  for _, l in ipairs(hl.get_layers({})) do
    if l.namespace:sub(1, 5) == "nagi-" then
      hl.dispatch(hl.dsp.event(event))
      return true
    end
  end
  hl.exec_cmd(nagi .. command .. " || hyprctl eval 'hl.notification.create({ text = "
    .. '"Nagi: the shell is not running. In a terminal: nagi shell restart"' .. ", timeout = 8000 })'")
  return false
end

local function send(view, action, argument)
  hl.dispatch(hl.dsp.event("nagi-switch," .. view .. "," .. action .. (argument and "," .. argument or "")))
end

-- WHAT IS HELD
-- ────────────
-- A release bind on a modifier doesn't fire once another key was pressed while it was held
-- (task 41b), so the keys themselves are watched while one of these binds is down, by their
-- keycodes (their place, whatever the layout):
--   the modifiers of the bind let go    `release`: alt-tab switches, an overview that was
--                                       advanced goes to the workspace it shows
--   the key still down after the keyboard's own delay (input.repeat_delay)
--                                       `repeat,next|prev` every REPEAT ms, whatever the
--                                       keyboard's rate; Shift turns it round
--   the key let go                      `up`: a repeat not drawn yet is taken back
-- The timers are made at the first use, not here: one made while the config loads crashed
-- `Hyprland --verify-config` (0.57.2, core dump).
local WATCH = 8
local REPEAT = 125
local GROUPS = { ALT = { 64, 108 }, SUPER = { 133, 134 }, CTRL = { 37, 105 }, SHIFT = { 50, 62 } }
local ARROWS = { 111, 113, 114, 116 }
local MODIFIER = { [66] = true, [77] = true, [92] = true, [203] = true, [204] = true, [205] = true, [206] = true, [207] = true }
for _, codes in pairs(GROUPS) do
  for _, c in ipairs(codes) do MODIFIER[c] = true end
end

local function any(codes)
  for _, c in ipairs(codes) do
    if hl.is_key_down(c) then return true end
  end
  return false
end

-- the keys down now that aren't modifiers: the bind's own
local function pressed()
  local down = {}
  for c = 9, 255 do
    if not MODIFIER[c] and hl.is_key_down(c) then down[#down + 1] = c end
  end
  return down
end

local held              -- { view, mods = { groups }, keys = { codes }, back, turns, told }
local watch, again      -- the timers

local function start(timer, ms)
  timer:set_timeout(ms)
  timer:set_enabled(true)
end

local function step()
  if not (held and held.keys) then return again:set_enabled(false) end
  local back = held.back
  if held.turns then back = any(GROUPS.SHIFT) end
  if held.told then send(held.view, "repeat", back and "prev" or "next") end
  start(again, REPEAT)
end

local function look()
  if not held then return watch:set_enabled(false) end
  if held.keys and not any(held.keys) then
    held.keys = nil
    again:set_enabled(false)
    if held.told then send(held.view, "up") end
  end
  for _, group in ipairs(held.mods) do
    if not any(GROUPS[group]) then
      -- a remapper (keyd) lets the modifier go to send an arrow as another key
      if any(ARROWS) then return end
      local h = held
      held = nil
      again:set_enabled(false)
      watch:set_enabled(false)
      if h.told then send(h.view, "release")
      -- the command that opened it has to be there first
      elseif h.view == "alttab" then hl.exec_cmd("sleep 0.5; " .. nagi .. "alttab release") end
      return
    end
  end
end

local function hold(view, mods, back, turns, told)
  held = { view = view, mods = mods, keys = pressed(), back = back, turns = turns, told = told }
  local delay = math.max(150, tonumber(hl.get_config("input.repeat_delay")) or 600)
  if watch then
    watch:set_enabled(true)
    start(again, delay)
  else
    watch = hl.timer(look, { timeout = WATCH, type = "repeat" })
    again = hl.timer(step, { timeout = delay, type = "repeat" })
  end
end

-- ALT-TAB
-- ───────
-- back: the previous window; app: this app's windows only
function nagi_alttab(back, app)
  local action = back and "prev" or "next"
  return function()
    local told = nagi_tell("nagi-switch,alttab," .. action .. (app and ",app" or ""), "alttab " .. action .. (app and " --app" or ""))
    hold("alttab", { "ALT" }, back, true, told)
  end
end

-- OVERVIEW
-- ────────
-- keys: the bind's own. Its modifiers held, every press after the one that opens it
-- advances a workspace; a key with no modifier only opens and closes it.
function nagi_overview(keys, back)
  local mods = {}
  for part in keys:upper():gmatch("[^+]+") do
    local m = part:gsub("%s", "")
    if GROUPS[m] and not (back and m == "SHIFT") then mods[#mods + 1] = m end
  end
  local own_shift = not back and keys:upper():find("SHIFT", 1, true) ~= nil
  return function()
    if #mods == 0 then
      nagi_tell("nagi-switch,overview,toggle", "overview toggle")
      return
    end
    local told = nagi_tell("nagi-switch,overview," .. (back and "prev" or "next"), "overview toggle")
    hold("overview", mods, back, not own_shift, told)
  end
end

-- With the overview open, the keys that focus, swap and resize act on its selected window, not
-- on the one with the focus under it. Everywhere else they are Hyprland's own.
local DIRECTIONS = { l = "left", r = "right", u = "up", d = "down", left = "left", right = "right", up = "up", down = "down" }

local function overview_open()
  return #hl.get_layers({ namespace = "nagi-overview" }) > 0
end

function nagi_focus(direction)
  return function()
    if overview_open() then return send("overview", "select", DIRECTIONS[direction]) end
    hl.dispatch(hl.dsp.focus({ direction = direction }))
  end
end

function nagi_swap(direction)
  return function()
    if overview_open() then return send("overview", "swap", DIRECTIONS[direction]) end
    hl.dispatch(hl.dsp.window.swap({ direction = direction }))
  end
end

-- x, y: how much wider and taller, in px
function nagi_resize(x, y)
  return function()
    if overview_open() then return send("overview", "resize", string.format("%d %d", x, y)) end
    hl.dispatch(hl.dsp.window.resize({ x = x, y = y, relative = true }))
  end
end

-- SUPER + ESC while SUPER is held over the overview closes it; the power menu everywhere else
function nagi_power_menu()
  if overview_open() then return send("overview", "close") end
  hl.exec_cmd(nagi .. "power menu")
end
