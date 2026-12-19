-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                            NAGI KEYBINDS                             ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  Plain hl.* calls, no helpers. Every bind has a description:         ║
-- ║  `nagi keys` and docs/keys.md come from them. Personal binds go in   ║
-- ║  ~/.config/hypr/user.lua (hl.unbind first to replace one here).      ║
-- ╚══════════════════════════════════════════════════════════════════════╝

local nagi = "'" .. (nagi_path or os.getenv("NAGI_PATH")) .. "/bin/nagi' "

-- HYPR: CTRL + ALT + SUPER held together (a remapped Caps Lock, e.g. with keyd)
local HYPR = "CTRL + ALT + SUPER"

local function run(command)
  return hl.dsp.exec_cmd(nagi .. command)
end


-- ════════════════════════════════════════════════════════════════════════
-- APPS AND NAGI
-- ════════════════════════════════════════════════════════════════════════

-- APPS
-- ────
-- The default apps (Settings > Default apps)
hl.bind("SUPER + RETURN", run("launch terminal"), { description = "Terminal" })
hl.bind("SUPER + SHIFT + RETURN", run("launch browser"), { description = "Browser" })
hl.bind("SUPER + SHIFT + B", run("launch browser"), { description = "Browser" })
hl.bind("SUPER + SHIFT + F", run("launch files"), { description = "File manager" })
hl.bind("SUPER + SHIFT + N", run("launch editor"), { description = "Editor" })

-- MENU, POWER, LOCK
-- ─────────────────
hl.bind(HYPR .. " + SPACE", run("launch apps"), { description = "Launcher: Vicinae, else the menu's Apps" })
hl.bind(HYPR .. " + SHIFT + SPACE", run("menu toggle"), { description = "Nagi menu" })
hl.bind("SUPER + CTRL + C", run("menu toggle capture"), { description = "Capture menu" })
hl.bind("SUPER + ESCAPE", run("power menu"), { description = "Power menu" })
hl.bind("XF86PowerOff", run("power menu"), { description = "Power menu (power button)" })
hl.bind("SUPER + CTRL + L", run("system lock"), { description = "Lock the screen" })

-- SETTINGS AND PANELS
-- ───────────────────
hl.bind("SUPER + I", run("settings open"), { description = "Settings" })
hl.bind("SUPER + CTRL + D", run("settings open displays"), { description = "Display settings" })
hl.bind("SUPER + CTRL + A", run("panel toggle audio"), { description = "Audio panel" })
hl.bind("SUPER + CTRL + B", run("panel toggle bluetooth"), { description = "Bluetooth panel" })
hl.bind("SUPER + CTRL + N", run("panel toggle network"), { description = "Network panel" })
hl.bind("SUPER + CTRL + P", run("panel toggle battery"), { description = "Battery panel" })
hl.bind("SUPER + CTRL + I", run("idle inhibit toggle"), { description = "Stay awake on / off" })
hl.bind("SUPER + SHIFT + comma", run("notify dismiss --all"), { description = "Dismiss all notifications" })

-- CAPTURE
-- ───────
hl.bind("PRINT", run("capture ui"), { description = "Screenshot" })
hl.bind("ALT + PRINT", run("record toggle"), { description = "Record the screen / stop recording" })


-- ════════════════════════════════════════════════════════════════════════
-- WINDOWS
-- ════════════════════════════════════════════════════════════════════════

-- STATE
-- ─────
hl.bind("SUPER + W", hl.dsp.window.close(), { description = "Close window" })
hl.bind("SUPER + Q", hl.dsp.window.close(), { description = "Close window" })
hl.bind("SUPER + M", run("window minimize"), { description = "Minimize window" })
hl.bind("SUPER + T", hl.dsp.window.float({ action = "toggle" }), { description = "Float / tile window" })
hl.bind("SUPER + F", hl.dsp.window.fullscreen({ mode = "fullscreen" }), { description = "Full screen" })
hl.bind("SUPER + ALT + F", hl.dsp.window.fullscreen({ mode = "maximized" }), { description = "Maximize" })
hl.bind("SUPER + J", hl.dsp.layout("togglesplit"), { description = "Turn the split" })
hl.bind("SUPER + P", hl.dsp.window.pseudo(), { description = "Pseudo-tile window" })

-- FOCUS, SWAP, RESIZE
-- ───────────────────
for _, d in ipairs({ { "LEFT", "l", "left" }, { "RIGHT", "r", "right" }, { "UP", "u", "up" }, { "DOWN", "d", "down" } }) do
  hl.bind("SUPER + " .. d[1], hl.dsp.focus({ direction = d[2] }), { description = "Focus " .. d[3] })
  hl.bind("SUPER + SHIFT + " .. d[1], hl.dsp.window.swap({ direction = d[2] }), { description = "Swap window " .. d[3] })
end

for _, r in ipairs({
  { "SUPER + minus", -100, 0, "Resize: narrower" },
  { "SUPER + equal", 100, 0, "Resize: wider" },
  { "SUPER + SHIFT + minus", 0, -100, "Resize: shorter" },
  { "SUPER + SHIFT + equal", 0, 100, "Resize: taller" },
}) do
  hl.bind(r[1], hl.dsp.window.resize({ x = r[2], y = r[3], relative = true }),
    { description = r[4], repeating = true })
end

-- MOUSE
-- ─────
hl.bind("SUPER + mouse:272", hl.dsp.window.drag(), { mouse = true, description = "Move window (drag)" })
hl.bind("SUPER + mouse:273", hl.dsp.window.resize(), { mouse = true, description = "Resize window (drag)" })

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

hl.bind("ALT + TAB", alttab("alttab next"), { description = "Next window" })
hl.bind("ALT + SHIFT + TAB", alttab("alttab prev"), { description = "Previous window" })
hl.bind("ALT + code:49", alttab("alttab next --app"), { description = "Next window of this app (key left of 1)" })
hl.bind("ALT + SHIFT + code:49", alttab("alttab prev --app"), { description = "Previous window of this app (key left of 1)" })
hl.bind("SUPER + TAB", run("overview toggle"), { description = "Overview" })


-- ════════════════════════════════════════════════════════════════════════
-- WORKSPACES AND MONITORS
-- ════════════════════════════════════════════════════════════════════════

-- 1–10
-- ────
-- The digit row; 0 is workspace 10.
for i = 1, 10 do
  local key = tostring(i % 10)
  local ws = tostring(i)
  hl.bind("SUPER + " .. key, hl.dsp.focus({ workspace = ws }), { description = "Workspace " .. ws })
  hl.bind("SUPER + SHIFT + " .. key, hl.dsp.window.move({ workspace = ws }),
    { description = "Move window to workspace " .. ws })
  hl.bind("SUPER + SHIFT + ALT + " .. key, hl.dsp.window.move({ workspace = ws, follow = false }),
    { description = "Send window to workspace " .. ws .. " (stay here)" })
end

-- AROUND
-- ──────
hl.bind("SUPER + CTRL + TAB", hl.dsp.focus({ workspace = "previous" }), { description = "Last workspace" })
hl.bind("SUPER + mouse_down", hl.dsp.focus({ workspace = "m+1" }), { description = "Next workspace (wheel)" })
hl.bind("SUPER + mouse_up", hl.dsp.focus({ workspace = "m-1" }), { description = "Previous workspace (wheel)" })
hl.bind("SUPER + S", hl.dsp.workspace.toggle_special("scratchpad"), { description = "Scratchpad" })
hl.bind("SUPER + ALT + S", hl.dsp.window.move({ workspace = "special:scratchpad", follow = false }),
  { description = "Send window to the scratchpad" })

-- MONITORS
-- ────────
hl.bind("CTRL + ALT + TAB", hl.dsp.focus({ monitor = "+1" }), { description = "Next monitor" })
hl.bind("CTRL + ALT + SHIFT + TAB", hl.dsp.focus({ monitor = "-1" }), { description = "Previous monitor" })
for _, d in ipairs({ { "LEFT", "l", "left" }, { "RIGHT", "r", "right" }, { "UP", "u", "up" }, { "DOWN", "d", "down" } }) do
  hl.bind("SUPER + SHIFT + ALT + " .. d[1], hl.dsp.workspace.move({ monitor = d[2] }),
    { description = "Move workspace to the monitor " .. d[3] })
end


-- ════════════════════════════════════════════════════════════════════════
-- MEDIA KEYS
-- ════════════════════════════════════════════════════════════════════════

-- Through `nagi`, so Nagi's OSD answers. They work on the lock screen too.
-- { keys, nagi command, description, repeats while held }
for _, m in ipairs({
  { "XF86AudioRaiseVolume", "audio volume +5", "Volume up", true },
  { "XF86AudioLowerVolume", "audio volume -5", "Volume down", true },
  { "ALT + XF86AudioRaiseVolume", "audio volume +1", "Volume up 1%", true },
  { "ALT + XF86AudioLowerVolume", "audio volume -1", "Volume down 1%", true },
  { "XF86AudioMute", "audio mute", "Mute", false },
  { "XF86AudioMicMute", "audio mic-mute", "Mute microphone", false },
  { "XF86MonBrightnessUp", "brightness +5", "Brightness up", true },
  { "XF86MonBrightnessDown", "brightness -5", "Brightness down", true },
  { "ALT + XF86MonBrightnessUp", "brightness +1", "Brightness up 1%", true },
  { "ALT + XF86MonBrightnessDown", "brightness -1", "Brightness down 1%", true },
  { "SHIFT + XF86MonBrightnessUp", "brightness 100", "Brightness to maximum", false },
  { "SHIFT + XF86MonBrightnessDown", "brightness 1", "Brightness to minimum", false },
  { "XF86AudioPlay", "media play-pause", "Play / pause", false },
  { "XF86AudioPause", "media play-pause", "Play / pause", false },
  { "XF86AudioNext", "media next", "Next track", false },
  { "XF86AudioPrev", "media previous", "Previous track", false },
}) do
  hl.bind(m[1], run(m[2]), { description = m[3], locked = true, repeating = m[4] })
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
