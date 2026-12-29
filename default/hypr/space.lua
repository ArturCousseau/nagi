-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                     THE SHELL'S SPACE, KEPT                          ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  When the Nagi shell ends (a restart, a crash), the space its bar    ║
-- ║  and dock had is kept, so no window moves, until the next shell's    ║
-- ║  are on the screen. Let go when they are, after LIMIT seconds with   ║
-- ║  no shell, by `nagi shell stop` and by a reload.                     ║
-- ║  Nothing here runs while a shell stays up.                           ║
-- ║  See docs/agents/hypr.md.                                            ║
-- ╚══════════════════════════════════════════════════════════════════════╝

-- How nothing moves: Hyprland says "layer.closed" before it takes the space back and
-- "layer.opened" right after it gives the new one, and a window is told its size only at the
-- end of the round of events. A change made inside those two is one with the layer's own.
-- The space is kept as wider outer gaps (a workspace rule per monitor): they are read at each
-- layout, and touch no monitor rule.
-- The shell's half: the bar and the dock ask for their space together with their first
-- picture, not before (shell/bar/Bar.qml), as nothing here is told of that request.

local LIMIT = 10      -- seconds without a new shell
local EDGE = { ["nagi-bar"] = "top", ["nagi-dock"] = "bottom" }

local kept = {}       -- monitor name → { top, bottom }
local closing = {}    -- monitor name → what it had when layers began to close, in this round
local limit           -- the timer; made at the first use (`--verify-config` crashes on one)
local busy = false


-- THE CONFIG'S OWN RULES
-- ──────────────────────
-- They can't be read back, so they are noted as they are made: this file loads first. A rule
-- with gaps of its own (`w[tv1]` with none, say) has the space added to them too.
local with_gaps = {}  -- the rules with gaps, in their order
local home = {}       -- workspace → the monitor of its rule
local workspace_rule = hl.workspace_rule

function hl.workspace_rule(rule)
  if type(rule) == "table" and type(rule.workspace) == "string" then
    if rule.gaps_out ~= nil or rule.float_gaps ~= nil then with_gaps[#with_gaps + 1] = rule end
    if type(rule.monitor) == "string" then home[rule.workspace] = rule.monitor end
  end
  return workspace_rule(rule)
end


-- KEEPING IT
-- ──────────
local function wider(value, space)
  if type(value) ~= "table" then
    local n = tonumber(value) or 0
    value = { top = n, right = n, bottom = n, left = n }
  end
  return {
    top = (value.top or 0) + space.top, right = value.right or 0,
    bottom = (value.bottom or 0) + space.bottom, left = value.left or 0,
  }
end

local rules = {}      -- selector → our rule

local function set(selector, gaps_out, float_gaps)
  -- on before it is changed: Hyprland changes a rule that is on in place, and would add a
  -- second one next to one that is off
  if rules[selector] then rules[selector]:set_enabled(true) end
  rules[selector] = workspace_rule({ workspace = selector, gaps_out = gaps_out, float_gaps = float_gaps })
  return selector
end

-- the general gaps on that monitor, then the config's own rules
local function widen(monitor, space, on)
  local here = "m[" .. monitor .. "]"
  local out, float = hl.get_config("general.gaps_out"), hl.get_config("general.float_gaps")
  if type(float) == "table" and math.min(float.top, float.right, float.bottom, float.left) < 0 then float = out end
  -- twice: a selector no rule of the config has, so none of those is changed
  on[set(here .. here, wider(out, space), wider(float, space))] = true
  for _, r in ipairs(with_gaps) do
    local which = r.workspace:match("^%d+$") and "r[" .. r.workspace .. "-" .. r.workspace .. "]"
      or r.workspace:match("^%a%[.*%]$")
    if which then
      on[set(which .. here, r.gaps_out ~= nil and wider(r.gaps_out, space) or nil,
        r.float_gaps ~= nil and wider(r.float_gaps, space) or nil)] = true
    end
  end
end

-- After a workspace rule changes, Hyprland puts every persistent workspace on its rule's
-- monitor. One the person moved to another stays: its rule names that one (displays.lua
-- writes them again when a monitor comes or goes)
local function leave_workspaces()
  for _, ws in ipairs(hl.get_workspaces()) do
    local rule, m = home[ws.name], ws.monitor
    if rule and m and ws.is_persistent and rule ~= m.name and rule ~= "desc:" .. m.description then
      workspace_rule({ workspace = ws.name, monitor = m.name })
    end
  end
end

-- the rules for what is kept now. They count from the next layout
local function write()
  local on = {}
  leave_workspaces()
  for monitor, space in pairs(kept) do
    if space.top > 0 or space.bottom > 0 then widen(monitor, space, on) else kept[monitor] = nil end
  end
  for selector, rule in pairs(rules) do
    if not on[selector] and rule:is_enabled() then rule:set_enabled(false) end
  end
end

-- Lays the windows out now, in this round of events. Hyprland's own refresh does the
-- workspaces on screen; a hidden one is done by taking off a window the fullscreen state it
-- doesn't have
local function layout()
  busy = true
  hl.exec_scheduled_prop_refresh_immediately()
  for _, ws in ipairs(hl.get_workspaces()) do
    local w = not ws.visible and not ws.has_fullscreen and ws:get_windows()[1]
    if w then
      hl.dispatch(hl.dsp.window.fullscreen_state({ internal = 0, client = 0, action = "unset",
        window = "address:" .. w.address }))
    end
  end
  busy = false
end

-- global: `nagi shell stop` calls it (hyprctl eval)
function nagi_space_release()
  if limit then limit:set_enabled(false) end
  closing = {}
  if next(kept) then
    kept = {}
    write()
    layout()
  end
end


-- WHEN
-- ────
local function shell_lives(pid)
  for _, l in ipairs(hl.get_layers({})) do
    if l.mapped and l.pid == pid and l.namespace:sub(1, 5) == "nagi-" then return true end
  end
  return false
end

-- the space goes now: keep it. Whether the shell ended, and what other programs' layers have
-- on that edge, is known at the end of the round
hl.on("layer.closed", function(layer)
  local edge = layer and EDGE[layer.namespace]
  local m = edge and layer.monitor
  if not m then return end
  local c = closing[m.name]
  if not c then
    c = { pid = layer.pid, top = m.reserved.top, bottom = m.reserved.bottom, edges = {} }
    closing[m.name] = c
  end
  c.edges[edge] = true
  local k = kept[m.name] or { top = 0, bottom = 0 }
  k[edge] = c[edge]
  kept[m.name] = k
  write()
end)

-- A shell that ends with a view open (the launcher, the overview) had the keyboard: Hyprland
-- then gives the focus to the window under the pointer, not to the one that had it
local focused         -- the window with the focus when the first of its layers closed
local forget

hl.on("layer.closed", function(layer)
  if focused or not layer or layer.namespace:sub(1, 5) ~= "nagi-" then return end
  local w = hl.get_active_window()
  focused = w and w.address
  -- a view closed by hand: nothing comes after it
  if forget then
    forget:set_timeout(50)
    forget:set_enabled(true)
  else
    forget = hl.timer(function()
      focused = nil
      forget:set_enabled(false)
    end, { timeout = 50, type = "repeat" })
  end
end)

local function focus_back()
  local w = hl.get_active_window()
  if not focused or (w and w.address == focused) or not hl.get_window("address:" .. focused) then return end
  local warps = hl.get_config("cursor.no_warps")
  hl.config({ cursor = { no_warps = true } })
  hl.dispatch(hl.dsp.focus({ window = "address:" .. focused }))
  hl.config({ cursor = { no_warps = warps } })
end

-- the end of the round (Hyprland's refresh after `write`)
hl.on("config.props_refreshed", function()
  if busy or not next(closing) then return end
  local changed, waiting = false, false
  for name, c in pairs(closing) do
    local m = hl.get_monitor(name)
    -- a dock hidden, a bar mapped again: the shell is there, the space goes
    local lives = not m or shell_lives(c.pid)
    for edge in pairs(c.edges) do
      local space = lives and 0 or math.max(0, c[edge] - m.reserved[edge])
      if kept[name] and kept[name][edge] ~= space then
        kept[name][edge] = space
        changed = true
      end
      if space > 0 then waiting = true end
    end
  end
  closing = {}
  if changed then
    write()
    layout()
  end
  if not waiting then return end
  focus_back()
  if limit then
    limit:set_timeout(LIMIT * 1000)
    limit:set_enabled(true)
  else
    limit = hl.timer(nagi_space_release, { timeout = LIMIT * 1000, type = "repeat" })
  end
end)

-- the new one is there: what was kept for it goes. The dock is on one screen, not always the
-- one it was on
hl.on("layer.opened", function(layer)
  local edge = layer and EDGE[layer.namespace]
  if not edge or not next(kept) then return end
  local changed = false
  for name, space in pairs(kept) do
    if space[edge] > 0 and (edge == "bottom" or (layer.monitor and layer.monitor.name == name)) then
      space[edge] = 0
      changed = true
    end
  end
  if changed then
    write()
    layout()
  end
end)


-- STILL LOCKED
-- ────────────
-- The shell is the lock screen too. When it ends locked, Hyprland covers everything, until the next
-- shell asks for the lock again: then it draws the windows until that lock's first picture is
-- there (some 200 ms), or for `lockdead_screen_delay` at most. So that is 0 from one shell's
-- end to a moment after the next one's bar. Not always: each lock would begin with
-- Hyprland's "the lockscreen app died"
local delay           -- the config's own, while it is 0
local back

local function restore()
  if delay then hl.config({ misc = { lockdead_screen_delay = delay } }) end
  delay = nil
  back:set_enabled(false)
end

hl.on("layer.closed", function(layer)
  if not layer or layer.namespace ~= "nagi-bar" then return end
  if back then back:set_enabled(false) end
  if not delay then
    delay = hl.get_config("misc.lockdead_screen_delay")
    hl.config({ misc = { lockdead_screen_delay = 0 } })
  end
end)

hl.on("layer.opened", function(layer)
  if not delay or not layer or layer.namespace ~= "nagi-bar" then return end
  if back then
    back:set_timeout(2000)
    back:set_enabled(true)
  else
    back = hl.timer(restore, { timeout = 2000, type = "repeat" })
  end
end)
