-- ════════════════════════════════════════════════════════════════════════
-- AUTOSTART
-- ════════════════════════════════════════════════════════════════════════

local root = nagi_path or os.getenv("NAGI_PATH")

local function sh_quote(s)
  return "'" .. s:gsub("'", "'\\''") .. "'"
end

-- SESSION ENVIRONMENT
-- ───────────────────
-- What D-Bus and the user's systemd start (portals, polkit agent, keyring prompts, the
-- shell's unit) needs this session's variables. Hyprland and uwsm hand over the display's;
-- Nagi's own and the rest of this list are only here. One command for both. The nested
-- session has a private bus and shares the real systemd: its bus only.
local session_vars = "WAYLAND_DISPLAY HYPRLAND_INSTANCE_SIGNATURE XDG_CURRENT_DESKTOP "
  .. "XDG_SESSION_TYPE XDG_SESSION_DESKTOP NAGI_PATH NAGI_HYPR PATH XDG_DATA_DIRS XCURSOR_SIZE HYPRCURSOR_SIZE QT_QPA_PLATFORMTHEME"
for _, name in ipairs(nagi_gpu_vars or {}) do session_vars = session_vars .. " " .. name end
local export_env = "if [ \"$NAGI_NESTED\" = 1 ]; then dbus-update-activation-environment " .. session_vars .. "; "
  .. "else dbus-update-activation-environment --systemd " .. session_vars .. "; fi; "

-- POLKIT AGENT
-- ────────────
-- The password dialog of pkexec and friends. A user unit, enabled by install.sh; started
-- here too, for a session without uwsm (no graphical-session.target). Never in the nested
-- session: it shares the real systemd, and the logind session already has an agent.
local polkit = "if [ \"$NAGI_NESTED\" != 1 ] && systemctl --user cat hyprpolkitagent.service >/dev/null 2>&1; then "
  .. "systemctl --user start --no-block hyprpolkitagent.service; fi; "

-- THE SHELL
-- ─────────
-- Bar, dock, menu, wallpaper, notifications, OSD, lock and idle (its child bin/nagi-logind
-- locks before sleep). The user unit nagi-shell.service (default/systemd, enabled by
-- install.sh: restarts on a crash), after the session's environment above. No systemd of
-- the user, or no unit: run here, in its own unit when uwsm or app2unit can.
-- NAGI_SHELL_LOG (the nested session): run directly, output into that file. Nested never
-- touches the unit: it shares the real user's systemd.
local shell = "quickshell -p " .. sh_quote(root .. "/shell")
local log = os.getenv("NAGI_SHELL_LOG")
local start_shell
if log then
  start_shell = "exec " .. shell .. " >>" .. sh_quote(log) .. " 2>&1"
else
  local service = "if [ \"$NAGI_NESTED\" != 1 ] && systemctl --user cat nagi-shell.service >/dev/null 2>&1; then "
    .. "systemctl --user reset-failed nagi-shell.service 2>/dev/null; "
    .. "systemctl --user restart nagi-shell.service && exit 0; fi; "
  start_shell = service .. "if command -v uwsm >/dev/null 2>&1 && uwsm check is-active >/dev/null 2>&1; then "
    .. "exec uwsm app -- " .. shell .. "; "
    .. "elif command -v app2unit >/dev/null 2>&1; then exec app2unit -- " .. shell .. "; "
    .. "else exec " .. shell .. "; fi"
end

-- CLIPBOARD
-- ─────────
-- wl-clip-persist keeps what was copied after its app closes (the regular clipboard
-- only). The history is Nagi's own (nagi-clipboard.service, `clipboard.md`).
local persist = "command -v wl-clip-persist >/dev/null 2>&1 && exec wl-clip-persist --clipboard regular"

-- MONITOR DAEMON
-- ──────────────
-- hyprmoncfgd is a user service, enabled by install.sh: only checked here. Not in the
-- nested session, which has its own test daemon (`nagi-dev nested monitord`).
local check_monitord = "sleep 10; command -v hyprmoncfgd >/dev/null 2>&1 "
  .. "&& ! systemctl --user --quiet is-active hyprmoncfgd.service "
  .. "&& notify-send -a Nagi 'hyprmoncfgd is not running' 'systemctl --user enable --now hyprmoncfgd'"

-- THE FIRST LOGIN
-- ───────────────
-- After a new installation install.sh leaves this file: `nagi welcome` opens once the bar and the
-- dock are there, until the person decides (docs/agents/system.md). Never in the nested session.
-- `test`, not `[`: Hyprland reads a [ at the start of a command as window rules, and cuts it.
local welcome = "test -e \"${NAGI_STATE_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/nagi}/first-login\" && exec "
  .. sh_quote(root .. "/bin/nagi") .. " welcome _first"

hl.on("hyprland.start", function()
  -- in this order, in one shell: the environment first, then what starts with it
  hl.exec_cmd(export_env .. polkit .. start_shell)
  hl.exec_cmd(persist)
  if os.getenv("NAGI_NESTED") ~= "1" then
    hl.exec_cmd(check_monitord)
    hl.exec_cmd(welcome)
  end
end)
