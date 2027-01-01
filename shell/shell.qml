// The app id of the shell's toplevel windows (only the settings window is one): the dock
// and alt-tab find default/share/applications/nagi-settings.desktop by it.
//@ pragma AppId nagi-settings
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.bar
import qs.applets
import qs.osd
import qs.dialogs
import qs.notifications
import qs.lock
import qs.idle
import qs.dock
import qs.launcher
import qs.components // registers the module for applets outside shell/ (they import qs.components)
import qs.services
import qs.windows
import qs.overview
import qs.capture
import qs.settings
import qs.wallpaper
import qs.polkit

ShellRoot {
  id: root

  // Theme.ready: false only while the files of a user theme's fonts are looked at, at the start
  Variants {
    id: bars
    model: Theme.ready ? Quickshell.screens : []
    Bar {}
  }

  Binding {
    target: Startup
    property: "barShown"
    value: bars.instances.some(b => b.backingWindowVisible)
  }

  // the wallpaper (shell/wallpaper), one per screen. Only in a session of Nagi's own
  // Hyprland config or the nested one
  readonly property bool wallpaperEnabled: Quickshell.env("NAGI_HYPR") === "1" || Quickshell.env("NAGI_NESTED") === "1"
  Variants {
    model: root.wallpaperEnabled ? Quickshell.screens : []
    Wallpaper {}
  }

  OsdWindow {}
  // `nagi monitor identify`: each screen's number for a moment (shell/osd)
  Variants {
    model: Identify.ports.length ? Quickshell.screens : []
    IdentifyWindow {}
  }
  // The windows that only open when asked for are read after the bar is on the screen: a start
  // is then some 90 ms shorter. Their state (Launcher, AltTab…) is there from the start, so one
  // asked for in between opens as soon as it is read
  LazyLoader { loading: Startup.settled; source: "dialogs/ConfirmDialog.qml" }
  LazyLoader { loading: Startup.settled; source: "dialogs/PowerMenu.qml" }
  LazyLoader { loading: Startup.settled; source: "launcher/LauncherWindow.qml" }
  LazyLoader { loading: Startup.settled; source: "windows/AltTabWindow.qml" }
  LazyLoader { loading: Startup.settled; source: "overview/OverviewWindow.qml" }
  // the capture selection layer (shell/capture), one per monitor while open
  Variants {
    model: Capture.open ? Quickshell.screens : []
    CaptureWindow {}
  }
  // a delayed capture's countdown (shell/capture), only while it counts
  LazyLoader {
    active: Capture.countdown > 0
    CaptureCountdown {}
  }
  // the settings window (shell/settings), one, while open (`nagi settings open`)
  LazyLoader {
    active: SettingsState.open
    SettingsWindow {}
  }
  Toasts {}
  ClickGuard {}
  // the polkit agent's password window (shell/polkit); the agent starts with it
  PolkitWindow {}
  LockScreen {}
  Dim {}

  // the dock (shell/dock)
  LazyLoader {
    active: Theme.ready
    Dock {}
  }

  // minimize / restore (services/Windows.qml): created now, not on first use, so it hears
  // Hyprland's events and loads its origins from the start
  readonly property bool windowsReady: Windows.ready
  // floating or tiling per app: learns the classes of the windows that open
  readonly property bool appModesReady: AppModes.ready
  readonly property bool appKeysReady: AppKeys.ready
  // light and dark by the clock (services/ThemeAuto.qml)
  readonly property bool themeAutoOn: ThemeAuto.on
  readonly property bool notificationClickReady: NotificationClick.ready

  IpcHandler {
    target: "nagi"

    function ping(): string {
      return "pong"
    }

    // animate the meter to pct (0–100) without touching the real volume; shows the OSD
    function demoVolume(pct: real): void {
      Audio.demo(pct / 100)
      Osd.volume()
    }

    // `nagi osd <type> [value] [label]`: "" on success, else an error
    function osd(kind: string, value: string, labelText: string): string {
      return Osd.command(kind, value, labelText)
    }

    // `nagi osd event <type> on|off` (nested only): a real change, grouped as the radios' are
    function osdEvent(kind: string, value: string): string {
      return Osd.event(kind, value)
    }

    // `nagi polkit demo|status`: "" or "error: …"; JSON
    function polkitDemo(scenario: string): string {
      return Polkit.demo(scenario)
    }

    function polkitStatus(): string {
      return Polkit.statusJson()
    }

    // `nagi power menu`: open (or close) the power menu. Over the overview, whose Esc comes here
    // when the menu's key is a modifier with Esc and that modifier is still held: closes it
    function powerMenu(): void {
      if (Overview.open) Overview.close()
      else Dialogs.toggleMenu()
    }

    // `nagi power confirm <poweroff|reboot|logout>`: "" on success, else an error
    function confirm(action: string): string {
      return Dialogs.confirm(action)
    }

    // the launcher (`nagi launcher …`, shell/launcher): "" on success, else an error
    // action: open | close | toggle; key: "" (the root), "ext" or "ext/cmd"
    function launcher(action: string, key: string): string {
      return Launcher.commandLine(action, key)
    }

    // `nagi clipboard wipe`: what the launcher keeps of that extension in memory goes too
    function launcherForget(extension: string): void {
      LauncherExtensions.forget(extension)
    }

    // `nagi launcher reset-position`
    function launcherResetPosition(): void {
      Launcher.resetPosition()
    }

    function launcherStatus(): string {
      return Launcher.statusJson()
    }

    // `nagi capture ui` (and `capture|record region` without --geometry): the selection
    // layer; request: JSON. "" on success, else an error
    function captureUi(request: string): string {
      return Capture.command(request)
    }

    // `nagi capture|record --delay`: show the countdown; Esc on it sends TERM to pid.
    // kind: capture | record. "" or an error
    function captureCountdown(seconds: string, pid: string, kind: string): string {
      return Capture.startCountdown(seconds, pid, kind)
    }

    // `nagi capture cancel`: what it did
    function captureCancel(): string {
      return Capture.cancelCountdown()
    }

    // a capture copied without a file: the OSD ("Screenshot copied", "812 × 466")
    function captureOsd(label: string, detail: string): string {
      Osd.capture(label, detail)
      return ""
    }

    // `nagi record confirm-discard`: "Discard the recording?"; confirming runs
    // `nagi record discard`. "" or an error
    function recordConfirmDiscard(): string {
      if (!Recording.active) return "not recording"
      return Dialogs.ask({ title: "Discard the recording?", button: "Discard",
                           detail: Recording.elapsedText + " recorded will be deleted. This can't be undone." },
                         () => Quickshell.execDetached([Capture.nagi, "record", "discard"]))
    }

    function reloadTheme(): void {
      Theme.reload()
    }

    // re-read bar.json and the applet folders, reload every applet
    function reloadBar(): void {
      BarConfig.reloadSoon()  // folds into the file watch's reload
    }

    // a poll applet reads its backend now (bin/nagi after `nagi github read-all`…)
    function appletRefresh(id: string): void {
      Panels.refreshAsked(id)
    }

    // applet panels (for `nagi panel open|close|toggle <id>`): "" on success, else an error
    function panelOpen(id: string): string {
      return Panels.open(id, "")
    }

    function panelClose(id: string): string {
      Panels.close(id, "ipc")
      return ""
    }

    function panelToggle(id: string): string {
      return Panels.toggle(id, "")
    }

    // notifications (`nagi notify list|dismiss|action|clear|dnd`): JSON list; "" on success,
    // else an error
    function notifyList(): string {
      return Notifications.json()
    }

    function notifyState(): string {
      return Notifications.serverState
    }

    function notifyDismiss(id: int): string {
      return Notifications.dismiss(id)
    }

    function notifyDismissAll(): void {
      Notifications.dismissAll()
    }

    function notifyAction(id: int, action: string): string {
      return Notifications.invoke(id, action)
    }

    // a click on the card (`nagi notify open`)
    function notifyOpen(id: int): string {
      return Notifications.activate(id)
    }

    function notifyClear(): string {
      Notifications.clear()
      return ""
    }

    // "" → the state; on|off|toggle → set it, show the OSD. Returns "on"/"off", or an error
    function notifyDnd(arg: string): string {
      const a = arg.trim().toLowerCase()
      if (a === "on" || a === "off" || a === "toggle") {
        Notifications.setDnd(a === "toggle" ? !Notifications.dnd : a === "on")
        Osd.dnd()
      } else if (a !== "") {
        return "error: usage: nagi notify dnd [on|off|toggle]"
      }
      return Notifications.dnd ? "on" : "off"
    }

    // lock screen (`nagi system lock`, `nagi lock status|demo`): "" on success, else an error
    function lock(): string {
      return Lock.lock()
    }

    function lockStatus(): string {
      return Lock.statusJson()
    }

    // empty|typing|verifying|wrong|caps|lockedout|off (bin/nagi allows it only with
    // NAGI_NESTED=1 or NAGI_DRY_RUN=1; refused here while the session is really locked)
    function lockDemo(state: string): string {
      return Lock.setDemo(state)
    }

    // idle (`nagi idle status|inhibit|simulate`): JSON; "on"/"off" or "error: …"; "" or an
    // error. simulate: bin/nagi allows it only with NAGI_NESTED=1 or NAGI_DRY_RUN=1
    function idleStatus(): string {
      return Idle.statusJson()
    }

    function idleInhibit(arg: string): string {
      return Idle.inhibitCommand(arg)
    }

    function idleSimulate(source: string): string {
      return Idle.simulate(source)
    }

    // `nagi app launch` when uwsm doesn't manage the session: the desktop entry's own Exec,
    // run by the shell (DesktopEntry.execute). "" on success, else an error
    function appExecute(id: string): string {
      const c = id.trim().replace(/\.desktop$/i, "")
      const d = c ? (DesktopEntries.byId(c) || DesktopEntries.heuristicLookup(c)) : null
      if (!d) return "no desktop entry '" + id + "'"
      console.info("app: execute " + d.id)
      d.execute()
      return ""
    }

    // `nagi app focus`: what an app's key does. "" on success, else an error
    function appFocus(id: string): string {
      return AppKeys.use(id)
    }

    // dock (`nagi dock …`): JSON { pinned, open, config }; "" on success, else an error
    function dockList(): string {
      return DockState.json()
    }

    // left click on the app's tile: focus its last used window, the next one when it
    // already has focus, or launch it
    function dockActivate(id: string): string {
      return DockState.activate(id)
    }

    // middle click: a new window (the app launched again)
    function dockNewWindow(id: string): string {
      return DockState.newWindow(id)
    }

    // `nagi dock pin|unpin|move <id> [n]`: the new pin list as JSON { pinned, changed, id }
    // (bin/nagi writes it to the user's dock.json), or "error: …". position: "" or 1, 2, 3…
    function dockPin(op: string, id: string, position: string): string {
      return DockState.pinCommand(op, id, position)
    }

    // `nagi dock pin-folder|unpin-folder <path>`: the new folders list as JSON
    // { folders, changed } (bin/nagi writes it), or "error: …". sort / view: "" = unchanged
    function dockFolder(op: string, path: string, sort: string, view: string): string {
      return DockState.folderCommand(op, path, sort, view)
    }

    // `nagi dock open-folder <path|trash>`: a pinned folder's popover ("" closes it)
    function dockOpenFolder(path: string): string {
      return DockState.openFolder(path)
    }

    // `nagi trash confirm-empty [<disk>]`: the "Empty the trash?" dialog, for every trash
    // ("") or one disk's. "" or an error
    function trashConfirmEmpty(disk: string): string {
      return DockState.confirmEmptyTrash(disk)
    }

    // `nagi dock move-folder <path> <n>`: the new folders list as JSON { folders, changed }
    // (bin/nagi writes it), or "error: …"
    function dockFolderMove(path: string, position: string): string {
      return DockState.folderMoveCommand(path, position)
    }

    // `nagi dock overflow [open|close]`: the "⋯" item's popup. "" or an error
    function dockOverflow(op: string): string {
      return DockState.overflowCommand(op)
    }

    // tests only: hold a dock item dragged (dx, dy) from its place; "" lets go
    function dockDebugDrag(id: string, dx: string, dy: string): string {
      return DockState.debugDrag(id, dx, dy)
    }

    // `nagi dock autohide [mode]`: mode "" → JSON { mode, shown, overlap }; a mode → JSON
    // { mode } once it is one of off | always | smart (bin/nagi writes it to the user's
    // dock.json), else "error: …"
    function dockAutohide(mode: string): string {
      return DockState.autohideCommand(mode)
    }

    // `nagi dock magnify [on|off|toggle]`: "" → JSON { on, scale, presence }; on / off /
    // toggle → JSON { on } with the value bin/nagi writes to the user's dock.json, else
    // "error: …"
    function dockMagnify(mode: string): string {
      return DockState.magnifyCommand(mode)
    }

    // `nagi dock minimize-animation [fade|none]`: "" → JSON { mode }; fade / none → JSON
    // { mode } with the value bin/nagi writes to the user's dock.json, else "error: …"
    function dockMinimizeAnimation(mode: string): string {
      return DockState.minimizeAnimationCommand(mode)
    }

    // `nagi dock reload`: read default/nagi/dock.json and the user's dock.json again
    function dockReload(): string {
      DockConfig.reload()
      return ""
    }

    // TESTS ONLY (screenshots, no mouse): show app `id`'s tooltip / open its menu as a hover
    // or a right click would; "" hides it. "" on success, else an error
    function dockDebugTooltip(id: string): string {
      return DockState.debugPopup("tooltip", id)
    }

    function dockDebugMenu(id: string): string {
      return DockState.debugPopup("menu", id)
    }

    // TESTS ONLY: hold the magnification wave on item `id` as a resting pointer would ("" lets
    // it go); magnify must be on
    function dockDebugMagnify(id: string): string {
      return DockState.debugMagnify(id)
    }

    // minimize / restore (`nagi window minimize|restore|minimized`, services/Windows.qml):
    // "" on success, else an error. address "" = the active window
    function windowMinimize(address: string): string {
      return Windows.minimize(address)
    }

    // where: "" (dock.json restoreTo), "origin" or "current"
    function windowRestore(address: string, where: string): string {
      return Windows.restore(address, where)
    }

    function windowRestoreLast(): string {
      return Windows.restoreLast()
    }

    // JSON list of { address, appId, title, origin, at }, oldest first
    function windowMinimized(): string {
      return Windows.json()
    }

    // `nagi window list`: JSON { windows } or { error }. mru "mru" = by recency;
    // workspace "" = all
    function windowList(mru: string, workspace: string): string {
      return Windows.listJson(mru === "mru", workspace)
    }

    // focus the window, restoring it when minimized. "" or an error
    function windowFocus(address: string): string {
      return Windows.activate(address)
    }

    // to a workspace, without following it. "" or an error
    function windowMove(address: string, workspace: string): string {
      return Windows.move(address, workspace)
    }

    // `nagi alttab open|next|prev|commit|cancel|close|release`; filters: "", "workspace", "app" or both.
    // "" or an error
    function altTab(action: string, filters: string): string {
      return AltTab.command(action, filters)
    }

    function altTabStatus(): string {
      return AltTab.json()
    }

    // `nagi overview open|close|toggle|next|prev|release|select|commit|workspace|move|swap|resize|
    // edge|place|close-window [arg]`: "" or an error
    function overview(action: string, arg: string): string {
      return Overview.command(action, arg)
    }

    function overviewStatus(): string {
      return Overview.json()
    }

    // a monitor's scale changed (`nagi monitor scale-changed`): read the scales now, so the
    // layer windows map again at the new one (ScaleFix) without waiting for the next poll
    function scaleRefresh(): string {
      ScaleWatch.refresh()
      return "ok"
    }

    // `nagi monitor identify`: the ports in `nagi monitor list` order, space separated
    function monitorIdentify(ports: string): string {
      Identify.show(ports)
      return "ok"
    }

    // `nagi settings open [page]` / `close`: "" or a warning (an unknown page still opens)
    function settings(action: string, page: string): string {
      return SettingsState.command(action, page)
    }

    // `nagi settings status`: JSON { open, page, path, search, values, errors }
    function settingsStatus(): string {
      return SettingsState.json()
    }

    // JSON list of { id, section, status, detail, dir } (for `nagi applet list`)
    function appletStatus(): string {
      return AppletStatus.json()
    }
  }
}
