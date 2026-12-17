-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                          THE MAIN DISPLAY                            ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  Hyprland has no main display: this is Nagi's (task 41b). The choice ║
-- ║  is the user's, in ~/.config/nagi/settings.json (`displays`, set by  ║
-- ║  `nagi display primary`); settings.lua, loaded last, turns it into   ║
-- ║  the global `nagi_display` and one workspace rule per main           ║
-- ║  workspace. This file keeps those workspaces on the main display     ║
-- ║  while it is on, and on the next monitor while it is off,            ║
-- ║  unplugged or behind a closed lid; they go back when it does.        ║
-- ║  See docs/agents/monitors.md.                                        ║
-- ╚══════════════════════════════════════════════════════════════════════╝

-- nagi_display (settings.lua): { primary = "desc:<make model serial>" or a port (a headless
-- output has no description), workspaces = { 1, 2, 3, 4 } }. Read at each event: settings.lua
-- loads after this file.
local function choice()
  local d = rawget(_G, "nagi_display")
  if type(d) ~= "table" or type(d.primary) ~= "string" or d.primary == "" or type(d.workspaces) ~= "table" then
    return nil
  end
  return d
end

local function matches(monitor, selector)
  if selector:sub(1, 5) == "desc:" then return monitor.description == selector:sub(6) end
  return monitor.name == selector
end

-- Tests in nested only: NAGI_LID_FILE (a file saying open / closed) and NAGI_INTERNAL (a port
-- that counts as a built-in panel)
local nested = os.getenv("NAGI_NESTED") == "1"

local function internal(monitor)
  return monitor.name:match("^eDP") or monitor.name:match("^LVDS") or monitor.name:match("^DSI")
    or (nested and monitor.name == os.getenv("NAGI_INTERNAL"))
end

local function lid_closed()
  local text
  local file = nested and os.getenv("NAGI_LID_FILE") or nil
  if file then
    local f = io.open(file, "r")
    if f then text = f:read("a"); f:close() end
  else
    local p = io.popen("cat /proc/acpi/button/lid/*/state 2>/dev/null")
    if p then text = p:read("a"); p:close() end
  end
  return text ~= nil and text:find("closed") ~= nil
end

-- where the main workspaces go: the main display when it is on (and not a closed panel),
-- else the next monitor on, lowest id first. `gone`: a monitor being removed, which Hyprland
-- still lists during the event
local function target(d, gone)
  local closed = lid_closed()
  local on, lit = {}, {}
  for _, m in ipairs(hl.get_monitors()) do
    if not m.is_mirror and m.name ~= gone then
      on[#on + 1] = m
      if not (closed and internal(m)) then lit[#lit + 1] = m end
    end
  end
  if #lit == 0 then lit = on end
  for _, m in ipairs(lit) do
    if matches(m, d.primary) then return m end
  end
  table.sort(lit, function(a, b) return a.id < b.id end)
  return lit[1]
end

local function arrange(gone)
  local d = choice()
  if not d then return end
  local to = target(d, gone)
  if not to then return end
  local window = hl.get_active_window()
  local current = hl.get_active_workspace()
  local moved = {}
  for _, id in ipairs(d.workspaces) do
    local ws = hl.get_workspace(id)
    if ws and ws.monitor and ws.monitor.name ~= to.name then
      hl.dispatch(hl.dsp.workspace.move({ workspace = tostring(id), monitor = to.name }))
      moved[#moved + 1] = tostring(id)
    end
  end
  if #moved == 0 then return end
  print("nagi: main workspaces " .. table.concat(moved, ", ") .. " to " .. to.name)
  -- moving a workspace can move the focus: back to the window (or workspace) it was on
  if window and hl.get_window("address:" .. window.address) then
    hl.dispatch(hl.dsp.focus({ window = "address:" .. window.address }))
  elseif current then
    hl.dispatch(hl.dsp.focus({ workspace = tostring(current.id) }))
  end
end

-- a monitor's teardown is under way during its event: act a moment later. No monitor: nothing
-- to arrange, and `Hyprland --verify-config` (which has none) crashes on any timer (0.57.2)
local function later(fn)
  if #hl.get_monitors() == 0 then return end
  hl.timer(fn, { type = "oneshot", timeout = 1 })
end

-- hyprmoncfgd, after it applies a profile (a reload), moves workspaces by its own plan. For
-- SETTLE seconds after a reload or a monitor coming or going (os.time: whole seconds), a main
-- workspace moved off is put back; later, a move by hand stays.
local SETTLE = 3
local settling_until = 0
local function settle()
  settling_until = os.time() + SETTLE
end

-- at login the focus starts on the main display
hl.on("hyprland.start", function()
  settle()
  later(function()
    arrange()
    local d = choice()
    local to = d and target(d)
    if to then hl.dispatch(hl.dsp.focus({ monitor = to.name })) end
  end)
end)
hl.on("config.reloaded", function() settle(); later(arrange) end)
hl.on("monitor.added", function() settle(); later(arrange) end)
hl.on("monitor.removed", function(monitor)
  local name = monitor and monitor.name
  settle()
  later(function() arrange(name) end)
end)
hl.on("workspace.move_to_monitor", function()
  if os.time() <= settling_until then later(arrange) end
end)
