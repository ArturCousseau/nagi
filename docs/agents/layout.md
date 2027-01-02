**Read when** you add, move or look for a file.

# Repo layout

## Layout (v0.1)

**Only in a clone, never in the release package:** `tests/`, `dev/`, `docs/agents/`, `default/wallpapers/src/`,
`AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md` and git's own files. A new development file goes into one of
those folders (`install.md`, "The release package").

```
extras/                  # nagi-extras: optional parts, one folder per extra (extras/README.md, extras.md);
                         #   nothing outside it reaches in (tests/extras/)
shell/
  shell.qml              # entry point
  greeter.qml            # the greeter's entry, a second shell (greeter.md)
  applet-check.qml       # the entry of `nagi applet check`, a third shell, with no screen (theme.md)
  polkit/                # the polkit agent (Polkit: state + hand-over, Real/DemoPolkit, PolkitWindow; js/ pure,
                         #   tests/polkit/; polkit.md)
  greeter/               # the greeter: Greeter (state), Real/DemoGreetd, views, sessions.sh; js/ pure (tests/greeter/)
  Theme.qml              # singleton: reads themes/<active>/theme.json, live reload
  fonts/                 # bundled fonts + OFL licenses (loaded with FontLoader)
  bar/                   # topbar pieces
  components/            # shared: AppletWidget / AppletPanel (an applet's roots), PanelBody (PanelHeader, PanelFooter, FooterLink; its applet mode is the panels' one grammar, 35b), PanelSection, PanelItem, PanelSlot (fixed right columns), StampMark, Searching ("↻ searching…"), KeyboardLayout, WorkspaceChip, SecretField (the lock and polkit password field), FieldLine (the line under it), FocusRing (keyboard focus ring), CapsLeds, BlockMeter, AppIcon, RoundedImage, KeyHint, KeyCap + KeyCaps (key caps: the launcher, Settings), TileIcon (Nagi's own icon in a square of its tint: Settings, the akane launcher), DashedFrame, PointerGate; ScaleFix + ScaleWatch (layer windows
                         #   sharp after a monitor's scale change)
    thumbnails/          # WindowThumbnail (ScreencopyView), ThumbnailGate (may a capture start),
                         #   Frames + FrameCapturer (still frames by address); js/gate.js: pure
  osd/                   # on-screen display (Osd: content/timing, OsdWindow: the card);
                         #   Identify + IdentifyWindow: `nagi monitor identify`
  notifications/         # toasts (Toasts: the window and stack, Toast: one card; ClickGuard: a double click is one)
  dialogs/               # system dialogs + power menu (Dialogs: state, ConfirmDialog, PowerMenu)
  services/              # singletons: ThemeAuto (light and dark by the clock), Audio, Battery, Brightness, CapsLock, Notifications, Windows, HyprlandState, Startup,
                         #   WorkspaceLabels, BluetoothPower (the bar, its panel and the OSD, 52a), AppIcons (an app's icon from the icon theme: the dock and the launcher), ScreenInsets (room a floating dock takes at a screen's bottom; `rest`: the dock's resting height, which the OSD reads), Airplane (rfkill state + events), Wifi (the panel's and Settings' one model), MainDisplay (the port of the main display)
    js/                  # audio.js: a device's most descriptive name; windows.js: minimize / restore logic; capture.js: screenshots and
                         #   recording (arguments, names, geometry, state). Pure (tested in Node)
  windows/               # alt-tab and overview state (AltTab + AltTabWindow, AltTabCell; Overview, Arrangement: Hyprland's
                         #   geometry, swaps and resizes; Drawn: their times)
    js/                  # mru, alttab, switcher (the keys' events), arrange, workspaces: pure (tests/windows/)
  capture/               # the screenshot / recording selection layer (Capture: state, CaptureWindow,
                         #   ModeBar, ModeChip, BarDivider, CaptureHint)
  overview/              # the overview's view (OverviewWindow, OverviewCell, OverviewWorkspace)
  lock/                  # lock screen (Lock: state + PAM, LockScreen: session lock + demo window,
                         #   LockView: one screen, PasswordField: field + the line under it)
  idle/                  # idle stages (Idle: monitors, stages, logind backend; Dim: the dim layer)
  wallpaper/             # the background layer, one per screen (Wallpaper; js/source.js: a path as a URL, pure)
  dock/                  # the dock (Dock: the layer window + popups; DockConfig: dock.json; DockState:
                         #   entries, badges, actions; DockRow, DockItem, DockIndicator, DockBadge,
                         #   DockTooltip, DockMenu, FolderPopover, DockOverflow, MinimizedTile: the views; DockDrag,
                         #   DockDragGhost: dragging; TrashScan: the trashes (bin/nagi-trash.mjs); PresenceList: items
                         #   coming in / going out (ghosts); MagnifyFollower:
                         #   the magnification's damped pointer and presence, not drawn)
    js/                  # model.js, pins.js, marks.js, badges.js, folders.js, autohide.js, magnify.js, presence.js: pure logic, no Qt
                         #   globals (tested in Node)
    js/                  # tree, merge, items, actions, extension, search, view, nav, command,
                         #   favorites: pure (tests/menu/)
  launcher/              # the new launcher (launcher-extensions.md): Launcher (state), LauncherExtensions
                         #   (+ LauncherRun), LauncherWatch, LauncherThumbs, LauncherWindow and its views; extensions/apps (builtin)
    js/                  # manifest, actions, items, search, nav, view, configure, place, watch: pure (tests/launcher/)
    lib/files.mjs        # what the Downloads and Screenshots backends share (extensions/downloads, screenshots: Node)
    lib/thumbs.mjs       # a grid's thumbnails, made apart from the backends (47b2)
  settings/              # the settings window (settings.md): SettingsState (singleton), SettingsWindow,
                         #   Sidebar, PageView, SettingsRow + one control file per row type, BarView,
                         #   DisplaysView (+ DisplaysArrangement, DisplayRow, KeepCard), NetworkView
                         #   (+ NetworkLine, SignalIcon), BluetoothView (+ DeviceLine), ListHeading, Spinner
  settings/js/           # pages.js, values.js, nav.js, lists.js, applets.js: pages, values, sidebar / search / keys,
                         #   the Network and Bluetooth lists (pure, tests/settings/)
  js/                    # merge.js: the deep merge Settings, DockConfig and MenuConfig share; themeauto.js: when the theme switches;
                         #   monitors.js: the rules of `nagi monitor` (tests/monitors/)
themes/nagi-shizuka/theme.json
kit/                     # the kit for making a theme or an applet, shipped: AGENTS.md, themes.md, applets.md (theme.md, 54a, 65a)
bin/                     # nagi-* (the real product); nagi-logind: Idle's logind backend;
                         #   nagi-capture.mjs: runs services/js/capture.js for `nagi capture|record`;
                         #   nagi-settings.mjs: `nagi settings` (settings.md)
                         #   nagi-monitor.mjs: `nagi monitor` (monitors.md)
                         #   nagi-extra-applets.mjs: the extra applets' commands (extra-applets.md)
                         #   nagi-theme*.mjs: `nagi theme icons|apps|wallpaper` (theme.md); default/wallpapers/
                         #   nagi-applet-check.mjs: `nagi applet check` (theme.md)
                         #   nagi-applet-preview.mjs: `nagi applet preview`; nagi-preview-lib.mjs: what it and
                         #   nagi-theme-preview.mjs draw with (theme.md)
                         #   nagi-keys.mjs: `nagi keys` (services/js/keys.js)
                         #   nagi-app-mode.mjs: `nagi app mode` (services/js/appmodes.js, hypr.md)
                         #   nagi-launcher.mjs: `nagi launcher ext|shortcuts|config`; nagi-launcher-run: an
                         #   extension's secrets into its backend's env (launcher-extensions.md)
                         #   nagi-system.mjs: wifi, network, bluetooth, audio devices, power profile,
                         #   battery, timezone, locale, default-app (system.md)
default/share/           # applications/nagi-settings.desktop: Nagi's own desktop entries
dev/                     # dev tooling: bin/nagi-dev (nested, check, release build | check), install-screens.sh (the installer's screens with fakes), bin/nagi-power-sample (battery power),
                         #   nested/ (drop-target/: a drop target), pam/, logind/, release/files.txt (what a package holds)
COMMIT  .gitattributes   # the release package: its commit, and what stays out of it (install.md)
boot.sh                  # curl … | bash: downloads the newest release to ~/.local/share/nagi/app and runs install.sh (install.md)
install.sh               # the installer (install.md); packages.txt, packages-aur.txt, packages-dev.txt (development only)
install/                 # greeter.sh (root: the greeter under greetd), greeter-files.sh (what it copies), pam.sh (shared),
                         #   hardware.sh (graphics cards, keyboard, space: the doctor's too), screen.sh (pages in bash: the installer's and, through bin/nagi-ui.sh, the day-to-day ones)
default/greeter/         # system/: the greeter's Hyprland config and session scripts; demo/: fixture users
dev/greetd/              # fake-greetd.mjs: greetd's IPC, no root (greeter.md)
default/zsh/        # nagi.zsh and its prompt: what ~/.zshrc loads (nagi login-shell, system.md)
default/gtk-3.0/, gtk-4.0/, qt6ct/  # the dark defaults install.sh copies (install.md)
default/logind/          # 50-nagi.conf: the power button drop-in (install.sh)
default/xdg-desktop-portal/  # hyprland-portals.conf (install.sh)
bin/nagi-source.sh       # clone or package? its commit (about, nagi-update, install/greeter.sh)
bin/nagi-packages, bin/nagi-shortcuts.mjs, bin/nagi-ui.sh  # the installers: packages, TUIs and web apps, their look (system.md)
bin/nagi-login-shell.mjs  # nagi login-shell (system.md)
bin/nagi-welcome.mjs  # nagi welcome: the first login, the two setups in one (system.md)
bin/nagi-setup-lib.mjs  # what the terminal setups share
bin/nagi-look.mjs, bin/nagi-form.mjs  # the logo, keys and screen of Node's terminal commands; a form of a few fields (system.md)
bin/nagi-steps.mjs  # the steps screen: questions in the terminal, on one screen (system.md)
default/systemd/         # nagi-shell.service (user unit); bin/nagi-doctor: `nagi doctor`
default/hypr/            # the Hyprland base config (hypr.md): hyprland.lua loads the rest; fallback.lua, user-template.lua
docs/                    # agents/ (per-area instructions), keys.md
default/nagi/            # bar.json, settings.json, dock.json, menu.json, launcher.json: defaults (user copies in ~/.config/nagi);
                         #   settings-pages/<id>.json: the settings pages;
                         #   menu/extensions/<id>/: the shipped menu extensions (downloads)
tests/                   # fake-bin/, fake-system.mjs, fake-apps/, fake-guard.mjs: the fake system (system.md).
                         #   Node tests of the pure JS (`node --test tests/`; at run time Node is needed only by `nagi capture|record|settings`, the extra applets and the trash): dock/, menu/, launcher/, monitors/, services/, settings/, system/, windows/, components/
THIRD_PARTY.md  LICENSE  # LICENSE: MIT (code); branding/ and wallpapers: CC BY-SA 4.0
README.md  AGENTS.md (CLAUDE.md -> AGENTS.md)  CONTRIBUTING.md
                         # tests/repo/hygiene.test.mjs: fails on a real home path, MAC, e-mail or monitor serial in a versioned file (the exception lists are in it)
applets/                 # bar applets (applets/README.md); network/js, bluetooth/js: pure JS of their
                         #   panels (tests/components/panel-rows.test.mjs)
docs/agents/             # per-area instructions (index in AGENTS.md)
```
