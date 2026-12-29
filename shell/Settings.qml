pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "js/clock.js" as Clock
import "js/merge.js" as Merge
import "wallpaper/js/source.js" as Wallpapers

// User settings (behaviour, not design: design lives in the theme). Reads
// default/nagi/settings.json from the repo, then <config>/settings.json on top of it,
// object by object at any depth: { "osd": { "capsLock": true } } overrides only
// osd.capsLock, { "idle": { "battery": { "dim": 60 } } } only that time. Arrays and plain
// values replace. A missing or invalid user file leaves the defaults (invalid: a warning).
// Live: both files and the config folder are watched.
// <config>: $NAGI_CONFIG_DIR, else ${XDG_CONFIG_HOME:-~/.config}/nagi (as bin/nagi).
//   capture.freeze  the selection layer starts frozen (default false); the rest of capture.*
//                 (folders, clipboard) is read by bin/nagi
//   wallpaper     image behind the screens: a path, or the name of one of Nagi's; "": the
//                 theme's background color. None set: the active theme's own (theme.json
//                 `wallpaper`), else the default's (nagi-horizon-ocean).
//                 <config>/theme.json `wallpaper` (`nagi theme wallpaper`) wins over it
//   osd.capsLock  Caps Lock OSD; off = no LED poll at all (default false)
//   brightness.minPercent  floor of `nagi brightness` (default 5); read by bin/nagi, not here
//   idle.ac / idle.battery  { dim, lock, screenOff, suspend }: seconds, 0 = off (Idle)
Singleton {
  id: root

  readonly property string userDir: root.configDir()
  readonly property string userPath: userDir + "/settings.json"
  readonly property string defaultPath: Quickshell.shellDir + "/../default/nagi/settings.json"

  property var values: ({})
  // the repo's defaults alone (a setting that isn't valid falls back to these)
  property var defaultValues: ({})
  Component.onCompleted: _merge()

  readonly property QtObject osd: QtObject {
    readonly property bool capsLock: root._bool("osd", "capsLock")
  }

  // the selection layer starts frozen (the other capture.* keys are bin/nagi's)
  readonly property bool captureFreeze: root.get("capture", "freeze") === true
  // recordings start with the camera in the video (the bar's button is for one recording)
  readonly property bool captureCamera: root.get("capture", "camera") === true

  // a thin border on panels, menus, the dock, dialogs, toasts and the OSD (appearance.surfaceBorders, on)
  readonly property bool surfaceBorders: root.get("appearance", "surfaceBorders") !== false

  // the image behind every screen (shell/wallpaper); "": the theme's background.
  // The user's own choice wins (<config>/theme.json `wallpaper`, then the user's settings.json
  // `wallpaper`, the older place); with none, the active theme's wallpaper (themes/<id>/
  // theme.json `wallpaper`: switching the theme switches it), then the default settings.json's
  readonly property string wallpaper: Wallpapers.resolve(root._themeWallpaper !== null ? root._themeWallpaper
                                      : root._userWallpaper !== null ? root._userWallpaper
                                      : Theme.wallpaper !== "" ? Theme.wallpaper
                                      : typeof root.defaultValues.wallpaper === "string" ? root.defaultValues.wallpaper : "",
                                      Quickshell.shellDir + "/../default/wallpapers")
  // theme.json's, or null when it has none (settings.json, the older place, then)
  // the user chose a wallpaper (or the plain color); false: the theme's own shows
  readonly property bool wallpaperChosen: root._themeWallpaper !== null || root._userWallpaper !== null

  // the lock screen's picture (44d), when the theme draws one (theme.json lock.wallpaper): the
  // user's own wallpaper if they chose one, as on the desktop, else the theme's lock variant
  // (default/wallpapers/lock/<name>, or a picture of the user's theme). "": none (Shizuka's lock is flat).
  readonly property string lockWallpaper: Theme.lock.wallpaper === "" ? ""
                                        : (root._themeWallpaper !== null || root._userWallpaper !== null)
                                          ? root.wallpaper
                                        : Theme.lock.wallpaper.charAt(0) === "/" ? Theme.lock.wallpaper
                                        : Quickshell.shellDir + "/../default/wallpapers/lock/" + Theme.lock.wallpaper + "/1920x1080.png"

  property var _themeWallpaper: null
  // the user's settings.json's, or null when it has none
  property var _userWallpaper: null

  // the user's config folder (settings.json, bar.json, applets/)
  // the workspaces applet (and wherever a workspace's label shows)
  readonly property QtObject workspaces: QtObject {
    readonly property string style: ["numbers", "custom"].indexOf(root.get("workspaces", "style")) >= 0
                                    ? root.get("workspaces", "style") : "kanji"
    readonly property string layout: root.get("workspaces", "layout") === "list" ? "list" : "monitors"
    readonly property int shown: {
      const n = root.get("workspaces", "shown")
      return Number.isInteger(n) && n >= 1 && n <= 10 ? n : 5
    }
    readonly property var labels: root.get("workspaces", "labels") || ({})
    // the workspaces there are, or null: 1–10 (`nagi workspace add | remove`)
    readonly property var ids: {
      const v = root.get("workspaces", "ids")
      return Array.isArray(v) && v.length > 0 ? v : null
    }
    readonly property var labelOptions: ({ style: style, labels: labels })
  }

  // the clocks' format (bar, lock, notifications) and the calendar's first day (settings.json clock.*): the choice,
  // or the system locale's ("auto", the default; js/clock.js)
  readonly property QtObject clock: QtObject {
    readonly property string locale: Clock.localeName(Quickshell.env("LC_TIME"), Quickshell.env("LANG"))
    readonly property bool hour12: Clock.hour12(root.get("clock", "format"), locale)
    readonly property string timeFormat: Clock.timeFormat(hour12)
    // 0 = Sunday, as Date.getDay()
    readonly property int firstDay: Clock.firstDay(root.get("clock", "weekStart"), locale)
  }

  function configDir() {
    const own = Quickshell.env("NAGI_CONFIG_DIR")
    if (own) return own
    return (Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config") + "/nagi"
  }

  // the value at group.key ("idle", "ac") or undefined
  function get(group, key) {
    const g = root.values[group]
    return g !== undefined && g !== null && typeof g === "object" ? g[key] : undefined
  }

  function _bool(group, key) {
    const g = root.values[group]
    return g !== undefined && g !== null && g[key] === true
  }

  function _parse(view, label) {
    return Merge.parseObject(view.text(), m => console.warn("Settings: invalid JSON in " + label + ": " + m + " (ignored)"))
  }

  function _merge() {
    const base = root._parse(defaults, root.defaultPath)
    const user = root._parse(userFile, root.userPath)
    root.defaultValues = base
    root.values = Merge.deepMerge(base, user)
    root._userWallpaper = user && typeof user.wallpaper === "string" ? user.wallpaper : null
    // no theme.json yet is not an error
    const theme = themeFile.text() ? root._parse(themeFile, root.userDir + "/theme.json") : ({})
    root._themeWallpaper = typeof theme.wallpaper === "string" ? theme.wallpaper : null
  }

  Timer {
    id: debounce
    interval: 150
    onTriggered: {
      defaults.reload()
      userFile.reload()
      themeFile.reload()
      Qt.callLater(root._merge)
    }
  }

  FileView {
    id: defaults
    path: root.defaultPath
    blockLoading: true
    watchChanges: true
    printErrors: false
    onLoaded: Qt.callLater(root._merge)
    onFileChanged: debounce.restart()
  }

  FileView {
    id: userFile
    path: root.userPath
    blockLoading: true
    watchChanges: true
    printErrors: false
    onLoaded: Qt.callLater(root._merge)
    onLoadFailed: Qt.callLater(root._merge)
    onFileChanged: debounce.restart()
  }

  FileView {
    id: themeFile
    path: root.userDir + "/theme.json"
    blockLoading: true
    watchChanges: true
    printErrors: false
    onLoaded: Qt.callLater(root._merge)
    onLoadFailed: Qt.callLater(root._merge)
    onFileChanged: debounce.restart()
  }

  // the user file may not exist yet: watch its folder to see it appear
  FileView {
    path: root.userDir
    watchChanges: true
    printErrors: false
    onFileChanged: debounce.restart()
  }
}
