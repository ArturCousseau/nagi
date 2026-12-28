-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║                        NAGI ANIMATIONS (HYPRLAND)                    ║
-- ╠══════════════════════════════════════════════════════════════════════╣
-- ║  Nagi's default window, fade and workspace animations, and the rule  ║
-- ║  the minimize fade needs. Loaded by Nagi's base config               ║
-- ║  (hyprland.lua) and by the nested Hyprland in both of its modes.     ║
-- ║  Plain hl.* calls, no helpers.                                       ║
-- ║  Speeds are Hyprland's: 1 = 100 ms.          ║
-- ╚══════════════════════════════════════════════════════════════════════╝


-- ════════════════════════════════════════════════════════════════════════
-- CURVES
-- ════════════════════════════════════════════════════════════════════════

-- out: fast start, long settle (things arriving); linear: opacity
hl.curve("nagiOut", { type = "bezier", points = { { 0.23, 1 }, { 0.32, 1 } } })
hl.curve("nagiLinear", { type = "bezier", points = { { 0, 0 }, { 1, 1 } } })


-- ════════════════════════════════════════════════════════════════════════
-- ANIMATIONS
-- ════════════════════════════════════════════════════════════════════════

hl.config({ animations = { enabled = true } })

hl.animation({ leaf = "global", enabled = true, speed = 2.5, bezier = "nagiOut" })

-- WINDOWS
-- ───────
-- In: a short pop and fade (also a restored window coming back from special:minimized).
-- Out: a closing window. A window moved to a hidden workspace gets no out animation at all
--: the minimize fade below is how a minimized window leaves.
hl.animation({ leaf = "windowsIn", enabled = true, speed = 2.5, bezier = "nagiOut", style = "popin 90%" })
hl.animation({ leaf = "windowsOut", enabled = true, speed = 1.6, bezier = "nagiLinear", style = "popin 90%" })
hl.animation({ leaf = "windowsMove", enabled = true, speed = 2.5, bezier = "nagiOut" })
hl.animation({ leaf = "border", enabled = true, speed = 2.5, bezier = "nagiOut" })

-- FADE
-- ────
-- `fade` also animates a window's opacity rule changing: the minimize fade. 2 = 200 ms =
-- the theme's motion.minimizeFade (the shell parks the window after that long).
hl.animation({ leaf = "fade", enabled = true, speed = 2, bezier = "nagiLinear" })
hl.animation({ leaf = "fadeIn", enabled = true, speed = 2, bezier = "nagiLinear" })
hl.animation({ leaf = "fadeOut", enabled = true, speed = 1.6, bezier = "nagiLinear" })

-- WORKSPACES
-- ──────────
-- A slide of the whole screen, opaque: with a fade the windows of both workspaces are
-- translucent at once and the wallpaper shows through them. 3.5 = 350 ms, for a 3440 px
-- screen; a capture waits for it (the theme's motion.captureSettle, longer than this).
-- The special workspace (shown by hand) comes from the top, with a fade.
hl.animation({ leaf = "workspaces", enabled = true, speed = 3.5, bezier = "nagiOut", style = "slide" })
hl.animation({ leaf = "specialWorkspace", enabled = true, speed = 2.5, bezier = "nagiOut", style = "slidefadevert 20%" })

-- LAYERS
-- ──────
-- The shell animates its own surfaces (the dock's slide, the OSD and toast fades) and maps
-- some again after a scale change (ScaleFix): Hyprland must not fade them on top.
hl.layer_rule({ name = "nagi-layers", match = { namespace = "^nagi-" }, no_anim = true })

-- slurp's selection layer (`nagi capture region` without --geometry): faded out, its
-- border would still be on screen when grim takes the shot.
hl.layer_rule({ name = "nagi-selection", match = { namespace = "^selection$" }, no_anim = true })


-- ════════════════════════════════════════════════════════════════════════
-- MINIMIZE
-- ════════════════════════════════════════════════════════════════════════

-- shell/services/Windows.qml tags a window being minimized (dock.json minimizeAnimation
-- fade); this rule fades it out (the `fade` leaf above), and the tag comes off once the
-- window is parked on special:minimized, which gives it back its own opacity.
hl.window_rule({ name = "nagi-minimizing", match = { tag = "nagi-minimizing" }, opacity = "0 override" })
