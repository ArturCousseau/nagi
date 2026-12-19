pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// Design tokens. Reads themes/<name>/theme.json and reloads it live on save.
// QML never holds a design literal: everything goes through this singleton.
//
// Failure handling:
// - at startup (the active theme never loaded): load themes/_fallback/theme.json
//   (normal sizes, magenta backgrounds, black text) and warn. Once the active theme becomes
//   valid again it is picked up live.
// - while running: keep the last good numbers, turn every color magenta, warn.
Singleton {
  id: root

  // The active theme's id: appearance.theme of <config>/settings.json (`nagi theme set`), read
  // here and not through Settings because the greeter's installed copy has no Settings.
  // An old id is converted (renames), an id with no theme folder is ignored (a warning).
  // Live: a change in the file switches the theme without a restart.
  readonly property string defaultName: "nagi-shizuka"
  readonly property var renamed: ({ "nagi-dark": "nagi-shizuka" })
  property string name: root._pick()
  readonly property string themesDir: Quickshell.shellDir + "/../themes/"
  readonly property string activePath: themesDir + name + "/theme.json"
  readonly property string fallbackPath: themesDir + "_fallback/theme.json"

  // true while the active theme failed at startup and the fallback is shown.
  // Decided before the first read (blocking probe), so a broken theme never
  // reaches the tokens; the binding breaks on the first assignment.
  property bool usingFallback: !_activeParses()
  // false while the loaded file is missing or holds invalid JSON
  property bool ok: false
  // the active theme loaded fine at least once
  property bool everLoaded: false

  // First read is blocking (text() with blockLoading), so every token has
  // its value before any consumer binding runs. Later reloads are async.
  readonly property bool _booted: file.text() !== null

  // First read of settings.json is blocking too, before anything reads `name`.
  readonly property bool _choiceBooted: choice.text() !== null

  function _configDir() {
    const own = Quickshell.env("NAGI_CONFIG_DIR")
    if (own) return own
    return (Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config") + "/nagi"
  }

  // The greeter (greeter.qml, task 44f) never reads ~/.config: its choice is appearance.json
  // beside its shell ({ "appearance": { "theme": id } }, written by install/greeter.sh from the
  // installing user's settings.json). The real greeter is NAGI_GREETER=1 (greeter-run); the
  // demo reads NAGI_GREETER_APPEARANCE instead (none: Shizuka). Same renames, same fallback.
  readonly property bool _greeter: Quickshell.env("NAGI_GREETER_DEMO") === "1" || Quickshell.env("NAGI_GREETER") === "1"

  function _choicePath() {
    if (!root._greeter) return root._configDir() + "/settings.json"
    if (Quickshell.env("NAGI_GREETER_DEMO") === "1") return Quickshell.env("NAGI_GREETER_APPEARANCE") || ""
    return Quickshell.shellDir + "/../appearance.json"
  }

  // the id wanted by settings.json (renames applied); defaultName when it has none
  function _wanted() {
    void root._choiceBooted
    const a = choiceJson.appearance
    const id = a && typeof a.theme === "string" && a.theme !== "" ? a.theme : root.defaultName
    return root.renamed[id] || id
  }

  function _pick() {
    const id = root._wanted()
    if (id === root.defaultName || /^[A-Za-z0-9._-]+$/.test(id) && id[0] !== "_" && root._exists(id)) return id
    console.warn("Theme: " + (root._greeter ? "appearance.json" : "settings.json") + " asks for theme \"" + id + "\", which is not installed; using " + root.defaultName)
    return root.defaultName
  }

  // a theme folder with a theme.json that parses
  function _exists(id) {
    candidate.path = root.themesDir + id + "/theme.json"
    try {
      JSON.parse(candidate.text())
      return true
    } catch (e) {
      return false
    }
  }

  function reload() {
    if (usingFallback) activeWatch.reload()
    else file.reload()
  }

  // Departure Mono is crisp only at multiples of 11 physical px.
  // Returns the logical px for this scale: nearest multiple of 11 physical px
  // to size.monoTarget (at least 11), divided by the scale. 1.5 → 14.67.
  // `target` (optional): another wanted size (the applet panels' blocks: applet.blockSize)
  function monoSize(scale, target) {
    const s = scale > 0 ? scale : 1
    const t = target > 0 ? target : root.size.monoTarget
    const physical = Math.max(11, Math.round(t * s / 11) * 11)
    return physical / s
  }

  function _activeParses() {
    try {
      JSON.parse(probe.text())
      return true
    } catch (e) {
      console.warn("Theme: " + root.activePath + " is missing or invalid at startup (" + e.message + "); loading fallback theme " + root.fallbackPath)
      return false
    }
  }

  function _fail(reason) {
    root.ok = false
    if (!root.everLoaded && !root.usingFallback) {
      console.warn("Theme: " + reason + "; loading fallback theme " + root.fallbackPath)
      Qt.callLater(() => root.usingFallback = true)
    } else {
      console.warn("Theme: " + reason + " (colors fall back to magenta)")
    }
  }

  // ---------------------------------------------------------------- lookup

  function _color(key) {
    if (!root.ok || !json.color || typeof json.color[key] !== "string") {
      if (root.ok) console.warn("Theme: missing color." + key + ", using magenta")
      return "magenta"
    }
    return json.color[key]
  }

  function _num(group, key) {
    const g = json[group]
    if (!g || typeof g[key] !== "number") {
      if (root.ok) console.warn("Theme: missing " + group + "." + key)
      return 0
    }
    return g[key]
  }

  function _str(group, key) {
    const g = json[group]
    return g && typeof g[key] === "string" ? g[key] : ""
  }

  // ---------------------------------------------------------------- tokens

  // the theme's own wallpaper (a name of Nagi's, default/wallpapers): Settings shows it while
  // the user has chosen none (settings.json / <config>/theme.json `wallpaper`). "" when unset
  readonly property string wallpaper: root.ok && typeof json.wallpaper === "string" ? json.wallpaper : ""

  readonly property QtObject color: QtObject {
    readonly property color bg: root._color("bg")
    readonly property color bgAlt: root._color("bgAlt")
    readonly property color surface: root._color("surface")
    readonly property color surfaceAlt: root._color("surfaceAlt")
    readonly property color border: root._color("border")
    // panel lines: dividers, the thin border round surfaces (SurfaceBorder); the bar's own line
    readonly property color line: root._color("line")
    readonly property color barLine: root._color("barLine")
    readonly property color fg: root._color("fg")
    readonly property color fgMuted: root._color("fgMuted")
    readonly property color fgSubtle: root._color("fgSubtle")
    // the current / focused item's name with layout.focus square; other items' names
    readonly property color fgStrong: root._color("fgStrong")
    readonly property color item: root._color("item")
    // the big number's vertical gradient, top → bottom (same two colors: no gradient), and
    // the same muted (the panel off)
    readonly property color valueTop: root._color("valueTop")
    readonly property color valueBottom: root._color("valueBottom")
    readonly property color valueMutedTop: root._color("valueMutedTop")
    readonly property color valueMutedBottom: root._color("valueMutedBottom")
    readonly property color off: root._color("off")
    readonly property color offMuted: root._color("offMuted")
    readonly property color offDim: root._color("offDim")
    readonly property color active: root._color("active")
    readonly property color activeFg: root._color("activeFg")
    // red text and outlines on a card (a critical notification's title, a destructive dialog
    // button): Akane's is lighter than the stamp
    readonly property color activeText: root._color("activeText")
    // the big time on the lock screen (valueBigTop up to lock.timeStop of its width, then bottom)
    readonly property color valueBigTop: root._color("valueBigTop")
    readonly property color valueBigBottom: root._color("valueBigBottom")
    // the capture selection's frame and corner handles (44e: Shizuka stamp red, Akane white)
    readonly property color selection: root._color("selection")
    // the greeter's password field's border with the focus in layout.greeter akane (44f)
    readonly property color fieldLine: root._color("fieldLine")
    // the launcher (shell/launcher): its action panel; layout.launcher akane: an icon's
    // tile and a key cap (vertical gradients, top → bottom) and their light top edge
    readonly property color raised: root._color("raised")
    readonly property color tileTop: root._color("tileTop")
    readonly property color tileBottom: root._color("tileBottom")
    readonly property color keyTop: root._color("keyTop")
    readonly property color keyBottom: root._color("keyBottom")
    readonly property color sheen: root._color("sheen")
    readonly property color warning: root._color("warning")
    readonly property color charging: root._color("charging")
    // behind system dialogs and the power menu, at dialog.scrimOpacity
    readonly property color scrim: root._color("scrim")
  }

  // Family names come from the FontLoaders (the name Qt actually registered),
  // not from the JSON. The JSON name is only used to check that they match.
  readonly property QtObject font: QtObject {
    readonly property string display: root._family(displayMedium, displayBold, "display")
    readonly property int displayWeight: root._num("font", "displayWeight")
    readonly property int displayBoldWeight: root._num("font", "displayBoldWeight")
    readonly property string text: root._family(textRegular, textMedium, "text")
    readonly property int textWeight: root._num("font", "textWeight")
    readonly property int textMediumWeight: root._num("font", "textMediumWeight")
    readonly property string mono: root._family(monoRegular, monoRegular, "mono")
    // small mono text (the menu's commands, section labels, key caps)
    readonly property string monoSmall: root._family(smallMono, smallMono, "monoSmall")
    // font.renderType "native" → Text.NativeRendering, "qt" → Text.QtRendering
    readonly property int renderType: root._renderType()
  }

  // Unknown or missing value → native (crisp greyscale glyphs at scale 1.5).
  function _renderType() {
    const v = root._str("font", "renderType")
    if (v === "qt") return Text.QtRendering
    if (v !== "native" && root.ok) console.warn("Theme: font.renderType \"" + v + "\" is not \"native\" or \"qt\", using native")
    return Text.NativeRendering
  }

  readonly property QtObject size: QtObject {
    readonly property int bar: root._num("size", "bar")
    readonly property int barBorder: root._num("size", "barBorder")
    readonly property int text: root._num("size", "text")
    readonly property int textSmall: root._num("size", "textSmall")
    readonly property int icon: root._num("size", "icon")
    readonly property real iconStroke: root._num("size", "iconStroke")
    // the Nagi symbol (components/NagiSymbol): the bar, About
    readonly property int symbol: root._num("size", "symbol")
    readonly property int dot: root._num("size", "dot")
    readonly property int monoTarget: root._num("size", "monoTarget")
    readonly property int monoSmall: root._num("size", "monoSmall")
    readonly property int chip: root._num("size", "chip")
    readonly property int dividerWidth: root._num("size", "dividerWidth")
    readonly property int dividerHeight: root._num("size", "dividerHeight")
  }

  readonly property QtObject radius: QtObject {
    readonly property int chip: root._num("radius", "chip")
    readonly property int panel: root._num("radius", "panel")
  }

  readonly property QtObject space: QtObject {
    readonly property int xs: root._num("space", "xs")
    readonly property int sm: root._num("space", "sm")
    readonly property int md: root._num("space", "md")
    readonly property int lg: root._num("space", "lg")
    readonly property int xl: root._num("space", "xl")
  }

  // popup panels under the bar (host + PanelBody)
  readonly property QtObject panel: QtObject {
    readonly property int width: root._num("panel", "width")
    readonly property int padding: root._num("panel", "padding")
    readonly property int gap: root._num("panel", "gap")
    readonly property int itemHeight: root._num("panel", "itemHeight")
    readonly property int switchWidth: root._num("panel", "switchWidth")
    readonly property int switchHeight: root._num("panel", "switchHeight")
    readonly property int switchSmallWidth: root._num("panel", "switchSmallWidth")
    readonly property int switchSmallHeight: root._num("panel", "switchSmallHeight")
    readonly property int kanjiSize: root._num("panel", "kanjiSize")
    readonly property int valueSize: root._num("panel", "valueSize")
    readonly property int unitSize: root._num("panel", "unitSize")
    readonly property int dateSize: root._num("panel", "dateSize")
    readonly property int menuItemHeight: root._num("panel", "menuItemHeight")
    readonly property int stampSize: root._num("panel", "stampSize")
  }

  // applet panels (35b): one grammar for all (AppletPanel → PanelBody's applet mode):
  // header / body in labelled sections / footer, zoneGap apart (tokens.md)
  readonly property QtObject applet: QtObject {
    readonly property int width: root._num("applet", "width")
    readonly property int paddingTop: root._num("applet", "paddingTop")
    readonly property int paddingX: root._num("applet", "paddingX")
    readonly property int paddingBottom: root._num("applet", "paddingBottom")
    readonly property int zoneGap: root._num("applet", "zoneGap")
    readonly property int titleSize: root._num("applet", "titleSize")
    readonly property int kanjiSize: root._num("applet", "kanjiSize")
    readonly property int labelSize: root._num("applet", "labelSize")
    readonly property int itemGap: root._num("applet", "itemGap")
    readonly property int sectionGap: root._num("applet", "sectionGap")
    readonly property int itemSize: root._num("applet", "itemSize")
    readonly property int metaSize: root._num("applet", "metaSize")
    readonly property int secondarySize: root._num("applet", "secondarySize")
    readonly property int iconGap: root._num("applet", "iconGap")
    readonly property int valueSize: root._num("applet", "valueSize")
    readonly property int unitSize: root._num("applet", "unitSize")
    readonly property int valueGap: root._num("applet", "valueGap")
    readonly property int blockSize: root._num("applet", "blockSize")
    // layout.headline stacked: the big number (main / secondary: the mic), its unit ("%"),
    // the main meter's blocks (the secondary takes blockSize)
    readonly property int headlineSize: root._num("applet", "headlineSize")
    // the calendar's date beside the day (Shippori Mincho, ValueText): this size, never under 16
    readonly property int headlineDateSize: root._num("applet", "headlineDateSize")
    readonly property int headlineSmallSize: root._num("applet", "headlineSmallSize")
    readonly property int headlineUnitSize: root._num("applet", "headlineUnitSize")
    readonly property int headlineBlockSize: root._num("applet", "headlineBlockSize")
    readonly property int markSize: root._num("applet", "markSize")
    readonly property int markGap: root._num("applet", "markGap")
    // layout.connection headline: the current connection's name (Wi-Fi, Bluetooth) at
    // connectionSize, connectionSmallSize from connectionLongName letters on; its line is
    // connectionHeight tall; the Disconnect / Forget buttons connectionButtonGap apart
    readonly property int connectionSize: root._num("applet", "connectionSize")
    readonly property int connectionSmallSize: root._num("applet", "connectionSmallSize")
    readonly property int connectionLongName: root._num("applet", "connectionLongName")
    readonly property int connectionHeight: root._num("applet", "connectionHeight")
    readonly property int connectionButtonGap: root._num("applet", "connectionButtonGap")
    // the red glow of the "active" square (blur px, opacity) and of a switch's red knob; 0: none
    readonly property int markGlow: root._num("applet", "markGlow")
    readonly property real markGlowOpacity: root._num("applet", "markGlowOpacity")
    readonly property int switchGlow: root._num("applet", "switchGlow")
    readonly property real switchGlowOpacity: root._num("applet", "switchGlowOpacity")
    readonly property int cellSize: root._num("applet", "cellSize")
    readonly property int actionSize: root._num("applet", "actionSize")
    readonly property int linkSize: root._num("applet", "linkSize")
    readonly property int switchWidth: root._num("applet", "switchWidth")
    readonly property int switchHeight: root._num("applet", "switchHeight")
    readonly property int switchSmallWidth: root._num("applet", "switchSmallWidth")
    readonly property int switchSmallHeight: root._num("applet", "switchSmallHeight")
    readonly property int columnWidth: root._num("applet", "columnWidth")
    readonly property int headerGap: root._num("applet", "headerGap")
    readonly property int closeSize: root._num("applet", "closeSize")
    readonly property int dayHeight: root._num("applet", "dayHeight")
    readonly property int listMax: root._num("applet", "listMax")
    readonly property int dotSize: root._num("applet", "dotSize")
    // ms between reads of `nagi wifi list` / `nagi bluetooth devices` while a panel is open;
    // seconds of one Bluetooth scan; ms of one turn of the "searching…" icon
    readonly property int poll: root._num("applet", "poll")
    readonly property int scan: root._num("applet", "scan")
    readonly property int spin: root._num("applet", "spin")
  }

  // the top bar (35b): gap between applets, icon ↔ number, inset at both ends
  readonly property QtObject bar: QtObject {
    readonly property int gap: root._num("bar", "gap")
    readonly property int iconGap: root._num("bar", "iconGap")
    readonly property int edge: root._num("bar", "edge")
  }

  // Arrangement of the common pieces (tokens.md, "Layout tokens"): the theme picks a
  // layout, never content, order or actions. A value the pieces don't draw yet (connection
  // headline: 44c) is read as today's, with one warning in the log.
  //   headline    inline | stacked     VolumeRow: the number beside the meter | big, above it
  //   meter       fixed | full         BlockMeter: fixed block count | the panel's width
  //   divider     space | line         Divider (horizontal): a gap | a rule edge to edge
  //   connection  row | headline       the current network / device: a list item | a headline
  //   focus       marker | square      the current / focused item: PanelItem's marker | a square
  readonly property QtObject layout: QtObject {
    readonly property string headline: root._layout("headline", ["inline", "stacked"], ["inline", "stacked"])
    readonly property string meter: root._layout("meter", ["fixed", "full"], ["fixed", "full"])
    readonly property string divider: root._layout("divider", ["space", "line"], ["space", "line"])
    readonly property string connection: root._layout("connection", ["row", "headline"], ["row", "headline"])
    readonly property string focus: root._layout("focus", ["marker", "square"], ["marker", "square"])
    // 44d: the toasts and the OSD, the dialogs, the lock screen
    readonly property string feedback: root._layout("feedback", ["plain", "akane"], ["plain", "akane"])
    readonly property string dialog: root._layout("dialog", ["plain", "akane"], ["plain", "akane"])
    readonly property string lock: root._layout("lock", ["plain", "akane"], ["plain", "akane"])
    readonly property string switcher: root._layout("switcher", ["plain", "akane"], ["plain", "akane"])
    readonly property string dock: root._layout("dock", ["plain", "akane"], ["plain", "akane"])
    readonly property string capture: root._layout("capture", ["plain", "akane"], ["plain", "akane"])
    readonly property string greeter: root._layout("greeter", ["plain", "akane"], ["plain", "akane"])
    readonly property string launcher: root._layout("launcher", ["plain", "akane"], ["plain", "akane"])
  }

  property var _layoutWarned: ({})

  // the value of layout.<key> that the pieces draw: `valid` are the names the theme format
  // knows, `drawn` the ones drawn now (the first is today's). Missing → today's, silently.
  function _layout(key, valid, drawn) {
    const g = json.layout
    const v = g && typeof g[key] === "string" ? g[key] : drawn[0]
    if (drawn.indexOf(v) >= 0) return v
    const seen = root._layoutWarned
    const why = valid.indexOf(v) >= 0 ? "is not drawn yet" : "is not one of " + valid.join(" | ")
    if (!seen[key + "=" + v]) {
      seen[key + "=" + v] = true
      console.warn("Theme: layout." + key + " \"" + v + "\" " + why + ", using \"" + drawn[0] + "\"")
    }
    return drawn[0]
  }

  // outline buttons in panels (Button): text size.textSmall, no fill
  readonly property QtObject button: QtObject {
    readonly property int height: root._num("button", "height")
    readonly property int paddingX: root._num("button", "paddingX")
    readonly property int border: root._num("button", "border")
    readonly property int gap: root._num("button", "gap")
    // keyboard focus ring: an outline button.focusGap outside the border (dialogs)
    readonly property int focusGap: root._num("button", "focusGap")
  }

  // system dialogs (shell/dialogs): card width, how dark the screen gets behind them,
  // how long a countdown (Shut down, Restart) runs before it acts on its own
  readonly property QtObject dialog: QtObject {
    readonly property int width: root._num("dialog", "width")
    readonly property real scrimOpacity: root._num("dialog", "scrimOpacity")
    readonly property int countdown: root._num("dialog", "countdown")
    // Log out with apps open: the app icons in the list
    readonly property int appIconSize: root._num("dialog", "appIconSize")
    readonly property int paddingX: root._num("dialog", "paddingX")
    readonly property int paddingY: root._num("dialog", "paddingY")
    readonly property int zoneGap: root._num("dialog", "zoneGap")
    readonly property int bodyGap: root._num("dialog", "bodyGap")
    readonly property int buttonsTop: root._num("dialog", "buttonsTop")
    readonly property int titleSize: root._num("dialog", "titleSize")
    readonly property int kanjiSize: root._num("dialog", "kanjiSize")
    readonly property int bodySize: root._num("dialog", "bodySize")
    readonly property int countSize: root._num("dialog", "countSize")
    readonly property int countGap: root._num("dialog", "countGap")
    readonly property int meterSize: root._num("dialog", "meterSize")
    readonly property int buttonHeight: root._num("dialog", "buttonHeight")
    readonly property int buttonPaddingX: root._num("dialog", "buttonPaddingX")
    readonly property int buttonSize: root._num("dialog", "buttonSize")
    readonly property int buttonGap: root._num("dialog", "buttonGap")
    readonly property int appRadius: root._num("dialog", "appRadius")
    readonly property int itemHeight: root._num("dialog", "itemHeight")
  }

  // power menu (`nagi power menu`): one row of tiles (icon over label)
  readonly property QtObject power: QtObject {
    readonly property int tileWidth: root._num("power", "tileWidth")
    readonly property int tileHeight: root._num("power", "tileHeight")
    readonly property int padding: root._num("power", "padding")
    readonly property int gap: root._num("power", "gap")
    readonly property int iconSize: root._num("power", "iconSize")
  }

  // a workspace's label on the bar and the panel: wider ones (custom text) are elided
  readonly property QtObject workspace: QtObject {
    readonly property int labelMaxWidth: root._num("workspace", "labelMaxWidth")
  }

  readonly property QtObject motion: QtObject {
    readonly property bool enabled: json.motion ? json.motion.enabled === true : false
    readonly property int blockMin: root._num("motion", "blockMin")
    readonly property int blockMax: root._num("motion", "blockMax")
    readonly property int blink: root._num("motion", "blink")
    readonly property int osdFade: root._num("motion", "osdFade")
    readonly property int toast: root._num("motion", "toast")
    // the lock screen's "verifying" dots: one more every step
    readonly property int ellipsis: root._num("motion", "ellipsis")
    // the idle dim fading in and out
    readonly property int idleDim: root._num("motion", "idleDim")
    // hover on a dock icon → its tooltip
    readonly property int dockTooltipDelay: root._num("motion", "dockTooltipDelay")
    // autohide (dock.json autohide): pointer on the bottom edge → the dock shows (a pointer
    // passing by doesn't); pointer gone → it hides; the slide (and fade) in and out
    readonly property int dockRevealDelay: root._num("motion", "dockRevealDelay")
    readonly property int dockHideDelay: root._num("motion", "dockHideDelay")
    readonly property int dockSlide: root._num("motion", "dockSlide")
    // magnification (dock.json magnify): the wave growing in as the pointer comes onto the
    // dock and shrinking back when it leaves; how far behind the pointer the wave follows
    // (the time constant of its damping, ms; 0 = exactly on it)
    readonly property int dockMagnify: root._num("motion", "dockMagnify")
    readonly property int dockMagnifyFollow: root._num("motion", "dockMagnifyFollow")
    // a dock item coming into its row (an app opens, a window is minimized) or leaving it:
    // its width grows from 0 (or shrinks to 0) while it fades and scales in (out)
    readonly property int dockItem: root._num("motion", "dockItem")
    // dragging a dock item: the gap opening between the others, and the dragged icon
    // going away when it is dropped to unpin it
    readonly property int dockDrag: root._num("motion", "dockDrag")
    // minimize (dock.json minimizeAnimation fade): how long the window fades out before it is
    // parked. Hyprland draws the fade (its `fade` leaf, set to the same time in
    // default/hypr/looknfeel.lua); the shell waits this long
    readonly property int minimizeFade: root._num("motion", "minimizeFade")
    // alt-tab open this long before it draws: a quick tap just switches (not an animation)
    readonly property int altTabDelay: root._num("motion", "altTabDelay")
    readonly property int layerCloseWait: root._num("motion", "layerCloseWait")
    readonly property int launcherCopied: root._num("motion", "launcherCopied")
    // after a drag that came back: the launcher takes its focus grab again this much later
    readonly property int launcherRegrab: root._num("motion", "launcherRegrab")
    readonly property int launcherUndo: root._num("motion", "launcherUndo")
    readonly property int captureHide: root._num("motion", "captureHide")
    readonly property int captureSettle: root._num("motion", "captureSettle")
  }

  // idle (shell/idle): how dark the dim layer makes the screens (color.scrim)
  readonly property QtObject idle: QtObject {
    readonly property real dimOpacity: root._num("idle", "dimOpacity")
  }

  // the dock (shell/dock): icon size, card padding (sides; top; under the marks), gap
  // between icons of a section, the card's corners and border (color.surfaceAlt), the
  // dividers between sections (color.border; dividerGap each side), gap from the screen's
  // bottom edge, the autohide reveal strip, icon → mark gap, the focus line, the open dashes.
  // Tooltip (a chip tooltipGap above the card), right-click menu (rows, groups, the red
  // mark of the selected row), badge (stamp square on the icon's top-right corner,
  // badgeOffset out of it)
  readonly property QtObject dock: QtObject {
    readonly property int iconSize: root._num("dock", "iconSize")
    readonly property int paddingX: root._num("dock", "paddingX")
    readonly property int paddingTop: root._num("dock", "paddingTop")
    readonly property int paddingBottom: root._num("dock", "paddingBottom")
    readonly property int gap: root._num("dock", "gap")
    readonly property int radius: root._num("dock", "radius")
    readonly property int border: root._num("dock", "border")
    readonly property int dividerWidth: root._num("dock", "dividerWidth")
    readonly property int dividerHeight: root._num("dock", "dividerHeight")
    readonly property int dividerGap: root._num("dock", "dividerGap")
    readonly property int revealHeight: root._num("dock", "revealHeight")
    readonly property int marginBottom: root._num("dock", "marginBottom")
    readonly property int indicatorGap: root._num("dock", "indicatorGap")
    readonly property int focusWidth: root._num("dock", "focusWidth")
    readonly property int focusHeight: root._num("dock", "focusHeight")
    // 44e: the focus line's red glow (Akane), its opacity; 0: none
    readonly property int focusGlow: root._num("dock", "focusGlow")
    readonly property real focusGlowOpacity: root._num("dock", "focusGlowOpacity")
    readonly property int dashWidth: root._num("dock", "dashWidth")
    readonly property int dashHeight: root._num("dock", "dashHeight")
    readonly property int dashGap: root._num("dock", "dashGap")
    readonly property int tooltipGap: root._num("dock", "tooltipGap")
    readonly property int tooltipHeight: root._num("dock", "tooltipHeight")
    readonly property int tooltipPaddingX: root._num("dock", "tooltipPaddingX")
    readonly property int menuWidth: root._num("dock", "menuWidth")
    readonly property int menuPaddingX: root._num("dock", "menuPaddingX")
    readonly property int menuPaddingY: root._num("dock", "menuPaddingY")
    readonly property int menuItemHeight: root._num("dock", "menuItemHeight")
    readonly property int menuGroupGap: root._num("dock", "menuGroupGap")
    readonly property int menuMarkSize: root._num("dock", "menuMarkSize")
    readonly property int badgeSize: root._num("dock", "badgeSize")
    readonly property int badgeTextSize: root._num("dock", "badgeTextSize")
    readonly property int badgeOffset: root._num("dock", "badgeOffset")
    // folder popover: columns × grid cell (+ padding) wide, icons in the grid and the
    // list, list rows, padding, height before it scrolls
    readonly property int folderColumns: root._num("dock", "folderColumns")
    readonly property int folderGridSize: root._num("dock", "folderGridSize")
    readonly property int folderGridIconSize: root._num("dock", "folderGridIconSize")
    readonly property int folderListIconSize: root._num("dock", "folderListIconSize")
    readonly property int folderRowHeight: root._num("dock", "folderRowHeight")
    readonly property int folderPadding: root._num("dock", "folderPadding")
    readonly property int folderMaxHeight: root._num("dock", "folderMaxHeight")
    // minimized window tile (the window's frame, centred on the icon row; a border in
    // color.surfaceAlt, color.bg inside) and the app icon in its bottom-right corner
    readonly property int thumbWidth: root._num("dock", "thumbWidth")
    readonly property int thumbHeight: root._num("dock", "thumbHeight")
    readonly property int thumbBorder: root._num("dock", "thumbBorder")
    readonly property int thumbRadius: root._num("dock", "thumbRadius")
    readonly property int thumbIconSize: root._num("dock", "thumbIconSize")
    // how far the icon sticks out of the tile's bottom-right corner (0 = flush)
    readonly property int thumbIconOffset: root._num("dock", "thumbIconOffset")
    // the tooltip's widest (a long window title, on a minimized tile, elides past it)
    readonly property int tooltipMaxWidth: root._num("dock", "tooltipMaxWidth")
    // the corners of the dock's popups (tooltip, menu, folder popover)
    readonly property int popupRadius: root._num("dock", "popupRadius")
    // magnification (dock.json magnify): how big the item under the pointer gets (its default;
    // dock.json magnifyScale overrides it) and how far from the pointer (logical px, from the
    // items' resting centres) its neighbours still grow
    readonly property real magnifyScale: root._num("dock", "magnifyScale")
    readonly property int magnifyRange: root._num("dock", "magnifyRange")
    // too many items: the card stays marginSide from the screen's sides; the icons shrink
    // down to minIconSize, then the rest goes into the "⋯" item (three squares)
    readonly property int marginSide: root._num("dock", "marginSide")
    readonly property int minIconSize: root._num("dock", "minIconSize")
    readonly property int overflowDot: root._num("dock", "overflowDot")
    readonly property int overflowDotGap: root._num("dock", "overflowDotGap")
    // dragging: this far above the card (or past its sides) is out of the dock
    readonly property int dragOut: root._num("dock", "dragOut")
    readonly property real dragOutOpacity: root._num("dock", "dragOutOpacity")
  }

  // thin line round the shell's surfaces (applet panels, menus, dialogs, toasts, OSD), in
  // color.border, when Settings appearance.surfaceBorders is on (components/SurfaceBorder)
  readonly property QtObject border: QtObject {
    readonly property int surface: root._num("border", "surface")
  }

  // on-screen display (shell/osd): card size, gap above the dock (or the bottom edge), padding,
  // the number's size (font.display), the on/off square and its outline, time shown, Caps Lock LED poll
  readonly property QtObject osd: QtObject {
    readonly property int width: root._num("osd", "width")
    readonly property int height: root._num("osd", "height")
    readonly property int marginBottom: root._num("osd", "marginBottom")
    readonly property int padding: root._num("osd", "padding")
    readonly property int valueSize: root._num("osd", "valueSize")
    readonly property int markSize: root._num("osd", "markSize")
    readonly property int markBorder: root._num("osd", "markBorder")
    readonly property int timeout: root._num("osd", "timeout")
    readonly property int capsPoll: root._num("osd", "capsPoll")
    readonly property int groupDelay: root._num("osd", "groupDelay")
    readonly property int groupWindow: root._num("osd", "groupWindow")
    readonly property int frameIcon: root._num("osd", "frameIcon")
    readonly property int labelSize: root._num("osd", "labelSize")
    readonly property int subSize: root._num("osd", "subSize")
    readonly property int titleSize: root._num("osd", "titleSize")
    readonly property int meterMin: root._num("osd", "meterMin")
    readonly property int rowGap: root._num("osd", "rowGap")
  }

  // notification toasts (shell/notifications): card width, gap under the bar / from the right
  // edge / between cards, padding, row gap, app icon, title, body lines, close icon, time bar,
  // "stays until dismissed" mark, the "+N" row, how many show at once, default timeout,
  // the bell glyph in an icon square with no icon. The bell's panel (applets/notifications):
  // its width, the list's icon square and bell glyph, body lines, and the list's height
  // before it scrolls
  readonly property QtObject notification: QtObject {
    readonly property int width: root._num("notification", "width")
    readonly property int gap: root._num("notification", "gap")
    readonly property int padding: root._num("notification", "padding")
    readonly property int rowGap: root._num("notification", "rowGap")
    readonly property int iconSize: root._num("notification", "iconSize")
    readonly property int iconGap: root._num("notification", "iconGap")
    readonly property int titleSize: root._num("notification", "titleSize")
    readonly property int bodyLines: root._num("notification", "bodyLines")
    readonly property int closeSize: root._num("notification", "closeSize")
    readonly property int progressHeight: root._num("notification", "progressHeight")
    readonly property int markSize: root._num("notification", "markSize")
    readonly property int moreHeight: root._num("notification", "moreHeight")
    readonly property int maxVisible: root._num("notification", "maxVisible")
    readonly property int timeout: root._num("notification", "timeout")
    readonly property int iconGlyph: root._num("notification", "iconGlyph")
    readonly property int panelWidth: root._num("notification", "panelWidth")
    readonly property int previewHeight: root._num("notification", "previewHeight")
    readonly property int listIconSize: root._num("notification", "listIconSize")
    readonly property int listIconGlyph: root._num("notification", "listIconGlyph")
    readonly property int listBodyLines: root._num("notification", "listBodyLines")
    readonly property int listMaxHeight: root._num("notification", "listMaxHeight")
    readonly property int iconRadius: root._num("notification", "iconRadius")
    readonly property int bodySize: root._num("notification", "bodySize")
    readonly property int metaSize: root._num("notification", "metaSize")
    readonly property int actionSize: root._num("notification", "actionSize")
    readonly property int actionGap: root._num("notification", "actionGap")
    readonly property int halo: root._num("notification", "halo")
    readonly property int glow: root._num("notification", "glow")
    readonly property real glowOpacity: root._num("notification", "glowOpacity")
    readonly property real ringOpacity: root._num("notification", "ringOpacity")
  }

  // lock screen (shell/lock): the clock group's left inset and its centre's offset from the
  // screen's centre, the big time and the date (font.display / font.text), the gaps
  // between time, date, user row and field, the password field (no card: a border), its
  // dots and cursor, the key box of "↵ unlock", the corners' margin, the 凪 at the bottom
  // left, and how often a lockout is re-checked (ms)
  readonly property QtObject lock: QtObject {
    readonly property int marginX: root._num("lock", "marginX")
    readonly property int offsetY: root._num("lock", "offsetY")
    // a name of Nagi's wallpapers (default/wallpapers/lock/<name>) drawn behind the lock screen; "": none
    readonly property string wallpaper: root._str("lock", "wallpaper")
    readonly property int timeSize: root._num("lock", "timeSize")
    readonly property int dateSize: root._num("lock", "dateSize")
    readonly property int dateGap: root._num("lock", "dateGap")
    readonly property int userGap: root._num("lock", "userGap")
    readonly property int fieldGap: root._num("lock", "fieldGap")
    readonly property int fieldWidth: root._num("lock", "fieldWidth")
    readonly property int fieldHeight: root._num("lock", "fieldHeight")
    readonly property int fieldBorder: root._num("lock", "fieldBorder")
    readonly property int fieldPadding: root._num("lock", "fieldPadding")
    readonly property int dotSize: root._num("lock", "dotSize")
    readonly property int dotGap: root._num("lock", "dotGap")
    readonly property int cursorWidth: root._num("lock", "cursorWidth")
    readonly property int cursorHeight: root._num("lock", "cursorHeight")
    readonly property int cursorGap: root._num("lock", "cursorGap")
    readonly property int keySize: root._num("lock", "keySize")
    readonly property int keyBorder: root._num("lock", "keyBorder")
    readonly property int cornerMargin: root._num("lock", "cornerMargin")
    readonly property int markSize: root._num("lock", "markSize")
    readonly property int retryPoll: root._num("lock", "retryPoll")
    // a PAM check that takes longer is cancelled ("Couldn't verify. Try again.")
    readonly property int verifyTimeout: root._num("lock", "verifyTimeout")
    readonly property int userSize: root._num("lock", "userSize")
    readonly property int hintSize: root._num("lock", "hintSize")
    readonly property real fieldFill: root._num("lock", "fieldFill")
    readonly property real timeStop: root._num("lock", "timeStop")
    readonly property real timeSpacing: root._num("lock", "timeSpacing")
    readonly property int statusSize: root._num("lock", "statusSize")
    readonly property int statusGap: root._num("lock", "statusGap")
    readonly property int statusIcon: root._num("lock", "statusIcon")
    readonly property int statusBottom: root._num("lock", "statusBottom")
    readonly property int markTop: root._num("lock", "markTop")
    readonly property int markRight: root._num("lock", "markRight")
  }

  // the launcher (shell/launcher): its action panel; layout.launcher akane: an icon's
    // tile and a key cap (vertical gradients, top → bottom) and their light top edge
    readonly property color raised: root._color("raised")
    readonly property color tileTop: root._color("tileTop")
    readonly property color tileBottom: root._color("tileBottom")
    readonly property color keyTop: root._color("keyTop")
    readonly property color keyBottom: root._color("keyBottom")
    readonly property color sheen: root._color("sheen")
    readonly property color warning: root._color("warning")
    readonly property color charging: root._color("charging")
    // behind system dialogs and the power menu, at dialog.scrimOpacity
    readonly property color scrim: root._color("scrim")
  }

  // Family names come from the FontLoaders (the name Qt actually registered),
  // not from the JSON. The JSON name is only used to check that they match.
  readonly property QtObject font: QtObject {
    readonly property string display: root._family(displayMedium, displayBold, "display")
    readonly property int displayWeight: root._num("font", "displayWeight")
    readonly property int displayBoldWeight: root._num("font", "displayBoldWeight")
    readonly property string text: root._family(textRegular, textMedium, "text")
    readonly property int textWeight: root._num("font", "textWeight")
    readonly property int textMediumWeight: root._num("font", "textMediumWeight")
    readonly property string mono: root._family(monoRegular, monoRegular, "mono")
    // small mono text (the menu's commands, section labels, key caps)
    readonly property string monoSmall: root._family(smallMono, smallMono, "monoSmall")
    // font.renderType "native" → Text.NativeRendering, "qt" → Text.QtRendering
    readonly property int renderType: root._renderType()
  }

  // Unknown or missing value → native (crisp greyscale glyphs at scale 1.5).
  function _renderType() {
    const v = root._str("font", "renderType")
    if (v === "qt") return Text.QtRendering
    if (v !== "native" && root.ok) console.warn("Theme: font.renderType \"" + v + "\" is not \"native\" or \"qt\", using native")
    return Text.NativeRendering
  }

  readonly property QtObject size: QtObject {
    readonly property int bar: root._num("size", "bar")
    readonly property int barBorder: root._num("size", "barBorder")
    readonly property int text: root._num("size", "text")
    readonly property int textSmall: root._num("size", "textSmall")
    readonly property int icon: root._num("size", "icon")
    readonly property real iconStroke: root._num("size", "iconStroke")
    // the Nagi symbol (components/NagiSymbol): the bar, About
    readonly property int symbol: root._num("size", "symbol")
    readonly property int dot: root._num("size", "dot")
    readonly property int monoTarget: root._num("size", "monoTarget")
    readonly property int monoSmall: root._num("size", "monoSmall")
    readonly property int chip: root._num("size", "chip")
    readonly property int dividerWidth: root._num("size", "dividerWidth")
    readonly property int dividerHeight: root._num("size", "dividerHeight")
  }

  readonly property QtObject radius: QtObject {
    readonly property int chip: root._num("radius", "chip")
    readonly property int panel: root._num("radius", "panel")
  }

  readonly property QtObject space: QtObject {
    readonly property int xs: root._num("space", "xs")
    readonly property int sm: root._num("space", "sm")
    readonly property int md: root._num("space", "md")
    readonly property int lg: root._num("space", "lg")
    readonly property int xl: root._num("space", "xl")
  }

  // popup panels under the bar (host + PanelBody)
  readonly property QtObject panel: QtObject {
    readonly property int width: root._num("panel", "width")
    readonly property int padding: root._num("panel", "padding")
    readonly property int gap: root._num("panel", "gap")
    readonly property int itemHeight: root._num("panel", "itemHeight")
    readonly property int switchWidth: root._num("panel", "switchWidth")
    readonly property int switchHeight: root._num("panel", "switchHeight")
    readonly property int switchSmallWidth: root._num("panel", "switchSmallWidth")
    readonly property int switchSmallHeight: root._num("panel", "switchSmallHeight")
    readonly property int kanjiSize: root._num("panel", "kanjiSize")
    readonly property int valueSize: root._num("panel", "valueSize")
    readonly property int unitSize: root._num("panel", "unitSize")
    readonly property int dateSize: root._num("panel", "dateSize")
    readonly property int menuItemHeight: root._num("panel", "menuItemHeight")
    readonly property int stampSize: root._num("panel", "stampSize")
  }

  // applet panels (35b): one grammar for all (AppletPanel → PanelBody's applet mode):
  // header / body in labelled sections / footer, zoneGap apart (tokens.md)
  readonly property QtObject applet: QtObject {
    readonly property int width: root._num("applet", "width")
    readonly property int paddingTop: root._num("applet", "paddingTop")
    readonly property int paddingX: root._num("applet", "paddingX")
    readonly property int paddingBottom: root._num("applet", "paddingBottom")
    readonly property int zoneGap: root._num("applet", "zoneGap")
    readonly property int titleSize: root._num("applet", "titleSize")
    readonly property int kanjiSize: root._num("applet", "kanjiSize")
    readonly property int labelSize: root._num("applet", "labelSize")
    readonly property int itemGap: root._num("applet", "itemGap")
    readonly property int sectionGap: root._num("applet", "sectionGap")
    readonly property int itemSize: root._num("applet", "itemSize")
    readonly property int metaSize: root._num("applet", "metaSize")
    readonly property int secondarySize: root._num("applet", "secondarySize")
    readonly property int iconGap: root._num("applet", "iconGap")
    readonly property int valueSize: root._num("applet", "valueSize")
    readonly property int unitSize: root._num("applet", "unitSize")
    readonly property int valueGap: root._num("applet", "valueGap")
    readonly property int blockSize: root._num("applet", "blockSize")
    // layout.headline stacked: the big number (main / secondary: the mic), its unit ("%"),
    // the main meter's blocks (the secondary takes blockSize)
    readonly property int headlineSize: root._num("applet", "headlineSize")
    // the calendar's date beside the day (Shippori Mincho, ValueText): this size, never under 16
    readonly property int headlineDateSize: root._num("applet", "headlineDateSize")
    readonly property int headlineSmallSize: root._num("applet", "headlineSmallSize")
    readonly property int headlineUnitSize: root._num("applet", "headlineUnitSize")
    readonly property int headlineBlockSize: root._num("applet", "headlineBlockSize")
    readonly property int markSize: root._num("applet", "markSize")
    readonly property int markGap: root._num("applet", "markGap")
    // layout.connection headline: the current connection's name (Wi-Fi, Bluetooth) at
    // connectionSize, connectionSmallSize from connectionLongName letters on; its line is
    // connectionHeight tall; the Disconnect / Forget buttons connectionButtonGap apart
    readonly property int connectionSize: root._num("applet", "connectionSize")
    readonly property int connectionSmallSize: root._num("applet", "connectionSmallSize")
    readonly property int connectionLongName: root._num("applet", "connectionLongName")
    readonly property int connectionHeight: root._num("applet", "connectionHeight")
    readonly property int connectionButtonGap: root._num("applet", "connectionButtonGap")
    // the red glow of the "active" square (blur px, opacity) and of a switch's red knob; 0: none
    readonly property int markGlow: root._num("applet", "markGlow")
    readonly property real markGlowOpacity: root._num("applet", "markGlowOpacity")
    readonly property int switchGlow: root._num("applet", "switchGlow")
    readonly property real switchGlowOpacity: root._num("applet", "switchGlowOpacity")
    readonly property int cellSize: root._num("applet", "cellSize")
    readonly property int actionSize: root._num("applet", "actionSize")
    readonly property int linkSize: root._num("applet", "linkSize")
    readonly property int switchWidth: root._num("applet", "switchWidth")
    readonly property int switchHeight: root._num("applet", "switchHeight")
    readonly property int switchSmallWidth: root._num("applet", "switchSmallWidth")
    readonly property int switchSmallHeight: root._num("applet", "switchSmallHeight")
    readonly property int columnWidth: root._num("applet", "columnWidth")
    readonly property int headerGap: root._num("applet", "headerGap")
    readonly property int closeSize: root._num("applet", "closeSize")
    readonly property int dayHeight: root._num("applet", "dayHeight")
    readonly property int listMax: root._num("applet", "listMax")
    readonly property int dotSize: root._num("applet", "dotSize")
    // ms between reads of `nagi wifi list` / `nagi bluetooth devices` while a panel is open;
    // seconds of one Bluetooth scan; ms of one turn of the "searching…" icon
    readonly property int poll: root._num("applet", "poll")
    readonly property int scan: root._num("applet", "scan")
    readonly property int spin: root._num("applet", "spin")
  }

  // the top bar (35b): gap between applets, icon ↔ number, inset at both ends
  readonly property QtObject bar: QtObject {
    readonly property int gap: root._num("bar", "gap")
    readonly property int iconGap: root._num("bar", "iconGap")
    readonly property int edge: root._num("bar", "edge")
  }

  // Arrangement of the common pieces (tokens.md, "Layout tokens"): the theme picks a
  // layout, never content, order or actions. A value the pieces don't draw yet (connection
  // headline: 44c) is read as today's, with one warning in the log.
  //   headline    inline | stacked     VolumeRow: the number beside the meter | big, above it
  //   meter       fixed | full         BlockMeter: fixed block count | the panel's width
  //   divider     space | line         Divider (horizontal): a gap | a rule edge to edge
  //   connection  row | headline       the current network / device: a list item | a headline
  //   focus       marker | square      the current / focused item: PanelItem's marker | a square
  readonly property QtObject layout: QtObject {
    readonly property string headline: root._layout("headline", ["inline", "stacked"], ["inline", "stacked"])
    readonly property string meter: root._layout("meter", ["fixed", "full"], ["fixed", "full"])
    readonly property string divider: root._layout("divider", ["space", "line"], ["space", "line"])
    readonly property string connection: root._layout("connection", ["row", "headline"], ["row", "headline"])
    readonly property string focus: root._layout("focus", ["marker", "square"], ["marker", "square"])
    // 44d: the toasts and the OSD, the dialogs, the lock screen
    readonly property string feedback: root._layout("feedback", ["plain", "akane"], ["plain", "akane"])
    readonly property string dialog: root._layout("dialog", ["plain", "akane"], ["plain", "akane"])
    readonly property string lock: root._layout("lock", ["plain", "akane"], ["plain", "akane"])
    readonly property string switcher: root._layout("switcher", ["plain", "akane"], ["plain", "akane"])
    readonly property string dock: root._layout("dock", ["plain", "akane"], ["plain", "akane"])
    readonly property string capture: root._layout("capture", ["plain", "akane"], ["plain", "akane"])
    readonly property string greeter: root._layout("greeter", ["plain", "akane"], ["plain", "akane"])
    readonly property string launcher: root._layout("launcher", ["plain", "akane"], ["plain", "akane"])
  }

  property var _layoutWarned: ({})

  // the value of layout.<key> that the pieces draw: `valid` are the names the theme format
  // knows, `drawn` the ones drawn now (the first is today's). Missing → today's, silently.
  function _layout(key, valid, drawn) {
    const g = json.layout
    const v = g && typeof g[key] === "string" ? g[key] : drawn[0]
    if (drawn.indexOf(v) >= 0) return v
    const seen = root._layoutWarned
    const why = valid.indexOf(v) >= 0 ? "is not drawn yet" : "is not one of " + valid.join(" | ")
    if (!seen[key + "=" + v]) {
      seen[key + "=" + v] = true
      console.warn("Theme: layout." + key + " \"" + v + "\" " + why + ", using \"" + drawn[0] + "\"")
    }
    return drawn[0]
  }

  // outline buttons in panels (Button): text size.textSmall, no fill
  readonly property QtObject button: QtObject {
    readonly property int height: root._num("button", "height")
    readonly property int paddingX: root._num("button", "paddingX")
    readonly property int border: root._num("button", "border")
    readonly property int gap: root._num("button", "gap")
    // keyboard focus ring: an outline button.focusGap outside the border (dialogs)
    readonly property int focusGap: root._num("button", "focusGap")
  }

  // system dialogs (shell/dialogs): card width, how dark the screen gets behind them,
  // how long a countdown (Shut down, Restart) runs before it acts on its own
  readonly property QtObject dialog: QtObject {
    readonly property int width: root._num("dialog", "width")
    readonly property real scrimOpacity: root._num("dialog", "scrimOpacity")
    readonly property int countdown: root._num("dialog", "countdown")
    // Log out with apps open: the app icons in the list
    readonly property int appIconSize: root._num("dialog", "appIconSize")
    readonly property int paddingX: root._num("dialog", "paddingX")
    readonly property int paddingY: root._num("dialog", "paddingY")
    readonly property int zoneGap: root._num("dialog", "zoneGap")
    readonly property int bodyGap: root._num("dialog", "bodyGap")
    readonly property int buttonsTop: root._num("dialog", "buttonsTop")
    readonly property int titleSize: root._num("dialog", "titleSize")
    readonly property int kanjiSize: root._num("dialog", "kanjiSize")
    readonly property int bodySize: root._num("dialog", "bodySize")
    readonly property int countSize: root._num("dialog", "countSize")
    readonly property int countGap: root._num("dialog", "countGap")
    readonly property int meterSize: root._num("dialog", "meterSize")
    readonly property int buttonHeight: root._num("dialog", "buttonHeight")
    readonly property int buttonPaddingX: root._num("dialog", "buttonPaddingX")
    readonly property int buttonSize: root._num("dialog", "buttonSize")
    readonly property int buttonGap: root._num("dialog", "buttonGap")
    readonly property int appRadius: root._num("dialog", "appRadius")
    readonly property int itemHeight: root._num("dialog", "itemHeight")
  }

  // power menu (`nagi power menu`): one row of tiles (icon over label)
  readonly property QtObject power: QtObject {
    readonly property int tileWidth: root._num("power", "tileWidth")
    readonly property int tileHeight: root._num("power", "tileHeight")
    readonly property int padding: root._num("power", "padding")
    readonly property int gap: root._num("power", "gap")
    readonly property int iconSize: root._num("power", "iconSize")
  }

  // a workspace's label on the bar and the panel: wider ones (custom text) are elided
  readonly property QtObject workspace: QtObject {
    readonly property int labelMaxWidth: root._num("workspace", "labelMaxWidth")
  }

  readonly property QtObject motion: QtObject {
    readonly property bool enabled: json.motion ? json.motion.enabled === true : false
    readonly property int blockMin: root._num("motion", "blockMin")
    readonly property int blockMax: root._num("motion", "blockMax")
    readonly property int blink: root._num("motion", "blink")
    readonly property int osdFade: root._num("motion", "osdFade")
    readonly property int toast: root._num("motion", "toast")
    // the lock screen's "verifying" dots: one more every step
    readonly property int ellipsis: root._num("motion", "ellipsis")
    // the idle dim fading in and out
    readonly property int idleDim: root._num("motion", "idleDim")
    // hover on a dock icon → its tooltip
    readonly property int dockTooltipDelay: root._num("motion", "dockTooltipDelay")
    // autohide (dock.json autohide): pointer on the bottom edge → the dock shows (a pointer
    // passing by doesn't); pointer gone → it hides; the slide (and fade) in and out
    readonly property int dockRevealDelay: root._num("motion", "dockRevealDelay")
    readonly property int dockHideDelay: root._num("motion", "dockHideDelay")
    readonly property int dockSlide: root._num("motion", "dockSlide")
    // magnification (dock.json magnify): the wave growing in as the pointer comes onto the
    // dock and shrinking back when it leaves; how far behind the pointer the wave follows
    // (the time constant of its damping, ms; 0 = exactly on it)
    readonly property int dockMagnify: root._num("motion", "dockMagnify")
    readonly property int dockMagnifyFollow: root._num("motion", "dockMagnifyFollow")
    // a dock item coming into its row (an app opens, a window is minimized) or leaving it:
    // its width grows from 0 (or shrinks to 0) while it fades and scales in (out)
    readonly property int dockItem: root._num("motion", "dockItem")
    // dragging a dock item: the gap opening between the others, and the dragged icon
    // going away when it is dropped to unpin it
    readonly property int dockDrag: root._num("motion", "dockDrag")
    // minimize (dock.json minimizeAnimation fade): how long the window fades out before it is
    // parked. Hyprland draws the fade (its `fade` leaf, set to the same time in
    // default/hypr/looknfeel.lua); the shell waits this long
    readonly property int minimizeFade: root._num("motion", "minimizeFade")
    // alt-tab open this long before it draws: a quick tap just switches (not an animation)
    readonly property int altTabDelay: root._num("motion", "altTabDelay")
    readonly property int layerCloseWait: root._num("motion", "layerCloseWait")
    readonly property int launcherCopied: root._num("motion", "launcherCopied")
    // after a drag that came back: the launcher takes its focus grab again this much later
    readonly property int launcherRegrab: root._num("motion", "launcherRegrab")
    readonly property int launcherUndo: root._num("motion", "launcherUndo")
    readonly property int captureHide: root._num("motion", "captureHide")
    readonly property int captureSettle: root._num("motion", "captureSettle")
  }

  // idle (shell/idle): how dark the dim layer makes the screens (color.scrim)
  readonly property QtObject idle: QtObject {
    readonly property real dimOpacity: root._num("idle", "dimOpacity")
  }

  // the dock (shell/dock): icon size, card padding (sides; top; under the marks), gap
  // between icons of a section, the card's corners and border (color.surfaceAlt), the
  // dividers between sections (color.border; dividerGap each side), gap from the screen's
  // bottom edge, the autohide reveal strip, icon → mark gap, the focus line, the open dashes.
  // Tooltip (a chip tooltipGap above the card), right-click menu (rows, groups, the red
  // mark of the selected row), badge (stamp square on the icon's top-right corner,
  // badgeOffset out of it)
  readonly property QtObject dock: QtObject {
    readonly property int iconSize: root._num("dock", "iconSize")
    readonly property int paddingX: root._num("dock", "paddingX")
    readonly property int paddingTop: root._num("dock", "paddingTop")
    readonly property int paddingBottom: root._num("dock", "paddingBottom")
    readonly property int gap: root._num("dock", "gap")
    readonly property int radius: root._num("dock", "radius")
    readonly property int border: root._num("dock", "border")
    readonly property int dividerWidth: root._num("dock", "dividerWidth")
    readonly property int dividerHeight: root._num("dock", "dividerHeight")
    readonly property int dividerGap: root._num("dock", "dividerGap")
    readonly property int revealHeight: root._num("dock", "revealHeight")
    readonly property int marginBottom: root._num("dock", "marginBottom")
    readonly property int indicatorGap: root._num("dock", "indicatorGap")
    readonly property int focusWidth: root._num("dock", "focusWidth")
    readonly property int focusHeight: root._num("dock", "focusHeight")
    // 44e: the focus line's red glow (Akane), its opacity; 0: none
    readonly property int focusGlow: root._num("dock", "focusGlow")
    readonly property real focusGlowOpacity: root._num("dock", "focusGlowOpacity")
    readonly property int dashWidth: root._num("dock", "dashWidth")
    readonly property int dashHeight: root._num("dock", "dashHeight")
    readonly property int dashGap: root._num("dock", "dashGap")
    readonly property int tooltipGap: root._num("dock", "tooltipGap")
    readonly property int tooltipHeight: root._num("dock", "tooltipHeight")
    readonly property int tooltipPaddingX: root._num("dock", "tooltipPaddingX")
    readonly property int menuWidth: root._num("dock", "menuWidth")
    readonly property int menuPaddingX: root._num("dock", "menuPaddingX")
    readonly property int menuPaddingY: root._num("dock", "menuPaddingY")
    readonly property int menuItemHeight: root._num("dock", "menuItemHeight")
    readonly property int menuGroupGap: root._num("dock", "menuGroupGap")
    readonly property int menuMarkSize: root._num("dock", "menuMarkSize")
    readonly property int badgeSize: root._num("dock", "badgeSize")
    readonly property int badgeTextSize: root._num("dock", "badgeTextSize")
    readonly property int badgeOffset: root._num("dock", "badgeOffset")
    // folder popover: columns × grid cell (+ padding) wide, icons in the grid and the
    // list, list rows, padding, height before it scrolls
    readonly property int folderColumns: root._num("dock", "folderColumns")
    readonly property int folderGridSize: root._num("dock", "folderGridSize")
    readonly property int folderGridIconSize: root._num("dock", "folderGridIconSize")
    readonly property int folderListIconSize: root._num("dock", "folderListIconSize")
    readonly property int folderRowHeight: root._num("dock", "folderRowHeight")
    readonly property int folderPadding: root._num("dock", "folderPadding")
    readonly property int folderMaxHeight: root._num("dock", "folderMaxHeight")
    // minimized window tile (the window's frame, centred on the icon row; a border in
    // color.surfaceAlt, color.bg inside) and the app icon in its bottom-right corner
    readonly property int thumbWidth: root._num("dock", "thumbWidth")
    readonly property int thumbHeight: root._num("dock", "thumbHeight")
    readonly property int thumbBorder: root._num("dock", "thumbBorder")
    readonly property int thumbRadius: root._num("dock", "thumbRadius")
    readonly property int thumbIconSize: root._num("dock", "thumbIconSize")
    // how far the icon sticks out of the tile's bottom-right corner (0 = flush)
    readonly property int thumbIconOffset: root._num("dock", "thumbIconOffset")
    // the tooltip's widest (a long window title, on a minimized tile, elides past it)
    readonly property int tooltipMaxWidth: root._num("dock", "tooltipMaxWidth")
    // the corners of the dock's popups (tooltip, menu, folder popover)
    readonly property int popupRadius: root._num("dock", "popupRadius")
    // magnification (dock.json magnify): how big the item under the pointer gets (its default;
    // dock.json magnifyScale overrides it) and how far from the pointer (logical px, from the
    // items' resting centres) its neighbours still grow
    readonly property real magnifyScale: root._num("dock", "magnifyScale")
    readonly property int magnifyRange: root._num("dock", "magnifyRange")
    // too many items: the card stays marginSide from the screen's sides; the icons shrink
    // down to minIconSize, then the rest goes into the "⋯" item (three squares)
    readonly property int marginSide: root._num("dock", "marginSide")
    readonly property int minIconSize: root._num("dock", "minIconSize")
    readonly property int overflowDot: root._num("dock", "overflowDot")
    readonly property int overflowDotGap: root._num("dock", "overflowDotGap")
    // dragging: this far above the card (or past its sides) is out of the dock
    readonly property int dragOut: root._num("dock", "dragOut")
    readonly property real dragOutOpacity: root._num("dock", "dragOutOpacity")
  }

  // thin line round the shell's surfaces (applet panels, menus, dialogs, toasts, OSD), in
  // color.border, when Settings appearance.surfaceBorders is on (components/SurfaceBorder)
  readonly property QtObject border: QtObject {
    readonly property int surface: root._num("border", "surface")
  }

  // on-screen display (shell/osd): card size, gap above the dock (or the bottom edge), padding,
  // the number's size (font.display), the on/off square and its outline, time shown, Caps Lock LED poll
  readonly property QtObject osd: QtObject {
    readonly property int width: root._num("osd", "width")
    readonly property int height: root._num("osd", "height")
    readonly property int marginBottom: root._num("osd", "marginBottom")
    readonly property int padding: root._num("osd", "padding")
    readonly property int valueSize: root._num("osd", "valueSize")
    readonly property int markSize: root._num("osd", "markSize")
    readonly property int markBorder: root._num("osd", "markBorder")
    readonly property int timeout: root._num("osd", "timeout")
    readonly property int capsPoll: root._num("osd", "capsPoll")
    readonly property int groupDelay: root._num("osd", "groupDelay")
    readonly property int groupWindow: root._num("osd", "groupWindow")
    readonly property int frameIcon: root._num("osd", "frameIcon")
    readonly property int labelSize: root._num("osd", "labelSize")
    readonly property int subSize: root._num("osd", "subSize")
    readonly property int titleSize: root._num("osd", "titleSize")
    readonly property int meterMin: root._num("osd", "meterMin")
    readonly property int rowGap: root._num("osd", "rowGap")
  }

  // notification toasts (shell/notifications): card width, gap under the bar / from the right
  // edge / between cards, padding, row gap, app icon, title, body lines, close icon, time bar,
  // "stays until dismissed" mark, the "+N" row, how many show at once, default timeout,
  // the bell glyph in an icon square with no icon. The bell's panel (applets/notifications):
  // its width, the list's icon square and bell glyph, body lines, and the list's height
  // before it scrolls
  readonly property QtObject notification: QtObject {
    readonly property int width: root._num("notification", "width")
    readonly property int gap: root._num("notification", "gap")
    readonly property int padding: root._num("notification", "padding")
    readonly property int rowGap: root._num("notification", "rowGap")
    readonly property int iconSize: root._num("notification", "iconSize")
    readonly property int iconGap: root._num("notification", "iconGap")
    readonly property int titleSize: root._num("notification", "titleSize")
    readonly property int bodyLines: root._num("notification", "bodyLines")
    readonly property int closeSize: root._num("notification", "closeSize")
    readonly property int progressHeight: root._num("notification", "progressHeight")
    readonly property int markSize: root._num("notification", "markSize")
    readonly property int moreHeight: root._num("notification", "moreHeight")
    readonly property int maxVisible: root._num("notification", "maxVisible")
    readonly property int timeout: root._num("notification", "timeout")
    readonly property int iconGlyph: root._num("notification", "iconGlyph")
    readonly property int panelWidth: root._num("notification", "panelWidth")
    readonly property int previewHeight: root._num("notification", "previewHeight")
    readonly property int listIconSize: root._num("notification", "listIconSize")
    readonly property int listIconGlyph: root._num("notification", "listIconGlyph")
    readonly property int listBodyLines: root._num("notification", "listBodyLines")
    readonly property int listMaxHeight: root._num("notification", "listMaxHeight")
    readonly property int iconRadius: root._num("notification", "iconRadius")
    readonly property int bodySize: root._num("notification", "bodySize")
    readonly property int metaSize: root._num("notification", "metaSize")
    readonly property int actionSize: root._num("notification", "actionSize")
    readonly property int actionGap: root._num("notification", "actionGap")
    readonly property int halo: root._num("notification", "halo")
    readonly property int glow: root._num("notification", "glow")
    readonly property real glowOpacity: root._num("notification", "glowOpacity")
    readonly property real ringOpacity: root._num("notification", "ringOpacity")
  }

  // lock screen (shell/lock): the clock group's left inset and its centre's offset from the
  // screen's centre, the big time and the date (font.display / font.text), the gaps
  // between time, date, user row and field, the password field (no card: a border), its
  // dots and cursor, the key box of "↵ unlock", the corners' margin, the 凪 at the bottom
  // left, and how often a lockout is re-checked (ms)
  readonly property QtObject lock: QtObject {
    readonly property int marginX: root._num("lock", "marginX")
    readonly property int offsetY: root._num("lock", "offsetY")
    // a name of Nagi's wallpapers (default/wallpapers/lock/<name>) drawn behind the lock screen; "": none
    readonly property string wallpaper: root._str("lock", "wallpaper")
    readonly property int timeSize: root._num("lock", "timeSize")
    readonly property int dateSize: root._num("lock", "dateSize")
    readonly property int dateGap: root._num("lock", "dateGap")
    readonly property int userGap: root._num("lock", "userGap")
    readonly property int fieldGap: root._num("lock", "fieldGap")
    readonly property int fieldWidth: root._num("lock", "fieldWidth")
    readonly property int fieldHeight: root._num("lock", "fieldHeight")
    readonly property int fieldBorder: root._num("lock", "fieldBorder")
    readonly property int fieldPadding: root._num("lock", "fieldPadding")
    readonly property int dotSize: root._num("lock", "dotSize")
    readonly property int dotGap: root._num("lock", "dotGap")
    readonly property int cursorWidth: root._num("lock", "cursorWidth")
    readonly property int cursorHeight: root._num("lock", "cursorHeight")
    readonly property int cursorGap: root._num("lock", "cursorGap")
    readonly property int keySize: root._num("lock", "keySize")
    readonly property int keyBorder: root._num("lock", "keyBorder")
    readonly property int cornerMargin: root._num("lock", "cornerMargin")
    readonly property int markSize: root._num("lock", "markSize")
    readonly property int retryPoll: root._num("lock", "retryPoll")
    // a PAM check that takes longer is cancelled ("Couldn't verify. Try again.")
    readonly property int verifyTimeout: root._num("lock", "verifyTimeout")
    readonly property int userSize: root._num("lock", "userSize")
    readonly property int hintSize: root._num("lock", "hintSize")
    readonly property real fieldFill: root._num("lock", "fieldFill")
    readonly property real timeStop: root._num("lock", "timeStop")
    readonly property real timeSpacing: root._num("lock", "timeSpacing")
    readonly property int statusSize: root._num("lock", "statusSize")
    readonly property int statusGap: root._num("lock", "statusGap")
    readonly property int statusIcon: root._num("lock", "statusIcon")
    readonly property int statusBottom: root._num("lock", "statusBottom")
    readonly property int markTop: root._num("lock", "markTop")
    readonly property int markRight: root._num("lock", "markRight")
  }

  // the Nagi menu (shell/menu, task 22): the window (fixed size, its top at topFraction of
  // the screen's height), the search row (back button and path tag in a submenu), the list
  // (section labels, rows, the underline under what the search matched), the footer
  // (凪 + path, actions, key caps) and the ctrl K action panel (the list dims behind it)
  readonly property QtObject menu: QtObject {
    readonly property int width: root._num("menu", "width")
    readonly property int height: root._num("menu", "height")
    readonly property int border: root._num("menu", "border")
    readonly property int searchHeight: root._num("menu", "searchHeight")
    readonly property int searchPaddingX: root._num("menu", "searchPaddingX")
    readonly property int searchSize: root._num("menu", "searchSize")
    readonly property int searchGap: root._num("menu", "searchGap")
    readonly property int cursorWidth: root._num("menu", "cursorWidth")
    readonly property int cursorHeight: root._num("menu", "cursorHeight")
    readonly property int backSize: root._num("menu", "backSize")
    readonly property int tagHeight: root._num("menu", "tagHeight")
    readonly property int tagPaddingX: root._num("menu", "tagPaddingX")
    readonly property int listPadding: root._num("menu", "listPadding")
    readonly property int sectionHeight: root._num("menu", "sectionHeight")
    readonly property int sectionSpacing: root._num("menu", "sectionSpacing")
    readonly property int rowHeight: root._num("menu", "rowHeight")
    readonly property int rowPaddingX: root._num("menu", "rowPaddingX")
    readonly property int iconSize: root._num("menu", "iconSize")
    readonly property int appIconSize: root._num("menu", "appIconSize")
    readonly property int iconGap: root._num("menu", "iconGap")
    readonly property int titleSize: root._num("menu", "titleSize")
    readonly property int subtitleGap: root._num("menu", "subtitleGap")
    readonly property int trailingGap: root._num("menu", "trailingGap")
    readonly property int matchHeight: root._num("menu", "matchHeight")
    readonly property int matchGap: root._num("menu", "matchGap")
    readonly property int footerHeight: root._num("menu", "footerHeight")
    readonly property int footerPaddingX: root._num("menu", "footerPaddingX")
    readonly property int footerGap: root._num("menu", "footerGap")
    readonly property int footerGroupGap: root._num("menu", "footerGroupGap")
    readonly property int footerDividerHeight: root._num("menu", "footerDividerHeight")
    readonly property int markSize: root._num("menu", "markSize")
    readonly property int keyHeight: root._num("menu", "keyHeight")
    readonly property int keyPaddingX: root._num("menu", "keyPaddingX")
    readonly property int panelWidth: root._num("menu", "panelWidth")
    readonly property int panelMargin: root._num("menu", "panelMargin")
    readonly property int panelHeaderHeight: root._num("menu", "panelHeaderHeight")
    readonly property int panelPadding: root._num("menu", "panelPadding")
    readonly property int panelRowHeight: root._num("menu", "panelRowHeight")
    readonly property int panelRowPaddingX: root._num("menu", "panelRowPaddingX")
    readonly property int panelListHeight: root._num("menu", "panelListHeight")
    readonly property int panelSearchHeight: root._num("menu", "panelSearchHeight")
    readonly property real topFraction: root._num("menu", "topFraction")
    readonly property real dimOpacity: root._num("menu", "dimOpacity")
  }

  // the launcher (shell/launcher, docs/agents/launcher-extensions.md): one window, the same
  // size in every theme; layout.launcher says how its pieces look
  readonly property QtObject launcher: QtObject {
    readonly property int width: root._num("launcher", "width")
    readonly property int height: root._num("launcher", "height")
    readonly property real topFraction: root._num("launcher", "topFraction")
    readonly property int border: root._num("launcher", "border")
    readonly property int searchHeight: root._num("launcher", "searchHeight")
    readonly property int paddingX: root._num("launcher", "paddingX")
    readonly property int searchGap: root._num("launcher", "searchGap")
    readonly property int searchSize: root._num("launcher", "searchSize")
    readonly property int markSize: root._num("launcher", "markSize")
    readonly property int markGlyph: root._num("launcher", "markGlyph")
    readonly property int backSize: root._num("launcher", "backSize")
    readonly property int filterHeight: root._num("launcher", "filterHeight")
    readonly property int filterPaddingX: root._num("launcher", "filterPaddingX")
    readonly property int sectionTop: root._num("launcher", "sectionTop")
    readonly property int sectionBottom: root._num("launcher", "sectionBottom")
    readonly property int sectionSize: root._num("launcher", "sectionSize")
    readonly property int rowHeight: root._num("launcher", "rowHeight")
    readonly property int tileSize: root._num("launcher", "tileSize")
    readonly property int tileRadius: root._num("launcher", "tileRadius")
    readonly property int glyphSize: root._num("launcher", "glyphSize")
    readonly property int appIconSize: root._num("launcher", "appIconSize")
    readonly property int iconGap: root._num("launcher", "iconGap")
    readonly property int titleSize: root._num("launcher", "titleSize")
    readonly property int subtitleSize: root._num("launcher", "subtitleSize")
    readonly property int titleGap: root._num("launcher", "titleGap")
    readonly property int accessorySize: root._num("launcher", "accessorySize")
    readonly property int accessoryGap: root._num("launcher", "accessoryGap")
    readonly property int matchHeight: root._num("launcher", "matchHeight")
    readonly property int matchGap: root._num("launcher", "matchGap")
    readonly property int cursorWidth: root._num("launcher", "cursorWidth")
    readonly property int cursorHeight: root._num("launcher", "cursorHeight")
    readonly property int footerHeight: root._num("launcher", "footerHeight")
    readonly property int footerPaddingLeft: root._num("launcher", "footerPaddingLeft")
    readonly property int footerPaddingRight: root._num("launcher", "footerPaddingRight")
    readonly property int footerGap: root._num("launcher", "footerGap")
    readonly property int footerTextSize: root._num("launcher", "footerTextSize")
    readonly property int footerTile: root._num("launcher", "footerTile")
    readonly property int footerTileRadius: root._num("launcher", "footerTileRadius")
    readonly property int footerIconGap: root._num("launcher", "footerIconGap")
    readonly property int footerKeyGap: root._num("launcher", "footerKeyGap")
    readonly property int dividerHeight: root._num("launcher", "dividerHeight")
    readonly property int keyHeight: root._num("launcher", "keyHeight")
    readonly property int keyPaddingX: root._num("launcher", "keyPaddingX")
    readonly property int keySize: root._num("launcher", "keySize")
    readonly property int keySpacing: root._num("launcher", "keySpacing")
    readonly property int panelWidth: root._num("launcher", "panelWidth")
    readonly property int panelRight: root._num("launcher", "panelRight")
    readonly property int panelBottom: root._num("launcher", "panelBottom")
    readonly property int panelHeaderTop: root._num("launcher", "panelHeaderTop")
    readonly property int panelHeaderBottom: root._num("launcher", "panelHeaderBottom")
    readonly property int panelPaddingX: root._num("launcher", "panelPaddingX")
    readonly property int panelRowHeight: root._num("launcher", "panelRowHeight")
    readonly property int panelTextSize: root._num("launcher", "panelTextSize")
    readonly property int panelSearchHeight: root._num("launcher", "panelSearchHeight")
    readonly property int panelSearchGap: root._num("launcher", "panelSearchGap")
    readonly property int panelListHeight: root._num("launcher", "panelListHeight")
    readonly property real dimOpacity: root._num("launcher", "dimOpacity")
    readonly property int gridColumns: root._num("launcher", "gridColumns")
    readonly property int gridGap: root._num("launcher", "gridGap")
    readonly property int gridLabelHeight: root._num("launcher", "gridLabelHeight")
    readonly property int gridTileHeight: root._num("launcher", "gridTileHeight")
    readonly property int emojiSize: root._num("launcher", "emojiSize")
    readonly property int detailListWidth: root._num("launcher", "detailListWidth")
    readonly property int detailPaddingX: root._num("launcher", "detailPaddingX")
    readonly property int detailRowHeight: root._num("launcher", "detailRowHeight")
    readonly property int detailTextSize: root._num("launcher", "detailTextSize")
    readonly property int detailPreviewHeight: root._num("launcher", "detailPreviewHeight")
    readonly property int noticeSize: root._num("launcher", "noticeSize")
    readonly property int configRowHeight: root._num("launcher", "configRowHeight")
    readonly property int configGap: root._num("launcher", "configGap")
    readonly property int configValueSize: root._num("launcher", "configValueSize")
    readonly property int controlHeight: root._num("launcher", "controlHeight")
    readonly property int groupGap: root._num("launcher", "groupGap")
    readonly property int selectGap: root._num("launcher", "selectGap")
    readonly property int inputWidth: root._num("launcher", "inputWidth")
    readonly property int heroHeight: root._num("launcher", "heroHeight")
    readonly property int heroSize: root._num("launcher", "heroSize")
    readonly property int heroLabelSize: root._num("launcher", "heroLabelSize")
    readonly property int heroNoteSize: root._num("launcher", "heroNoteSize")
    readonly property int heroArrowSize: root._num("launcher", "heroArrowSize")
  }

  // alt-tab (shell/windows/AltTabWindow, task 24b): one row of cells (a thumbnail over the
  // app's icon, name and the window's title) in a card at the screen's centre, key hints
  // under it, the screen behind dimmed. Cells shrink to cellMinWidth, then the row scrolls.
  readonly property QtObject alttab: QtObject {
    readonly property int cellWidth: root._num("alttab", "cellWidth")
    readonly property int cellHeight: root._num("alttab", "cellHeight")
    readonly property int cellMinWidth: root._num("alttab", "cellMinWidth")
    readonly property int cellGap: root._num("alttab", "cellGap")
    readonly property int cellInset: root._num("alttab", "cellInset")
    readonly property int border: root._num("alttab", "border")
    readonly property int padding: root._num("alttab", "padding")
    readonly property int screenMargin: root._num("alttab", "screenMargin")
    readonly property int labelGap: root._num("alttab", "labelGap")
    readonly property int labelHeight: root._num("alttab", "labelHeight")
    readonly property int labelSpacing: root._num("alttab", "labelSpacing")
    readonly property int iconSize: root._num("alttab", "iconSize")
    readonly property int kanjiInset: root._num("alttab", "kanjiInset")
    readonly property int kanjiPadding: root._num("alttab", "kanjiPadding")
    readonly property int hintsGap: root._num("alttab", "hintsGap")
    readonly property int hintGap: root._num("alttab", "hintGap")
    readonly property int keyHeight: root._num("alttab", "keyHeight")
    readonly property int keyPaddingX: root._num("alttab", "keyPaddingX")
    readonly property int keyBorder: root._num("alttab", "keyBorder")
    readonly property real scrimOpacity: root._num("alttab", "scrimOpacity")
    readonly property real minimizedOpacity: root._num("alttab", "minimizedOpacity")
    // 44e: the name's and title's size; the line round the other thumbnails (0: none); the red
    // glow round the selected one (and the overview's current workspace), its opacity
    readonly property int labelSize: root._num("alttab", "labelSize")
    readonly property int frame: root._num("alttab", "frame")
    readonly property int glow: root._num("alttab", "glow")
    readonly property real glowOpacity: root._num("alttab", "glowOpacity")
  }

  readonly property QtObject overview: QtObject {
    readonly property int marginX: root._num("overview", "marginX")
    readonly property int marginTop: root._num("overview", "marginTop")
    readonly property int marginBottom: root._num("overview", "marginBottom")
    readonly property int stripCellWidth: root._num("overview", "stripCellWidth")
    readonly property int stripCellHeight: root._num("overview", "stripCellHeight")
    readonly property int stripGap: root._num("overview", "stripGap")
    readonly property int stripInset: root._num("overview", "stripInset")
    readonly property int stripBorder: root._num("overview", "stripBorder")
    readonly property int stripLabelGap: root._num("overview", "stripLabelGap")
    readonly property int stampPaddingX: root._num("overview", "stampPaddingX")
    readonly property int dash: root._num("overview", "dash")
    readonly property int sectionGap: root._num("overview", "sectionGap")
    readonly property int windowGap: root._num("overview", "windowGap")
    readonly property int hintsGap: root._num("overview", "hintsGap")
    readonly property int hintGap: root._num("overview", "hintGap")
    readonly property real scrimOpacity: root._num("overview", "scrimOpacity")
    readonly property int dragWidth: root._num("overview", "dragWidth")
    readonly property real dragOpacity: root._num("overview", "dragOpacity")
    readonly property real dragTilt: root._num("overview", "dragTilt")
  }

  // the greeter (shell/greeter): its layout (offsets are from the password field's centre,
  // bottoms from the screen's edge), the emblem behind it; successFade: the form leaving
  // before the launch; cursorWait: how long the cursor's screen is asked for; screensPoll: how
  // often the screens, the cursor and the lid are read again (the form's place); settle: how
  // long greetd's reply to a cancelled session is waited out; demoDelay: the pretend
  // greetd's pace; demoBand: the demo's band on top; demoTimeout: the demo leaves after this
  // long without input; demoNotice: how long "Disabled in demo" stays
  readonly property QtObject greeter: QtObject {
    readonly property int markSize: root._num("greeter", "markSize")
    readonly property int timeSize: root._num("greeter", "timeSize")
    readonly property int headerBaseline: root._num("greeter", "headerBaseline")
    readonly property int itemGap: root._num("greeter", "itemGap")
    readonly property int userOffset: root._num("greeter", "userOffset")
    readonly property int userHeight: root._num("greeter", "userHeight")
    readonly property int userSize: root._num("greeter", "userSize")
    readonly property int userIconGap: root._num("greeter", "userIconGap")
    readonly property int userGap: root._num("greeter", "userGap")
    readonly property int usersWidth: root._num("greeter", "usersWidth")
    readonly property int stampSize: root._num("greeter", "stampSize")
    readonly property int stampGap: root._num("greeter", "stampGap")
    readonly property int sessionOffset: root._num("greeter", "sessionOffset")
    readonly property int listBottom: root._num("greeter", "listBottom")
    readonly property int buttonHeight: root._num("greeter", "buttonHeight")
    readonly property int buttonPaddingX: root._num("greeter", "buttonPaddingX")
    readonly property int buttonGap: root._num("greeter", "buttonGap")
    readonly property int actionsBottom: root._num("greeter", "actionsBottom")
    readonly property int keyboardBottom: root._num("greeter", "keyboardBottom")
    readonly property int emblemWidth: root._num("greeter", "emblemWidth")
    readonly property int emblemInset: root._num("greeter", "emblemInset")
    readonly property int emblemBlur: root._num("greeter", "emblemBlur")
    readonly property real emblemOpacity: root._num("greeter", "emblemOpacity")
    readonly property int successFade: root._num("greeter", "successFade")
    readonly property int cursorWait: root._num("greeter", "cursorWait")
    readonly property int screensPoll: root._num("greeter", "screensPoll")
    readonly property int settle: root._num("greeter", "settle")
    readonly property int demoDelay: root._num("greeter", "demoDelay")
    readonly property int demoBand: root._num("greeter", "demoBand")
    readonly property int demoTimeout: root._num("greeter", "demoTimeout")
    readonly property int demoNotice: root._num("greeter", "demoNotice")
    // 44f, layout.greeter akane (Shizuka's values are its own sizes, unused by plain): the
    // picture behind (default/wallpapers/greeter/<name>, the copy carries it; "": the emblem),
    // the date, the other people, the session line, the keyboard and the buttons' text sizes;
    // the field's box; the gap in the session line
    readonly property string wallpaper: root._str("greeter", "wallpaper")
    readonly property int dateSize: root._num("greeter", "dateSize")
    readonly property int otherSize: root._num("greeter", "otherSize")
    readonly property int sessionSize: root._num("greeter", "sessionSize")
    readonly property int sessionGap: root._num("greeter", "sessionGap")
    readonly property int keyboardSize: root._num("greeter", "keyboardSize")
    readonly property int buttonSize: root._num("greeter", "buttonSize")
    readonly property int fieldWidth: root._num("greeter", "fieldWidth")
    readonly property int fieldHeight: root._num("greeter", "fieldHeight")
    readonly property int fieldPadding: root._num("greeter", "fieldPadding")
    readonly property int cursorHeight: root._num("greeter", "cursorHeight")
    readonly property int hintSize: root._num("greeter", "hintSize")
  }

  // the polkit window (shell/polkit) borrows dialog.* and lock.field*; its own times:
  // cursorWait: how long the cursor's screen is asked for; registerWait: how long the
  // agent has to register before the old one goes back; demoDelay, demoCancel: the pretend
  // polkit's pace, and when its program gives up. messageLines: the request's message
  // before it scrolls; identityGap: between the identities; stampSize, stampGap: the
  // stamp after the chosen one
  readonly property QtObject polkit: QtObject {
    readonly property int cursorWait: root._num("polkit", "cursorWait")
    readonly property int registerWait: root._num("polkit", "registerWait")
    readonly property int demoDelay: root._num("polkit", "demoDelay")
    readonly property int demoCancel: root._num("polkit", "demoCancel")
    readonly property int messageLines: root._num("polkit", "messageLines")
    readonly property int identityGap: root._num("polkit", "identityGap")
    readonly property int stampSize: root._num("polkit", "stampSize")
    readonly property int stampGap: root._num("polkit", "stampGap")
  }

  // ---------------------------------------------------------------- files

  FileView {
    id: file

    path: root.usingFallback ? root.fallbackPath : root.activePath
    blockLoading: true
    watchChanges: true
    printErrors: false

    onFileChanged: reload()

    onLoaded: {
      try {
        JSON.parse(text())
      } catch (e) {
        root._fail("invalid JSON in " + path + ": " + e.message)
        return
      }
      root.ok = true
      if (root.usingFallback) {
        console.warn("Theme: using fallback theme (magenta backgrounds, black text) until " + root.activePath + " is fixed")
      } else {
        if (!root.everLoaded) console.info("Theme: loaded " + path)
        root.everLoaded = true
      }
    }

    onLoadFailed: error => root._fail("can't read " + path + ": " + FileViewError.toString(error))

    adapter: JsonAdapter {
      id: json

      property var color
      property var wallpaper
      property var layout
      property var font
      property var size
      property var radius
      property var space
      property var motion
      property var panel
      property var applet
      property var bar
      property var button
      property var workspace
      property var dock
      property var border
      property var osd
      property var dialog
      property var power
      property var notification
      property var greeter
      property var polkit
      property var lock
      property var idle
      property var menu
      property var launcher
      property var alttab
      property var overview
      property var capture
      property var recording
      property var settings
      property var identify
      property var displays
    }
  }

  // a theme asked for, read once to know that it exists (blocking)
  FileView {
    id: candidate
    path: ""
    blockLoading: true
    printErrors: false
  }

  // settings.json (the greeter: its appearance.json): only appearance.theme matters here
  FileView {
    id: choice
    path: root._choicePath()
    blockLoading: true
    watchChanges: true
    printErrors: false
    onFileChanged: reload()

    adapter: JsonAdapter {
      id: choiceJson
      property var appearance
    }
  }

  // One blocking read of the active theme at startup, to pick the file to load.
  FileView {
    id: probe
    path: root.activePath
    blockLoading: true
    printErrors: false
  }

  // While on the fallback, watch the active theme and switch back once it parses.
  FileView {
    id: activeWatch

    path: root.usingFallback ? root.activePath : ""
    watchChanges: true
    printErrors: false

    onFileChanged: reload()
    onLoaded: {
      try {
        JSON.parse(text())
      } catch (e) {
        return
      }
      console.info("Theme: " + root.activePath + " is valid again, leaving fallback")
      root.usingFallback = false
    }
  }

  // ---------------------------------------------------------------- fonts

  function _family(a, b, key) {
    const wanted = root._str("font", key)
    if (a.status !== FontLoader.Ready || b.status !== FontLoader.Ready) return wanted
    if (a.name !== b.name) console.warn("Theme: font." + key + " files register different families: " + a.name + " / " + b.name)
    if (wanted !== "" && a.name !== wanted) console.warn("Theme: font." + key + " is \"" + wanted + "\" but the bundled file registers \"" + a.name + "\"")
    return a.name
  }

  // the capture selection layer (shell/capture, task 26b)
  readonly property QtObject capture: QtObject {
    readonly property real dimOpacity: root._num("capture", "dimOpacity")
    readonly property int border: root._num("capture", "border")
    readonly property int handleSize: root._num("capture", "handleSize")
    readonly property int handleHit: root._num("capture", "handleHit")
    readonly property int sizeSize: root._num("capture", "sizeSize")
    readonly property int sizeHeight: root._num("capture", "sizeHeight")
    readonly property int sizePaddingX: root._num("capture", "sizePaddingX")
    readonly property int sizeGap: root._num("capture", "sizeGap")
    readonly property int barMargin: root._num("capture", "barMargin")
    readonly property int barAvoidGap: root._num("capture", "barAvoidGap")
    readonly property int barPadding: root._num("capture", "barPadding")
    readonly property int barGap: root._num("capture", "barGap")
    readonly property int chipHeight: root._num("capture", "chipHeight")
    readonly property int chipPaddingX: root._num("capture", "chipPaddingX")
    readonly property int chipGap: root._num("capture", "chipGap")
    readonly property int dividerHeight: root._num("capture", "dividerHeight")
    readonly property int markSize: root._num("capture", "markSize")
    readonly property int markBorder: root._num("capture", "markBorder")
    readonly property int hintsGap: root._num("capture", "hintsGap")
    readonly property int hintGap: root._num("capture", "hintGap")
    // 44e: the bar's extra side padding; the chips' text; the hints' text and their keys' text
    readonly property int barInsetX: root._num("capture", "barInsetX")
    readonly property int labelSize: root._num("capture", "labelSize")
    readonly property int hintSize: root._num("capture", "hintSize")
    readonly property int keySize: root._num("capture", "keySize")
  }

  // the recording chip on the bar and its panel (applets/recording, services/Recording)
  readonly property QtObject recording: QtObject {
    readonly property int chipPaddingX: root._num("recording", "chipPaddingX")
    readonly property int chipGap: root._num("recording", "chipGap")
    readonly property int markSize: root._num("recording", "markSize")
    readonly property int panelWidth: root._num("recording", "panelWidth")
    readonly property int timeSize: root._num("recording", "timeSize")
    readonly property int timeGap: root._num("recording", "timeGap")
    readonly property int poll: root._num("recording", "poll")
  }

  // the settings window (shell/settings): window size, sidebar, page, row controls
  readonly property QtObject settings: QtObject {
    readonly property int width: root._num("settings", "width")
    readonly property int height: root._num("settings", "height")
    readonly property int minWidth: root._num("settings", "minWidth")
    readonly property int minHeight: root._num("settings", "minHeight")
    readonly property int sidebarWidth: root._num("settings", "sidebarWidth")
    readonly property int sidebarPadding: root._num("settings", "sidebarPadding")
    readonly property int itemHeight: root._num("settings", "itemHeight")
    readonly property int itemPaddingX: root._num("settings", "itemPaddingX")
    readonly property int itemIconGap: root._num("settings", "itemIconGap")
    readonly property int markSize: root._num("settings", "markSize")
    readonly property int contentPaddingX: root._num("settings", "contentPaddingX")
    readonly property int contentPaddingY: root._num("settings", "contentPaddingY")
    readonly property int titleSize: root._num("settings", "titleSize")
    readonly property int titleGap: root._num("settings", "titleGap")
    readonly property int commandGap: root._num("settings", "commandGap")
    readonly property int sectionGap: root._num("settings", "sectionGap")
    readonly property int sectionTitleGap: root._num("settings", "sectionTitleGap")
    readonly property int rowHeight: root._num("settings", "rowHeight")
    readonly property int rowGap: root._num("settings", "rowGap")
    readonly property int controlWidth: root._num("settings", "controlWidth")
    readonly property int controlHeight: root._num("settings", "controlHeight")
    readonly property int controlPaddingX: root._num("settings", "controlPaddingX")
    readonly property int segmentGap: root._num("settings", "segmentGap")
    readonly property int segmentSize: root._num("settings", "segmentSize")
    readonly property int segmentMarkGap: root._num("settings", "segmentMarkGap")
    readonly property int sliderKnob: root._num("settings", "sliderKnob")
    readonly property int sliderValueWidth: root._num("settings", "sliderValueWidth")
    readonly property int sliderValueGap: root._num("settings", "sliderValueGap")
    readonly property int menuRowHeight: root._num("settings", "menuRowHeight")
    readonly property int menuMaxRows: root._num("settings", "menuMaxRows")
    readonly property int placeholderGap: root._num("settings", "placeholderGap")
    readonly property int footerGap: root._num("settings", "footerGap")
    readonly property int flash: root._num("settings", "flash")
    readonly property int listRowHeight: root._num("settings", "listRowHeight")
    readonly property int listLabelHeight: root._num("settings", "listLabelHeight")
    readonly property int spin: root._num("settings", "spin")
    readonly property int noticeHold: root._num("settings", "noticeHold")
    readonly property int thumbWidth: root._num("settings", "thumbWidth")
    readonly property int thumbHeight: root._num("settings", "thumbHeight")
    readonly property int thumbGap: root._num("settings", "thumbGap")
  }

  // `nagi monitor identify`: the number on each screen (shell/osd)
  readonly property QtObject identify: QtObject {
    readonly property int size: root._num("identify", "size")
    readonly property int numberSize: root._num("identify", "numberSize")
    readonly property int duration: root._num("identify", "duration")
  }

  // the Displays page of the settings window (shell/settings/DisplaysView.qml)
  readonly property QtObject displays: QtObject {
    readonly property int arrangeHeight: root._num("displays", "arrangeHeight")
    readonly property int arrangePadding: root._num("displays", "arrangePadding")
    readonly property int snap: root._num("displays", "snap")
    readonly property int border: root._num("displays", "border")
    readonly property int selectedBorder: root._num("displays", "selectedBorder")
    readonly property int numberSize: root._num("displays", "numberSize")
    readonly property int gap: root._num("displays", "gap")
    readonly property int keepPoll: root._num("displays", "keepPoll")
    readonly property int reloadDelay: root._num("displays", "reloadDelay")
  }

  component Font: FontLoader {
    onStatusChanged: {
      if (status === FontLoader.Error) console.warn("Theme: font not loaded: " + source)
      else if (status === FontLoader.Ready) console.info("Theme: font loaded: " + name + " <- " + source)
    }
  }

  Font { id: displayMedium; source: Qt.resolvedUrl("fonts/shippori-mincho/ShipporiMincho-Medium.ttf") }
  Font { id: displayBold; source: Qt.resolvedUrl("fonts/shippori-mincho/ShipporiMincho-Bold.ttf") }
  Font { id: textRegular; source: Qt.resolvedUrl("fonts/zen-kaku-gothic-new/ZenKakuGothicNew-Regular.ttf") }
  Font { id: textMedium; source: Qt.resolvedUrl("fonts/zen-kaku-gothic-new/ZenKakuGothicNew-Medium.ttf") }
  Font { id: smallMono; source: Qt.resolvedUrl("fonts/jetbrains-mono/JetBrainsMono-Regular.ttf") }
  Font { id: monoRegular; source: Qt.resolvedUrl("fonts/departure-mono/DepartureMono-Regular.otf") }
}
