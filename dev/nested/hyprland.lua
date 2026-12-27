-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                     NESTED HYPRLAND (DEV TOOLING)                    ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  Hyprland running in a window of the real session, for testing what  ║
-- ║  can't share the real session (notifications, lock, idle).           ║
-- ║  Started by `dev/bin/nagi-dev nested start` inside dbus-run-session. ║
-- ║  Two modes: the default loads only pieces of default/hypr/ over its  ║
-- ║  own look and keys; `nested start --base` (NAGI_NESTED_BASE=1) loads ║
-- ║  default/hypr/hyprland.lua whole, with only what is the dev's on     ║
-- ║  top. Plain hl.* only.                                               ║
-- ╚══════════════════════════════════════════════════════════════════════╝

-- Repo root: two levels above this file (dev/nested/hyprland.lua).
local here = debug.getinfo(1, "S").source:match("^@(.*)/[^/]*$") or "."
local root = os.getenv("NAGI_DEV_PATH") or (here .. "/../..")
local nagi_dev = root .. "/dev/bin/nagi-dev"
local state = (os.getenv("XDG_RUNTIME_DIR") or "/tmp") .. "/nagi-dev/nested"
local base = os.getenv("NAGI_NESTED_BASE") == "1"

local function sh_quote(s)
  return "'" .. s:gsub("'", "'\\''") .. "'"
end

-- First terminal that exists: $TERMINAL, ghostty, alacritty, kitty, foot. With bash: Ghostty takes
-- the account's shell whatever SHELL says, and its plugins would fill the empty cache (nagi-dev).
local terminal = [[sh -c 'for t in "$TERMINAL" ghostty alacritty kitty foot; do ]]
  .. [[[ -n "$t" ] && command -v "$t" >/dev/null && exec "$t" -e bash; done']]

-- The Nagi shell, run directly (not via systemd-run: a unit would get the outer
-- session's environment). No -n: the overlay shell of the outer session has the same
-- path, and -n would make this one exit. Output goes to the log `nested log` reads.
-- QS_ICON_THEME the way `nagi shell run` sets it: the icon theme of <config>/theme.json
-- (`nagi theme icons`), none = qt6ct's. Never the outer session's variable.
local icon_theme = ""
do
  local f = io.open((os.getenv("NAGI_CONFIG_DIR") or "") .. "/theme.json")
  if f then
    icon_theme = f:read("*a"):match('"iconTheme"%s*:%s*"([^"]+)"') or ""
    f:close()
  end
end
local shell = (icon_theme ~= "" and ("env QS_ICON_THEME=" .. sh_quote(icon_theme) .. " ") or "env -u QS_ICON_THEME ")
  .. "quickshell -p " .. sh_quote(root .. "/shell")
  .. " >>" .. sh_quote(state .. "/shell.log") .. " 2>&1"


-- ════════════════════════════════════════════════════════════════════════
-- BASE CONFIG (--base)
-- ════════════════════════════════════════════════════════════════════════

-- First, so the dev's output rules below win. nagi-dev gives it test folders
-- (NAGI_CONFIG_DIR, NAGI_HYPR_USER_DIR) and NAGI_SHELL_LOG for the shell's output.
if base then dofile(root .. "/default/hypr/hyprland.lua") end


-- ════════════════════════════════════════════════════════════════════════
-- OUTPUT AND LOOK
-- ════════════════════════════════════════════════════════════════════════

-- MONITOR
-- ───────
-- Two modes, both 1280x720 logical like the real screen, picked by
-- `nagi-dev nested mode click|shot` through the file below (missing: click):
-- - shot: 1920x1080 at scale 1.5, the real screen's pixels. The outer session shrinks the
--   buffer over the 1280x720 window, so with the window fullscreen on eDP-1 (1920x1080
--   physical) it is shown pixel for pixel; Departure Mono stays crisp. But the pointer
--   lands at 2/3 of where it is: aquamarine 0.15.1 (src/backend/Wayland.cpp, emitWarp)
--   divides the outer pointer coordinates (window space, 1280x720) by the buffer size.
-- - click: 1280x720 at scale 1. Buffer = window, so the pointer is exact; the outer
--   session scales it up 1.5x (soft), and the shell sees scale 1. For using it by hand.
local mode_file = state .. "/output-mode"
local modes = {
  click = { mode = "1280x720", width = 1280, height = 720, scale = 1 },
  shot = { mode = "1920x1080", width = 1920, height = 1080, scale = 1.5 },
}

local function wanted()
  local f = io.open(mode_file, "r")
  local name = f and f:read("l") or "click"
  if f then f:close() end
  return modes[name] or modes.click
end

local function screen_rule(m)
  return { output = "WAYLAND-1", mode = m.mode, position = "0x0", scale = m.scale }
end

hl.monitor(screen_rule(wanted()))
if not base then hl.monitor({ output = "", mode = "preferred", position = "auto", scale = 1 }) end

-- Why shot mode doesn't stay: every configure from the outer
-- session (its workspace shown or hidden, focus, fullscreen) reaches Hyprland's wayland
-- backend as a state request with the window's logical size (1280x720), and Hyprland
-- re-applies this rule at that size (src/output/Monitor.cpp, m_forceSize): 1280x720,
-- and 1.5 becomes 1.6. No option pins it and no Lua event says so (monitor.*,
-- config.* stay quiet). So a timer checks the mode and puts the rule back.
-- force_renderer_reload applies the stored rules right away. hl.monitor() only
-- schedules a refresh that runs on the next frame, and a window on a hidden outer
-- workspace gets no frames: that was the timer before 12c, stuck at 1280x720 until the
-- window was shown again. (nagi-dev now gives the hidden window frames with an outer
-- render_unfocused rule, for grim; the timer doesn't depend on it.)
-- A reload may drop timers or keep them: the old one (a global, so a re-run of this
-- file still sees it) is disabled first. Made on start and after each reload; not at
-- the top level, and not without monitors: `Hyprland --verify-config` (no monitors)
-- runs config.reloaded handlers and segfaults on a timer (0.56.2).
-- The timer also follows the mode file: a new mode replaces the stored rule first
-- (hl.monitor stores it, force_renderer_reload applies it now).
-- In click mode the outer configures ask for the mode it already has (1280x720, and 1
-- is a clean scale): nothing to put back.
local function keep_screen_mode()
  if screen_timer then screen_timer:set_enabled(false) end
  screen_timer = hl.timer(function()
    local m = hl.get_monitor("WAYLAND-1")
    local w = wanted()
    if m and not (m.width == w.width and m.height == w.height and m.scale == w.scale) then
      hl.monitor(screen_rule(w))
      hl.dispatch(hl.dsp.force_renderer_reload())
    end
  end, { timeout = 250, type = "repeat" })
end
hl.on("hyprland.start", keep_screen_mode)

-- In shot mode, each of those configures applies the rule's 1.5 to the window-sized mode (1074x862,
-- then 1280x720 at start; 1280x720 on every outer configure), where 1.5 isn't a clean
-- divisor: Hyprland logs "Invalid scale … suggestion 1.6" and posts a notice on screen.
-- The timer's re-apply is clean (1920x1080 @1.5). The notice is only noise here (it
-- covers the bar in screenshots): turned off below (misc.disable_scale_notification).
-- The log line stays.
hl.on("config.reloaded", function()
  if #hl.get_monitors() > 0 then keep_screen_mode() end
end)

-- NOISE
-- ─────
hl.config({
  misc = {
    -- started as plain Hyprland, not start-hyprland
    disable_watchdog_warning = true,
    -- "Invalid scale" notices on every outer configure (see MONITOR)
    disable_scale_notification = true,
  },
})

if not base then
  -- LOOK
  -- ────
  -- Solid background (color.bg of nagi-shizuka), no logo, no splash, no news or nags.
  hl.config({
    misc = {
      disable_hyprland_logo = true,
      disable_splash_rendering = true,
      force_default_wallpaper = 0,
      background_color = "rgb(16161e)",
      -- a Nagi shell restarted while the session is locked takes the lock over again
      -- (shell/lock/Lock.qml: its marker says it was locked); without this Hyprland keeps
      -- its "lockscreen app died" screen and only `nagi-dev nested stop` gets out
      allow_session_lock_restore = true,
    },
    ecosystem = {
      no_update_news = true,
      no_donation_nag = true,
    },
    general = {
      gaps_in = 4,
      gaps_out = 8,
      border_size = 1,
    },
  })

  -- ANIMATIONS
  -- ──────────
  -- Nagi's own defaults (default/hypr/animations.lua: curves, windows, fade, workspaces,
  -- the special workspace, and the minimize fade's rule), so the nested session shows what
  -- Nagi will.
  dofile(root .. "/default/hypr/animations.lua")

  -- WINDOWS
  -- ───────
  -- Nagi's own window rules (the settings window floats).
  dofile(root .. "/default/hypr/windows.lua")
end

-- ANIMATIONS OFF
-- ──────────────
-- On by default; NAGI_NESTED_ANIMATIONS=0 nagi-dev nested start: off. `nested shot` turns
-- them off for the capture and back after (stable shots); the output-mode timer above
-- doesn't care.
if os.getenv("NAGI_NESTED_ANIMATIONS") == "0" then
  hl.config({ animations = { enabled = false } })
end

-- DEBUG LOG
-- ─────────
-- NAGI_NESTED_DEBUG=1 nagi-dev nested start: Hyprland's own debug lines in its log
-- (monitor rules, configures), not only aquamarine's. Off by default (noisy).
if os.getenv("NAGI_NESTED_DEBUG") == "1" then
  hl.config({ debug = { disable_logs = false } })
end

if not base then
  -- KEYBOARD
  -- ────────
  -- The outer session's layout, passed by nagi-dev (the nested xkb would default to us).
  -- With --base: default/hypr/input.lua, as the migrated system. Middle-click paste off,
  -- as the base config (Settings › Input turns it on, through settings.lua below).
  hl.config({
    input = {
      kb_layout = os.getenv("NAGI_NESTED_KB_LAYOUT") or "us",
      kb_variant = os.getenv("NAGI_NESTED_KB_VARIANT") or "",
      kb_options = os.getenv("NAGI_NESTED_KB_OPTIONS") or "",
    },
    misc = {
      middle_click_paste = false,
    },
  })

  -- SETTINGS OVERRIDES
  -- ──────────────────
  -- What `nagi settings` writes for Hyprland, in the nested config folder. After the
  -- blocks above, so it wins. `nagi settings` reloads the nested Hyprland when it changes.
  local config_dir = os.getenv("NAGI_CONFIG_DIR")
  if config_dir then
    local f = io.open(config_dir .. "/hypr/settings.lua", "r")
    if f then
      f:close()
      dofile(config_dir .. "/hypr/settings.lua")
    end
  end
end


-- ════════════════════════════════════════════════════════════════════════
-- ENVIRONMENT AND AUTOSTART
-- ════════════════════════════════════════════════════════════════════════

-- ENVIRONMENT
-- ───────────
-- NAGI_NESTED=1: bin/nagi skips lock/suspend/reboot/poweroff and logout closes only
-- this Hyprland. nagi-dev also sets it on the Hyprland process itself.
hl.env("NAGI_NESTED", "1")

-- AUTOSTART
-- ─────────
-- With --base the shell comes from default/hypr/autostart.lua.
-- First, always: dbus-run-session was started with the outer session's WAYLAND_DISPLAY, and
-- what the private bus activates (the portals: a file chooser) inherits it, so its window
-- opened on the real session (38a). The nested display goes into the bus's environment
-- before anything can ask for it. Never --systemd: that is the real user manager.
local bus_env = "dbus-update-activation-environment WAYLAND_DISPLAY HYPRLAND_INSTANCE_SIGNATURE; "

hl.on("hyprland.start", function()
  if not base then hl.exec_cmd(bus_env .. shell) end
  hl.exec_cmd(bus_env .. terminal)
end)

-- SHUTDOWN
-- ────────
-- xdg-desktop-portal-hyprland, activated on this private bus, segfaults when its
-- compositor goes away (a core dump, and a "Process crashed" notification outside).
-- Stopped first, synchronously, on every exit path (nested stop, logout, crash-free quit).
hl.on("hyprland.shutdown", function()
  os.execute(sh_quote(nagi_dev) .. " nested _stop-portals")
end)


-- ════════════════════════════════════════════════════════════════════════
-- KEYBINDS
-- ════════════════════════════════════════════════════════════════════════
-- The outer session sees every key first and keeps the combos it binds (Nagi's base takes
-- many of these): what doesn't reach here is run with `nagi-dev nested run nagi …`.

-- the dev's own, in both modes
hl.bind("SUPER + R", hl.dsp.exec_cmd(nagi_dev .. " nested shell-restart"),
  { description = "Restart the Nagi shell" })

-- the launcher's key recorder (--base gets it from default/hypr/bindings.lua, defined once)
if not base then hl.define_submap("nagi-record", function()
  hl.bind("XF86Launch9", hl.dsp.exec_cmd("true"), { description = "Nagi key recorder (unused)" })
end) end

-- with --base, the rest comes from default/hypr/bindings.lua
if base then return end

hl.bind("SUPER + RETURN", hl.dsp.exec_cmd(terminal), { description = "Terminal" })
hl.bind("SUPER + Q", hl.dsp.window.close(), { description = "Close window" })

hl.bind("SUPER + M", hl.dsp.exec_cmd(sh_quote(root .. "/bin/nagi") .. " window minimize"),
  { description = "Minimize window" })

hl.bind("SUPER + ALT + SPACE", hl.dsp.exec_cmd(sh_quote(root .. "/bin/nagi") .. " launcher toggle nagi"),
  { description = "Nagi menu" })

-- alt-tab and overview. ALT let go: alt-tab switches. As default/hypr/bindings.lua: the
-- alt-tab keys watch the left ALT (keycode 64) until it is up, then write the release (41b)
-- the timer is made at the first alt-tab (one made while loading crashed --verify-config)
local alt_watch
local function watch_alt()
  if alt_watch then
    if not alt_watch:is_enabled() then alt_watch:set_enabled(true) end
    return
  end
  alt_watch = hl.timer(function()
    if hl.is_key_down(64) then return end
    alt_watch:set_enabled(false)
    hl.exec_cmd(sh_quote(root .. "/bin/nagi") .. " alttab release")
  end, { timeout = 20, type = "repeat" })
end
for _, b in ipairs({
  { "ALT + TAB", "alttab next", "Next window" },
  { "ALT + SHIFT + TAB", "alttab prev", "Previous window" },
  { "ALT + code:49", "alttab next --app", "Next window of this app" },
  { "ALT + SHIFT + code:49", "alttab prev --app", "Previous window of this app" },
  { "SUPER + CTRL + ALT + TAB", "overview toggle", "Overview" },
}) do
  local cmd = sh_quote(root .. "/bin/nagi") .. " " .. b[2]
  if b[2]:sub(1, 6) == "alttab" then
    hl.bind(b[1], function()
      hl.exec_cmd(cmd)
      watch_alt()
    end, { description = b[3] })
  else
    hl.bind(b[1], hl.dsp.exec_cmd(cmd), { description = b[3] })
  end
end

for i = 1, 5 do
  hl.bind("SUPER + ALT + " .. i, hl.dsp.focus({ workspace = tostring(i) }),
    { description = "Workspace " .. i })
end

-- MEDIA KEYS
-- ──────────
-- The outer session binds the XF86 keys, so these rarely reach here. They act on the real
-- machine (PipeWire and the backlight are shared), and Nagi's OSD reacts to the change.
-- bin/nagi from this repo (wpctl and brightnessctl underneath).
local nagi = sh_quote(root .. "/bin/nagi")
local media = {
  { "XF86AudioRaiseVolume", "audio volume +5", "Volume up", true },
  { "XF86AudioLowerVolume", "audio volume -5", "Volume down", true },
  { "XF86AudioMute", "audio mute", "Mute", false },
  { "XF86AudioMicMute", "audio mic-mute", "Mute microphone", false },
  { "XF86MonBrightnessUp", "brightness +5", "Brightness up", true },
  { "XF86MonBrightnessDown", "brightness -5", "Brightness down", true },
}
for _, m in ipairs(media) do
  hl.bind(m[1], hl.dsp.exec_cmd(nagi .. " " .. m[2]), { description = m[3], locked = true, repeating = m[4] })
end
