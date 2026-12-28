-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                            NAGI KEYBINDS                             ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  Every bind goes through `bind(id, keys, action, opts)` and has a    ║
-- ║  description: `nagi keys`, docs/keys.md and Settings > Shortcuts     ║
-- ║  come from them. An id: the user may change its key or turn it off   ║
-- ║  (keys.json → <config>/hypr/keys.lua, `nagi keys set`); id false:    ║
-- ║  read only. keys "": no key until the user gives it one. An id with  ║
-- ║  "/" is a launcher command. Personal binds: ~/.config/hypr/user.lua. ║
-- ╚══════════════════════════════════════════════════════════════════════╝

local nagi = "'" .. (nagi_path or os.getenv("NAGI_PATH")) .. "/bin/nagi' "

local function run(command)
  return hl.dsp.exec_cmd(nagi .. command)
end

-- The launcher's keys (47b2): the shell is told by an event on Hyprland's own socket, which it
-- reads already, so no process stands between the key and the window. A shell that isn't there
-- has none of its layers: then the command runs, and a notice of Hyprland's says why nothing
-- opened. A global. key: "" (the root), "ext" or "ext/cmd".
function nagi_launcher(key)
  return function()
    for _, l in ipairs(hl.get_layers({})) do
      if l.namespace:sub(1, 5) == "nagi-" then
        hl.dispatch(hl.dsp.event("nagi-launcher,toggle," .. key))
        return
      end
    end
    hl.exec_cmd(nagi .. "launcher toggle " .. key .. " || hyprctl eval 'hl.notification.create({ text = "
      .. '"Nagi: the shell is not running. In a terminal: nagi shell restart"' .. ", timeout = 8000 })'")
  end
end


-- ════════════════════════════════════════════════════════════════════════
-- THE USER'S KEYS
-- ════════════════════════════════════════════════════════════════════════
-- `<config>/hypr/keys.lua`, written by `nagi keys`: return { [id] = { keys = "…", off = true } }.
-- A bind is born on its key, nothing is unbound afterwards. A file or an entry that is wrong
-- never takes a bind away: the default is bound. A key the user chose wins over a default on the
-- same key, also one that comes with an update: the default is left out (`nagi doctor` says so).
-- A command of an extension that isn't Nagi's has { keys, name, file } (its manifest): bound at
-- the end of this file while the manifest is there.

local overrides = {}
local function load_overrides()
  local config = os.getenv("NAGI_CONFIG_DIR")
    or ((os.getenv("XDG_CONFIG_HOME") or (os.getenv("HOME") .. "/.config")) .. "/nagi")
  local path = config .. "/hypr/keys.lua"
  local f = io.open(path, "r")
  if not f then return end
  f:close()
  local chunk, err = loadfile(path, "t", {})   -- no globals: it only returns a table
  local ok, result = false, err
  if chunk then ok, result = pcall(chunk) end
  if ok and type(result) == "table" then
    overrides = result
  else
    print("Nagi: " .. path .. " is broken, the default keys are used: " .. tostring(result))
  end
end
-- "SUPER + SHIFT + X" with a key `nagi keys` would write: a hand-broken entry is left out
-- before Hyprland sees it (it would show as a config error)
local MODS = { SUPER = true, SHIFT = true, CTRL = true, ALT = true, CAPS = true, MOD2 = true, MOD3 = true, MOD5 = true }
local NAMED = { SPACE = true, RETURN = true, ESCAPE = true, TAB = true, BACKSPACE = true, DELETE = true, INSERT = true,
  HOME = true, END = true, PRIOR = true, NEXT = true, UP = true, DOWN = true, LEFT = true, RIGHT = true, PRINT = true,
  COMMA = true, PERIOD = true, SLASH = true, SEMICOLON = true, APOSTROPHE = true, BRACKETLEFT = true,
  BRACKETRIGHT = true, MINUS = true, EQUAL = true, GRAVE = true, BACKSLASH = true }
local function valid(keys)
  local parts = {}
  for part in keys:gmatch("[^+]+") do parts[#parts + 1] = (part:gsub("%s", "")) end
  local key = table.remove(parts) or ""
  for _, m in ipairs(parts) do
    if not MODS[m] then return false end
  end
  return key:match("^%w$") ~= nil or key:match("^F%d%d?$") ~= nil or key:match("^XF86%w+$") ~= nil or NAMED[key:upper()] == true
end

-- nagi_binds_dump (bin/nagi-binds.lua): the defaults, as data
if not nagi_binds_dump then load_overrides() end

-- one spelling per combination, to compare them ("shift + SUPER + a": "SHIFT SUPER A");
-- code:49 is the key left of 1
local function combo(keys)
  local parts = {}
  for part in keys:gmatch("[^+]+") do parts[#parts + 1] = (part:gsub("%s", "")):upper() end
  local key = table.remove(parts) or ""
  table.sort(parts)
  parts[#parts + 1] = key == "CODE:49" and "GRAVE" or key
  return table.concat(parts, " ")
end

local function exists(path)
  local f = io.open(path, "r")
  if f then f:close() end
  return f ~= nil
end

local extension_commands = {}   -- the ids with a manifest, in order
local claimed = {}              -- a combination → the id the user gave it to
for id, own in pairs(overrides) do
  if type(id) == "string" and type(own) == "table" and own.off ~= true and type(own.keys) == "string" and own.keys ~= "" and valid(own.keys) then
    local command = type(own.file) == "string" and type(own.name) == "string"
    if not command then claimed[combo(own.keys)] = id
    elseif id:match("^[a-z0-9][a-z0-9-]*/[a-z0-9][a-z0-9-]*$") and exists(own.file) then
      claimed[combo(own.keys)] = id
      extension_commands[#extension_commands + 1] = id
    end
  end
end
table.sort(extension_commands)

-- what was asked for, in order: bin/nagi-binds.lua reads it
nagi_binds = {}
local category = ""
local bound = {}      -- the ids on the key the user chose
local left_out = {}   -- defaults on a key the user gave to another bind

local function bind(id, keys, action, opts, group)
  nagi_binds[#nagi_binds + 1] = { id = id or "", category = category, keys = keys,
    description = opts.description, locked = opts.locked, mouse = opts.mouse,
    group = group and group.id or "", name = group and group.name or "", reason = group and group.reason or "" }
  local own = id and overrides[id]
  if type(own) == "table" then
    if own.off == true then return end
    if type(own.keys) == "string" then
      if own.keys == "" then return end
      if valid(own.keys) and pcall(hl.bind, own.keys, action, opts) then
        bound[id] = true
        return
      end
      print("Nagi: keys of '" .. id .. "' are not a key, the default is used: " .. own.keys)
    end
  end
  if keys == "" then return end
  local holder = claimed[combo(keys)]
  if holder and holder ~= id then
    left_out[#left_out + 1] = { holder = holder, keys = keys, action = action, opts = opts }
    return
  end
  hl.bind(keys, action, opts)
end

local MOUSE = { id = "", name = "", reason = "Mouse" }
local ALTTAB = { id = "", name = "", reason = "ALT is watched by Nagi" }


-- ════════════════════════════════════════════════════════════════════════
-- APPS AND NAGI
-- ════════════════════════════════════════════════════════════════════════

-- APPS
-- ────
-- The default apps (Settings > Default apps)
category = "Apps"
bind("terminal", "SUPER + RETURN", run("launch terminal"), { description = "Terminal" })
bind("browser", "SUPER + SHIFT + RETURN", run("launch browser"), { description = "Browser" })
bind("browser-alt", "", run("launch browser"), { description = "Browser" })
bind("files", "SUPER + SHIFT + F", run("launch files"), { description = "File manager" })
bind("editor", "SUPER + SHIFT + N", run("launch editor"), { description = "Editor" })

-- LAUNCHER
-- ────────
-- launcher, nagi-menu and the four commands with a key: `nagi keys scheme hyper` moves them to HYPR
category = "Nagi"
bind("launcher", "SUPER + SPACE", nagi_launcher(""), { description = "Launcher" })
bind("nagi-menu", "SUPER + SHIFT + SPACE", nagi_launcher("nagi"), { description = "Nagi menu" })
bind("capture-menu", "SUPER + CTRL + C", nagi_launcher("nagi/capture"), { description = "Capture menu" })

-- Its own extensions' commands (shell/launcher/extensions/*/manifest.json: the same ids and names)
category = "Launcher"
for _, c in ipairs({
  { "apps/apps", "SUPER + A", "Applications" },
  { "clipboard/clipboard", "SUPER + V", "Clipboard History" },
  { "downloads/downloads", "SUPER + D", "Downloads" },
  { "screenshots/screenshots", "SUPER + SHIFT + S", "Screenshots" },
  { "emoji/emoji", "", "Emoji" },
  { "files/files", "", "Files" },
  { "math/math", "", "Math" },
  { "nagi/nagi", "", "Nagi Menu" },
  { "nagi/capture", "", "Capture" },
  { "nagi/toggle", "", "Toggle" },
  { "nagi/theme", "", "Switch Theme" },
  { "nagi/wallpaper", "", "Change Wallpaper" },
  { "nagi/lock", "", "Lock" },
  { "nagi/suspend", "", "Suspend" },
  { "nagi/restart", "", "Restart" },
  { "nagi/shutdown", "", "Shut Down" },
  { "nagi/logout", "", "Log Out" },
  { "nagi/clear-recent", "", "Clear Recent" },
  { "nagi/reset-position", "", "Reset Position" },
  { "nagi/about", "", "About Nagi" },
}) do
  bind(c[1], c[2], nagi_launcher(c[1]), { description = c[3] })
end

-- POWER, LOCK
-- ───────────
category = "Nagi"
bind("power-menu", "SUPER + ESCAPE", run("power menu"), { description = "Power menu" })
bind("power-button", "XF86PowerOff", run("power menu"), { description = "Power menu (power button)" })
bind("lock", "SUPER + CTRL + L", run("system lock"), { description = "Lock the screen" })

-- SETTINGS AND PANELS
-- ───────────────────
category = "Panels"
bind("settings", "SUPER + I", run("settings open"), { description = "Settings" })
bind("display-settings", "SUPER + CTRL + D", run("settings open displays"), { description = "Display settings" })
bind("panel.audio", "SUPER + CTRL + A", run("panel toggle audio"), { description = "Audio panel" })
bind("panel.bluetooth", "SUPER + CTRL + B", run("panel toggle bluetooth"), { description = "Bluetooth panel" })
bind("panel.network", "SUPER + CTRL + N", run("panel toggle network"), { description = "Network panel" })
bind("panel.battery", "SUPER + CTRL + P", run("panel toggle battery"), { description = "Battery panel" })
bind("stay-awake", "SUPER + CTRL + I", run("idle inhibit toggle"), { description = "Stay awake on / off" })
bind("notifications.dismiss", "SUPER + SHIFT + comma", run("notify dismiss --all"), { description = "Dismiss all notifications" })

-- CAPTURE
-- ───────
category = "Capture"
bind("screenshot", "PRINT", run("capture ui"), { description = "Screenshot" })
bind("record", "ALT + PRINT", run("record toggle"), { description = "Record the screen / stop recording" })


-- ════════════════════════════════════════════════════════════════════════
-- WINDOWS
-- ════════════════════════════════════════════════════════════════════════

-- STATE
-- ─────
category = "Windows"
bind("window.close", "SUPER + W", hl.dsp.window.close(), { description = "Close window" })
bind("window.close-alt", "", hl.dsp.window.close(), { description = "Close window" })
bind("window.minimize", "SUPER + M", run("window minimize"), { description = "Minimize window" })
bind("window.float", "SUPER + T", hl.dsp.window.float({ action = "toggle" }), { description = "Float / tile window" })
bind("window.fullscreen", "SUPER + F", hl.dsp.window.fullscreen({ mode = "fullscreen" }), { description = "Full screen" })
bind("window.maximize", "SUPER + ALT + F", hl.dsp.window.fullscreen({ mode = "maximized" }), { description = "Maximize" })
bind("window.split", "SUPER + J", hl.dsp.layout("togglesplit"), { description = "Turn the split" })
bind("window.pseudo", "", hl.dsp.window.pseudo(), { description = "Pseudo-tile window" })

-- FOCUS, SWAP, RESIZE
-- ───────────────────
for _, d in ipairs({ { "LEFT", "l", "left" }, { "RIGHT", "r", "right" }, { "UP", "u", "up" }, { "DOWN", "d", "down" } }) do
  bind(false, "SUPER + " .. d[1], hl.dsp.focus({ direction = d[2] }), { description = "Focus " .. d[3] },
    { id = "focus-arrows", name = "Focus with arrows", reason = "One action, four keys" })
  bind(false, "SUPER + SHIFT + " .. d[1], hl.dsp.window.swap({ direction = d[2] }), { description = "Swap window " .. d[3] },
    { id = "swap-arrows", name = "Swap window with arrows", reason = "One action, four keys" })
end

for _, r in ipairs({
  { "SUPER + minus", -100, 0, "Resize: narrower", "resize.narrower" },
  { "SUPER + equal", 100, 0, "Resize: wider", "resize.wider" },
  { "SUPER + SHIFT + minus", 0, -100, "Resize: shorter", "resize.shorter" },
  { "SUPER + SHIFT + equal", 0, 100, "Resize: taller", "resize.taller" },
}) do
  bind(r[5], r[1], hl.dsp.window.resize({ x = r[2], y = r[3], relative = true }),
    { description = r[4], repeating = true })
end

-- MOUSE
-- ─────
-- Over the launcher SUPER + left drags the launcher (47b): a layer, which window.drag() can't
-- move, so the shell is told where the pointer is until the button is let go. Everywhere
-- else it is window.drag(), called at the press and again at the release.
local LAUNCHER = "nagi-launcher"
local window_drag = false
local launcher_watch, launcher_release

local function over_launcher(p)
  for _, l in ipairs(hl.get_layers({ namespace = LAUNCHER })) do
    if p.x >= l.x and p.x < l.x + l.w and p.y >= l.y and p.y < l.y + l.h then return true end
  end
  return false
end

local function tell_launcher(what, p)
  hl.dispatch(hl.dsp.event(string.format("%s-drag,%s,%.0f,%.0f", LAUNCHER, what, p.x, p.y)))
end

local function drag_launcher(p)
  local last = p
  local function done()
    launcher_watch:set_enabled(false)
    launcher_release:set_enabled(false)
    tell_launcher("end", hl.get_cursor_pos())
  end
  if launcher_watch then launcher_watch:set_enabled(false) end
  -- made at the first drag, not while the config loads (the alt-tab's timer, below)
  launcher_watch = hl.timer(function()
    local now = hl.get_cursor_pos()
    if #hl.get_layers({ namespace = LAUNCHER }) == 0 then return done() end
    if now.x == last.x and now.y == last.y then return end
    last = now
    tell_launcher("move", now)
  end, { timeout = 8, type = "repeat" })
  if launcher_release then
    launcher_release:set_enabled(true)
  else
    launcher_release = hl.bind("mouse:272", function() done() end,
      { release = true, ignore_mods = true, non_consuming = true })
  end
  tell_launcher("start", p)
end

local function drag()
  local p = hl.get_cursor_pos()
  if not window_drag and over_launcher(p) then return drag_launcher(p) end
  window_drag = not window_drag
  hl.dispatch(hl.dsp.window.drag())
end

bind(false, "SUPER + mouse:272", drag, { mouse = true, description = "Move window (drag)" }, MOUSE)
bind(false, "SUPER + mouse:273", hl.dsp.window.resize(), { mouse = true, description = "Resize window (drag)" }, MOUSE)

-- ALT-TAB AND OVERVIEW
-- ────────────────────
-- ALT + the key left of 1 (code:49, whatever the layout): this app's windows only.
-- Releasing ALT switches. A release bind on ALT_L doesn't fire once Tab was pressed while
-- ALT was held, and the view only sees a release when it already has the keyboard (task
-- 41b). So each alt-tab key also watches the left ALT (keycode 64, whatever the layout)
-- every 20 ms while it is held; let go, `nagi alttab release` writes the time to a file the
-- shell reads (docs/agents/windows.md).
-- The timer is made at the first alt-tab, not here: one made while the config loads crashed
-- `Hyprland --verify-config` (0.57.2, core dump).
local alt_watch
local function watch_alt()
  if alt_watch then
    if not alt_watch:is_enabled() then alt_watch:set_enabled(true) end
    return
  end
  alt_watch = hl.timer(function()
    if hl.is_key_down(64) then return end
    alt_watch:set_enabled(false)
    hl.exec_cmd(nagi .. "alttab release")
  end, { timeout = 20, type = "repeat" })
end

local function alttab(command)
  return function()
    hl.exec_cmd(nagi .. command)
    watch_alt()
  end
end

bind(false, "ALT + TAB", alttab("alttab next"), { description = "Next window" }, ALTTAB)
bind(false, "ALT + SHIFT + TAB", alttab("alttab prev"), { description = "Previous window" }, ALTTAB)
bind(false, "ALT + code:49", alttab("alttab next --app"), { description = "Next window of this app (key left of 1)" }, ALTTAB)
bind(false, "ALT + SHIFT + code:49", alttab("alttab prev --app"), { description = "Previous window of this app (key left of 1)" }, ALTTAB)
bind("overview", "SUPER + TAB", run("overview toggle"), { description = "Overview" })


-- ════════════════════════════════════════════════════════════════════════
-- WORKSPACES AND MONITORS
-- ════════════════════════════════════════════════════════════════════════

-- 1–10
-- ────
-- The digit row; 0 is workspace 10.
category = "Workspaces"
for i = 1, 10 do
  local key = tostring(i % 10)
  local ws = tostring(i)
  bind(false, "SUPER + " .. key, hl.dsp.focus({ workspace = ws }), { description = "Workspace " .. ws },
    { id = "workspaces", name = "Workspace 1–10", reason = "One action, ten keys" })
  bind(false, "SUPER + SHIFT + " .. key, hl.dsp.window.move({ workspace = ws }),
    { description = "Move window to workspace " .. ws },
    { id = "workspaces-move", name = "Move window to workspace 1–10", reason = "One action, ten keys" })
  bind(false, "SUPER + SHIFT + ALT + " .. key, hl.dsp.window.move({ workspace = ws, follow = false }),
    { description = "Send window to workspace " .. ws .. " (stay here)" },
    { id = "workspaces-send", name = "Send window to workspace 1–10 (stay here)", reason = "One action, ten keys" })
end

-- AROUND
-- ──────
bind("workspace.last", "SUPER + CTRL + TAB", hl.dsp.focus({ workspace = "previous" }), { description = "Last workspace" })
bind(false, "SUPER + mouse_down", hl.dsp.focus({ workspace = "m+1" }), { description = "Next workspace (wheel)" }, MOUSE)
bind(false, "SUPER + mouse_up", hl.dsp.focus({ workspace = "m-1" }), { description = "Previous workspace (wheel)" }, MOUSE)
bind("scratchpad", "SUPER + S", hl.dsp.workspace.toggle_special("scratchpad"), { description = "Scratchpad" })
bind("scratchpad.send", "SUPER + ALT + S", hl.dsp.window.move({ workspace = "special:scratchpad", follow = false }),
  { description = "Send window to the scratchpad" })

-- MONITORS
-- ────────
category = "Monitors"
bind("monitor.next", "CTRL + ALT + TAB", hl.dsp.focus({ monitor = "+1" }), { description = "Next monitor" })
bind("monitor.prev", "CTRL + ALT + SHIFT + TAB", hl.dsp.focus({ monitor = "-1" }), { description = "Previous monitor" })
for _, d in ipairs({ { "LEFT", "l", "left" }, { "RIGHT", "r", "right" }, { "UP", "u", "up" }, { "DOWN", "d", "down" } }) do
  bind(false, "SUPER + SHIFT + ALT + " .. d[1], hl.dsp.workspace.move({ monitor = d[2] }),
    { description = "Move workspace to the monitor " .. d[3] },
    { id = "workspace-monitor-arrows", name = "Move workspace to a monitor with arrows", reason = "One action, four keys" })
end


-- ════════════════════════════════════════════════════════════════════════
-- MEDIA KEYS
-- ════════════════════════════════════════════════════════════════════════

-- Through `nagi`, so Nagi's OSD answers. They work on the lock screen too.
-- { id, keys, nagi command, description, repeats while held }
category = "Media"
for _, m in ipairs({
  { "volume.up", "XF86AudioRaiseVolume", "audio volume +5", "Volume up", true },
  { "volume.down", "XF86AudioLowerVolume", "audio volume -5", "Volume down", true },
  { "volume.up-fine", "ALT + XF86AudioRaiseVolume", "audio volume +1", "Volume up 1%", true },
  { "volume.down-fine", "ALT + XF86AudioLowerVolume", "audio volume -1", "Volume down 1%", true },
  { "volume.mute", "XF86AudioMute", "audio mute", "Mute", false },
  { "mic.mute", "XF86AudioMicMute", "audio mic-mute", "Mute microphone", false },
  { "brightness.up", "XF86MonBrightnessUp", "brightness +5", "Brightness up", true },
  { "brightness.down", "XF86MonBrightnessDown", "brightness -5", "Brightness down", true },
  { "brightness.up-fine", "ALT + XF86MonBrightnessUp", "brightness +1", "Brightness up 1%", true },
  { "brightness.down-fine", "ALT + XF86MonBrightnessDown", "brightness -1", "Brightness down 1%", true },
  { "brightness.max", "SHIFT + XF86MonBrightnessUp", "brightness 100", "Brightness to maximum", false },
  { "brightness.min", "SHIFT + XF86MonBrightnessDown", "brightness 1", "Brightness to minimum", false },
  { "media.play-pause", "XF86AudioPlay", "media play-pause", "Play / pause", false },
  { "media.pause", "XF86AudioPause", "media play-pause", "Play / pause", false },
  { "media.next", "XF86AudioNext", "media next", "Next track", false },
  { "media.previous", "XF86AudioPrev", "media previous", "Previous track", false },
}) do
  bind(m[1], m[2], run(m[3]), { description = m[4], locked = true, repeating = m[5] })
end


-- ════════════════════════════════════════════════════════════════════════
-- THE USER'S EXTENSIONS, AND WHAT WAS LEFT OUT
-- ════════════════════════════════════════════════════════════════════════

for _, id in ipairs(extension_commands) do
  local own = overrides[id]
  if pcall(hl.bind, own.keys, nagi_launcher(id), { description = own.name }) then bound[id] = true end
end
-- the bind that was to take the key is not there (an id Nagi no longer has): the default is
for _, b in ipairs(left_out) do
  if not bound[b.holder] then hl.bind(b.keys, b.action, b.opts) end
end


-- ════════════════════════════════════════════════════════════════════════
-- SUBMAP OF THE LAUNCHER'S KEY RECORDER
-- ════════════════════════════════════════════════════════════════════════
-- Nothing to do on purpose (one bind on a key no keyboard has: Hyprland registers a submap
-- only with a bind in it). While the launcher's Configure page records a hotkey, `nagi launcher
-- submap hold` puts Hyprland here: no bind is active, so a key Hyprland already uses
-- (SUPER + R, say) reaches the launcher and the conflict check can say why it is taken.
hl.define_submap("nagi-record", function()
  hl.bind("XF86Launch9", hl.dsp.exec_cmd("true"), { description = "Nagi key recorder (unused)" })
end)
