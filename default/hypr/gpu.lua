-- ════════════════════════════════════════════════════════════════════════
-- GRAPHICS CARD
-- ════════════════════════════════════════════════════════════════════════

-- The variables an NVIDIA card needs: a list of { name, value }, empty on any other machine.
-- Read from /sys when the session opens (no process, nothing written down: a card can be
-- swapped). env.lua sets them for the session, before user.lua, which wins; the login screen's
-- Hyprland has its own copy of this file (default/greeter/system/hyprland.lua).
-- docs/agents/hypr.md, "Graphics card". NAGI_SYSROOT: tests only.

local drm = (os.getenv("NAGI_SYSROOT") or "") .. "/sys/class/drm/card"

local function read(path)
  local f = io.open(path, "r")
  if not f then return nil end
  local text = f:read("a")
  f:close()
  return text
end

-- the cards by driver: NVIDIA's own driver, or any other (nouveau too: Mesa's)
local nvidia, others = {}, {}
for n = 0, 15 do
  local uevent = read(drm .. n .. "/device/uevent")
  if uevent then table.insert(uevent:match("DRIVER=nvidia\n") and nvidia or others, n) end
end
if #nvidia == 0 then return {} end

-- plain Lua can't list a folder: the connectors by name. The last known state, as the kernel
-- keeps it: asking doesn't wake a card that sleeps
local CONNECTORS = { "eDP", "DP", "HDMI-A", "DSI", "LVDS", "DVI-D", "DVI-I", "VGA", "HDMI-B", "DVI-A", "Virtual" }
local function has_screen(cards)
  for _, n in ipairs(cards) do
    for _, kind in ipairs(CONNECTORS) do
      for i = 1, 24 do
        local status = read(drm .. n .. "-" .. kind .. "-" .. i .. "/status")
        if status and status:match("^connected") then return true end
      end
    end
  end
  return false
end

local function is_boot(cards)
  for _, n in ipairs(cards) do
    if (read(drm .. n .. "/device/boot_vga") or ""):match("^1") then return true end
  end
  return false
end

-- is the screen on the NVIDIA card? Not on a laptop whose panel is on the integrated one, even
-- with a monitor on the NVIDIA too. No screen seen anywhere: the card the machine started with
local drives = #others == 0
if not drives and not has_screen(others) then drives = has_screen(nvidia) or is_boot(nvidia) end

-- GTK 4 draws with Vulkan, which takes the NVIDIA card first: blank windows, and on a hybrid
-- laptop a card that never sleeps. OpenGL follows the compositor's card
local vars = { { "GSK_RENDERER", "gl" } }
-- these send every app to the NVIDIA driver: right only where it draws the screen
if drives then
  table.insert(vars, { "LIBVA_DRIVER_NAME", "nvidia" })
  table.insert(vars, { "__GLX_VENDOR_LIBRARY_NAME", "nvidia" })
end
return vars
