-- ════════════════════════════════════════════════════════════════════════
-- SESSION ENVIRONMENT
-- ════════════════════════════════════════════════════════════════════════

local root = nagi_path or os.getenv("NAGI_PATH")

-- `current` with `dir` in front, once (a reload runs this again)
local function prepend(dir, current)
  local out = { dir }
  for entry in current:gmatch("[^:]+") do
    if entry ~= dir then table.insert(out, entry) end
  end
  return table.concat(out, ":")
end

-- NAGI
-- ────
-- NAGI_PATH: the repo. NAGI_HYPR: this Hyprland runs Nagi's config, so `nagi settings`
-- reloads it after writing settings.lua.
hl.env("NAGI_PATH", root)
hl.env("NAGI_HYPR", "1")
hl.env("PATH", prepend(root .. "/bin", os.getenv("PATH") or "/usr/local/bin:/usr/bin"))
-- Nagi's own desktop entries (the settings window)
hl.env("XDG_DATA_DIRS", prepend(root .. "/default/share", os.getenv("XDG_DATA_DIRS") or "/usr/local/share:/usr/share"))

-- CURSOR
-- ──────
hl.env("XCURSOR_SIZE", "24")
hl.env("HYPRCURSOR_SIZE", "24")

-- WAYLAND
-- ───────
-- Wayland first, X11 only as a fallback
hl.env("XDG_SESSION_TYPE", "wayland")
hl.env("XDG_CURRENT_DESKTOP", "Hyprland")
hl.env("XDG_SESSION_DESKTOP", "Hyprland")
hl.env("GDK_BACKEND", "wayland,x11,*")
hl.env("QT_QPA_PLATFORM", "wayland;xcb")
hl.env("QT_WAYLAND_DISABLE_WINDOWDECORATION", "1")
-- dark palette and icon theme of Qt apps, the shell's icons too (~/.config/qt6ct)
hl.env("QT_QPA_PLATFORMTHEME", "qt6ct")
hl.env("SDL_VIDEODRIVER", "wayland,x11")
hl.env("MOZ_ENABLE_WAYLAND", "1")
hl.env("ELECTRON_OZONE_PLATFORM_HINT", "wayland")

-- GRAPHICS CARD
-- ─────────────
-- NVIDIA only (gpu.lua): nothing on any other machine. global: autostart.lua hands the names on
nagi_gpu_vars = {}
for _, var in ipairs(dofile(root .. "/default/hypr/gpu.lua")) do
  hl.env(var[1], var[2])
  table.insert(nagi_gpu_vars, var[1])
end

-- XWAYLAND
-- ────────
-- X11 apps unscaled (sharp, small) instead of scaled up (soft) on a scaled screen
hl.config({ xwayland = { force_zero_scaling = true } })
