-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                        PERSONAL HYPRLAND CONFIG                      ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  ~/.config/hypr/user.lua: yours. Loaded after Nagi's defaults, for   ║
-- ║  what the Settings pages don't cover (binds, rules). The pages load  ║
-- ║  after it and win: a key they set is overwritten here. Nagi never    ║
-- ║  writes to it. An error here shows a notification.                   ║
-- ║  Everything below is an example: uncomment what you want.            ║
-- ╚══════════════════════════════════════════════════════════════════════╝


-- ════════════════════════════════════════════════════════════════════════
-- INPUT
-- ════════════════════════════════════════════════════════════════════════

-- Two layouts, switched with both Alt keys. Once you change an option on the Settings > Input
-- page, the page's value overrides the one here.
-- hl.config({
--   input = {
--     kb_layout = "us,de",
--     kb_variant = "intl,",
--     kb_options = "grp:alts_toggle",
--   },
-- })


-- ════════════════════════════════════════════════════════════════════════
-- KEYBINDS
-- ════════════════════════════════════════════════════════════════════════

-- A bind of your own (the description shows in `nagi keys`)
-- hl.bind("SUPER + B", hl.dsp.exec_cmd("nagi launch browser"), { description = "Browser" })

-- Replace one of Nagi's: unbind it first
-- hl.unbind("SUPER + M")
-- hl.bind("CTRL + M", hl.dsp.exec_cmd("nagi window minimize"), { description = "Minimize window" })


-- ════════════════════════════════════════════════════════════════════════
-- MONITORS
-- ════════════════════════════════════════════════════════════════════════

-- Only without hyprmoncfg profiles (Settings > Displays keeps those). `hyprctl monitors`
-- gives the names.
-- hl.monitor({ output = "eDP-1", mode = "preferred", position = "0x0", scale = 1.5 })
