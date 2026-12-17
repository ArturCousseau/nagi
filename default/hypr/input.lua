-- ════════════════════════════════════════════════════════════════════════
-- INPUT
-- ════════════════════════════════════════════════════════════════════════

-- Neutral defaults: the options the Input page of the settings shows (written there to
-- ~/.config/nagi/hypr/settings.lua, loaded after this file). A personal layout goes in
-- ~/.config/hypr/user.lua.
-- accel_profile is left unset: Hyprland rejects "" (the page's "Default" writes nothing).
-- Middle-click paste is off (35b): the middle button pastes nothing; selecting text still
-- fills the primary selection. Settings › Input › Middle-click paste turns it back on.
hl.config({
  input = {
    kb_layout = "us",
    kb_variant = "",
    kb_options = "",
    repeat_rate = 25,
    repeat_delay = 600,
    sensitivity = 0,
    follow_mouse = 1,
    touchpad = {
      natural_scroll = false,
      tap_to_click = true,
      disable_while_typing = true,
    },
  },
  misc = {
    middle_click_paste = false,
  },
})
