-- The Hyprland the greeter runs in, under greetd, as the `greeter` user. Installed to
-- /usr/local/share/nagi-greeter/hyprland.lua (install/greeter.sh), beside machine.lua,
-- which the installation writes (keyboard layout, known monitors, background).
-- No keybinds: switching to a text console (Ctrl+Alt+F3) is Hyprland's own.
local here = debug.getinfo(1, "S").source:match("^@(.*)/[^/]*$") or "."

-- any screen machine.lua doesn't name
hl.monitor({ output = "", mode = "preferred", position = "auto", scale = "auto" })

hl.config({
  animations = { enabled = false },
  misc = {
    disable_hyprland_logo = true,
    disable_splash_rendering = true,
    force_default_wallpaper = 0,
    -- started by greeter-session, not start-hyprland
    disable_watchdog_warning = true,
  },
  ecosystem = {
    no_update_news = true,
    no_donation_nag = true,
  },
  input = {
    follow_mouse = 1,
    touchpad = { tap_to_click = true },
  },
})

dofile(here .. "/machine.lua")

-- an NVIDIA card's variables, as in the session (default/hypr/gpu.lua, beside this file)
for _, var in ipairs(dofile(here .. "/gpu.lua")) do hl.env(var[1], var[2]) end

hl.on("hyprland.start", function()
  hl.exec_cmd("'" .. (here .. "/bin/greeter-run"):gsub("'", "'\\''") .. "'")
end)
