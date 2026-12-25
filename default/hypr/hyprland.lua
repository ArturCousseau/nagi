-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                          NAGI HYPRLAND CONFIG                        ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  Entry point of Nagi's base config. The user's main config is one    ║
-- ║  line that loads this file by its full path:                         ║
-- ║      dofile("/path/to/nagi/default/hypr/hyprland.lua")               ║
-- ║  Load order: the defaults below, then ~/.config/hypr/user.lua        ║
-- ║  (personal), then ~/.config/nagi/hypr/settings.lua (written by       ║
-- ║  `nagi settings`: the Settings pages win). Plain hl.* calls.         ║
-- ║  See docs/agents/hypr.md.                                            ║
-- ╚══════════════════════════════════════════════════════════════════════╝

-- Repo root, from this file's own path (default/hypr/hyprland.lua).
local here = debug.getinfo(1, "S").source:match("^@(.*)/[^/]*$") or "."
if here:sub(1, 1) ~= "/" then here = (os.getenv("PWD") or ".") .. "/" .. here end

-- global: when this config was read; `nagi doctor` compares it with the files (a change to them
-- counts from the next `hyprctl reload`)
nagi_loaded = os.time()

-- global: the files below read it
nagi_path = here:match("^(.*)/default/hypr$") or (here .. "/../..")


-- ════════════════════════════════════════════════════════════════════════
-- DEFAULTS
-- ════════════════════════════════════════════════════════════════════════

for _, name in ipairs({ "env", "monitors", "displays", "input", "look", "animations", "windows", "bindings", "autostart" }) do
  dofile(nagi_path .. "/default/hypr/" .. name .. ".lua")
end


-- ════════════════════════════════════════════════════════════════════════
-- USER FILES
-- ════════════════════════════════════════════════════════════════════════

-- Both optional. An error in one is reported and goes no further: what was loaded before
-- it stays. (What the file did before the failing line stays too.)
local function load_user(path)
  local f = io.open(path, "r")
  if not f then return end
  f:close()
  local ok, err = pcall(dofile, path)
  if ok then return end
  local text = "Nagi: error in " .. path .. ": " .. tostring(err)
  print(text)
  -- Hyprland's own notification: it works without the shell. Only with a screen to show
  -- it on: at start there is none yet, and `Hyprland --verify-config` never has one.
  local function notify()
    hl.notification.create({ text = text, timeout = 20000 })
  end
  if #hl.get_monitors() > 0 then notify() else hl.on("hyprland.start", notify) end
end

local config_home = os.getenv("XDG_CONFIG_HOME") or (os.getenv("HOME") .. "/.config")

-- PERSONAL
-- ────────
-- What the Settings pages don't cover: binds, rules, anything else. The repo never writes
-- it (install.sh only copies user-template.lua there when there is none).
-- NAGI_HYPR_USER_DIR: another folder, for tests (the nested session).
load_user((os.getenv("NAGI_HYPR_USER_DIR") or (config_home .. "/hypr")) .. "/user.lua")

-- LAUNCHER SHORTCUTS
-- ──────────────────
-- Written by `nagi launcher shortcuts apply` from launcher.json (a bind per launcher
-- command; ones that clash with a bind above are left out, `nagi doctor` says so).
load_user((os.getenv("NAGI_CONFIG_DIR") or (config_home .. "/nagi")) .. "/hypr/launcher.lua")

-- SETTINGS
-- ────────
-- Last: what the Settings pages set always wins.
load_user((os.getenv("NAGI_CONFIG_DIR") or (config_home .. "/nagi")) .. "/hypr/settings.lua")
