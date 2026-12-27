-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                        WHERE WORKSPACES GO                           ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  Hyprland has no main display: this is Nagi's (task 41b). The choice ║
-- ║  is the user's, in ~/.config/nagi/settings.json (`displays`, set by  ║
-- ║  `nagi display primary` and `nagi workspace monitor`); settings.lua, ║
-- ║  loaded last, turns it into the global `nagi_display` and one rule   ║
-- ║  per workspace that has a monitor. This file keeps each on its       ║
-- ║  monitor while that one is on, and on the main display (or the next  ║
-- ║  monitor) while it is off, unplugged or behind a closed lid; they    ║
-- ║  go back when it does.                                               ║
-- ║  See docs/agents/monitors.md.                                        ║
-- ╚══════════════════════════════════════════════════════════════════════╝

-- nagi_display (settings.lua): { primary = "desc:<make model serial>" or a port (a headless
-- output has no description; "": no main display), workspaces = { 1, 2, 3, 4, 5 } (the ones on
-- the main display), second = { 6, 8 } (the ones on the other monitor), monitors =
-- { [7] = "desc:…" } (the ones fixed to a monitor), removed = { 8 } (taken out by the user) }.
-- Read at each event: settings.lua loads after this file.
local function choice()
  local d = rawget(_G, "nagi_display")
  if type(d) ~= "table" or type(d.primary) ~= "string" or type(d.workspaces) ~= "table" then
    return nil
  end
  if d.primary == "" and type(d.monitors) ~= "table" then return nil end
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

-- the monitors a workspace can be on. `lit`: the ones on and not a closed panel (all the ones
-- on when that leaves none). `gone`: a monitor being removed, which Hyprland still lists during
-- the event
local function lit_monitors(gone)
  local closed = lid_closed()
  local on, lit = {}, {}
  for _, m in ipairs(hl.get_monitors()) do
    if not m.is_mirror and m.name ~= gone then
      on[#on + 1] = m
      if not (closed and internal(m)) then lit[#lit + 1] = m end
    end
  end
  if #lit == 0 then lit = on end
  table.sort(lit, function(a, b) return a.id < b.id end)
  return lit
end

local function find(lit, selector)
  for _, m in ipairs(lit) do
    if matches(m, selector) then return m end
  end
end

-- the main display when it is lit, else the next monitor on, lowest id first
local function main_display(d, lit)
  return find(lit, d.primary) or lit[1]
end

-- the other monitor: the first lit one that isn't the main display, when there is one
local function second_display(d, lit)
  local main = main_display(d, lit)
  for _, m in ipairs(lit) do
    if m.name ~= main.name then return m end
  end
  return main
end

-- the second monitor's workspaces. A settings.lua written before "second" existed names none:
-- then the rest of 1–10
local function second_ids(d)
  if d.second then return d.second end
  local taken, rest = {}, {}
  for _, id in ipairs(d.workspaces) do taken[id] = true end
  for id in pairs(d.monitors or {}) do taken[id] = true end
  for id = 1, 10 do
    if not taken[id] then rest[#rest + 1] = id end
  end
  return rest
end

-- id → the monitor it goes to now; ids in order. A monitor of its own that is off, unplugged or
-- behind a closed lid: the main display's place, the choice kept
local function targets(d, lit)
  local to, ids = {}, {}
  if d.primary ~= "" then
    for _, id in ipairs(d.workspaces) do to[id] = main_display(d, lit) end
    for _, id in ipairs(second_ids(d)) do to[id] = second_display(d, lit) end
  end
  for id, selector in pairs(d.monitors or {}) do
    to[id] = find(lit, selector) or main_display(d, lit)
  end
  for id in pairs(to) do ids[#ids + 1] = id end
  table.sort(ids)
  return ids, to
end

-- Hyprland moves workspaces and the focus by itself while a monitor comes or goes, before
-- monitor.added / removed fire: what the person was on is noted at the first event of the
-- change (layout_changed or a workspace moving) and dropped a moment later
local before = nil

local function remember()
  if before or #hl.get_monitors() == 0 then return end
  local ws, w = hl.get_active_workspace(), hl.get_active_window()
  if not ws then return end
  local here = w and w.workspace and w.workspace.id == ws.id
  before = { workspace = ws.id, window = here and w.address or nil }
  hl.timer(function() before = nil end, { type = "oneshot", timeout = 500 })
end

-- back to the window (or workspace) the person was on
local function refocus(was)
  if not was then return end
  local ws, w = hl.get_active_workspace(), hl.get_active_window()
  if ws and ws.id == was.workspace and (not was.window or (w and w.address == was.window)) then return end
  -- the workspace first: focusing the window that already has the keyboard does nothing
  if (not ws or ws.id ~= was.workspace) and hl.get_workspace(was.workspace) then
    hl.dispatch(hl.dsp.focus({ workspace = tostring(was.workspace) }))
  end
  if was.window and hl.get_window("address:" .. was.window) then
    hl.dispatch(hl.dsp.focus({ window = "address:" .. was.window }))
  end
end

-- a rule per workspace for where it goes now, made here: hyprmoncfg appends its own workspace
-- plan after Nagi's config, so settings.lua's rules don't have the last word, and only here is
-- it known which monitor is second. Second ones aren't made persistent
local function set_rules(d, ids, to)
  local second = {}
  for _, id in ipairs(second_ids(d)) do second[id] = true end
  for _, id in ipairs(ids) do
    local rule = { workspace = tostring(id), monitor = to[id].name }
    if not second[id] then rule.persistent = true end
    hl.workspace_rule(rule)
  end
  -- one taken out goes when it is empty, whatever a plan says
  for _, id in ipairs(d.removed or {}) do
    hl.workspace_rule({ workspace = tostring(id), persistent = false })
  end
end

-- the second monitor, showing an empty workspace nobody gave it, shows the first of its own
local function show_second(d, lit, to)
  local ids = second_ids(d)
  if d.primary == "" or #ids == 0 then return end
  local monitor = to[ids[1]]
  if monitor.name == main_display(d, lit).name then return end
  local shown = monitor.active_workspace
  if shown and not to[shown.id] and shown.windows == 0 then
    hl.dispatch(hl.dsp.focus({ monitor = monitor.name }))
    hl.dispatch(hl.dsp.focus({ workspace = tostring(ids[1]) }))
    return true
  end
end

local function arrange(gone)
  local d = choice()
  if not d then return end
  local lit = lit_monitors(gone)
  if #lit == 0 then return end
  local ids, to = targets(d, lit)
  local was = before
  if not was then
    local ws, w = hl.get_active_workspace(), hl.get_active_window()
    local here = ws and w and w.workspace and w.workspace.id == ws.id
    was = ws and { workspace = ws.id, window = here and w.address or nil }
  end
  set_rules(d, ids, to)
  local moved = {}
  for _, id in ipairs(ids) do
    local ws = hl.get_workspace(id)
    if ws and ws.monitor and ws.monitor.name ~= to[id].name then
      hl.dispatch(hl.dsp.workspace.move({ workspace = tostring(id), monitor = to[id].name }))
      moved[#moved + 1] = id .. " to " .. to[id].name
    end
  end
  local shown = show_second(d, lit, to)
  if #moved > 0 then print("nagi: workspaces " .. table.concat(moved, ", ")) end
  if shown or #moved > 0 or before then refocus(was) end
end

-- a monitor's teardown is under way during its event: act a moment later. No monitor: nothing
-- to arrange, and `Hyprland --verify-config` (which has none) crashes on any timer (0.57.2)
local function later(fn)
  if #hl.get_monitors() == 0 then return end
  hl.timer(fn, { type = "oneshot", timeout = 1 })
end

-- hyprmoncfgd, after it applies a profile (a reload), moves workspaces by its own plan. For
-- SETTLE seconds after a reload or a monitor coming or going (os.time: whole seconds), a
-- workspace with a monitor moved off is put back; later, a move by hand stays.
local SETTLE = 8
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
    local to = d and d.primary ~= "" and main_display(d, lit_monitors())
    if to then hl.dispatch(hl.dsp.focus({ monitor = to.name })) end
  end)
end)
hl.on("config.reloaded", function() settle(); later(arrange) end)
hl.on("monitor.layout_changed", remember)
hl.on("monitor.added", function() remember(); settle(); later(arrange) end)
hl.on("monitor.removed", function(monitor)
  local name = monitor and monitor.name
  remember()
  settle()
  later(function() arrange(name) end)
end)
hl.on("workspace.move_to_monitor", function()
  remember()
  if os.time() <= settling_until then later(arrange) end
end)
