pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "js/themes.js" as Themes

// Design tokens. Reads themes/<name>/theme.json and reloads it live on save. A theme of the
// user's (<config>/themes/<id>/theme.json, task 47c) goes over its base, one of Nagi's, by the
// rule of js/themes.js; broken or gone, the base or nagi-shizuka, never magenta.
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
  // (picked by _repick, never a binding: it reads files, and a binding that does loops)
  property string name: "nagi-shizuka"
  readonly property string themesDir: Quickshell.shellDir + "/../themes/"
  // the user's own themes; the greeter never reads the home folder
  readonly property string userThemesDir: _greeter ? "" : _configDir() + "/themes/"
  // the chosen theme is the user's: its folder, its text, the Nagi theme under it
  readonly property bool userActive: !_greeter && userDirOf !== ""
  property string userDirOf: ""
  readonly property var own: userActive && userFile.text() !== "" ? Themes.readUser(userFile.text(), root._isRepo) : null
  readonly property string baseName: userActive ? (own ? own.base : defaultName) : name
  readonly property string activePath: themesDir + baseName + "/theme.json"
  // Nagi's theme as last read well; the tokens: it, or the user's over it
  property var baseTokens: ({})
  readonly property var made: userActive ? Themes.combine(baseTokens, own ? own.theme : null, name, userDirOf) : null
  // the accent chosen for this theme (appearance.accents of settings.json, `nagi theme accent`),
  // over them; a theme with no list of accents: the tokens as they are
  readonly property var accented: Themes.accented(made ? made.tokens : baseTokens, Themes.choiceOf(choiceJson.appearance, name))
  // what is drawn: the tokens and the four roles' font families, always changed together
  // (_draw), so no frame has one theme's colors with the other's fonts
  property var drawn: ({ tokens: {}, fonts: {}, real: false })   // real: read from a file
  readonly property var tokens: drawn.tokens
  onAccentedChanged: Qt.callLater(root._draw)   // once, when every file it comes from is read
  // font files are used only once seen to be inside the theme's folder (fontProbe): until the
  // answer comes the theme before stays on the screen. false only at a start, for those few ms:
  // the bar and the dock wait for it (shell.qml)
  property bool ready: true
  // the pictures of the user's theme, once seen to be there (else: the base's)
  property string foundImage: ""
  property string foundLock: ""
  property int picks: 0          // bumped when the themes' folders change
  onMadeChanged: Qt.callLater(root._checkTheme)   // once: base, name and theme.json change one after the other
  readonly property string accentProblem: ok ? accented.problem : ""
  onAccentProblemChanged: if (accentProblem !== "") console.warn("Theme: " + root.name + ": " + accentProblem)
  readonly property string fallbackPath: themesDir + "_fallback/theme.json"

  // true while the active theme failed at startup and the fallback is shown.
  // Decided before the first read (blocking probe), so a broken theme never
  // reaches the tokens.
  property bool usingFallback: false
  // false while the loaded file is missing or holds invalid JSON
  property bool ok: false
  // the active theme loaded fine at least once
  property bool everLoaded: false

  // The first read, before anything asks for a token: the theme chosen (settings.json, read
  // blocking), then its file (blocking too), so every token has its value from the start.
  Component.onCompleted: {
    choice.text()
    root._repick()
    root.usingFallback = !root._activeParses()
    file.text()
    root._draw()
  }
  onPicksChanged: root._repick()

  function _repick() {
    const id = root._pick()
    const folder = root._userFolder(id)
    // in this order, so no step between names a folder that isn't there
    if (folder !== "") {
      root.userDirOf = folder
      root.name = id
    } else {
      root.name = id
      root.userDirOf = ""
    }
  }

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
    const a = choiceJson.appearance
    const id = a && typeof a.theme === "string" && a.theme !== "" ? a.theme : root.defaultName
    return root.renamed[id] || id
  }

  function _pick() {
    const id = root._wanted()
    if (id === root.defaultName || root._isRepo(id) || root._userFolder(id) !== "") return id
    console.warn("Theme: " + (root._greeter ? "appearance.json" : "settings.json") + " asks for theme \"" + id + "\", which is not installed; using " + root.defaultName)
    return root.defaultName
  }

  // a file's text now ("" when there is none). A reader of its own each time: one reused
  // would change under the binding that asks (a binding loop)
  function _peek(path) {
    const reader = peek.createObject(root, { path: path })
    const text = reader.text()
    reader.destroy()
    return text
  }

  // a theme of Nagi's: a folder with a theme.json that parses
  function _isRepo(id) {
    if (!Themes.validId(id)) return false
    try {
      JSON.parse(root._peek(root.themesDir + id + "/theme.json"))
      return true
    } catch (e) {
      return false
    }
  }

  // the folder of a theme of the user's ("" when there is none, or the name is one of Nagi's):
  // a theme.json there, broken or not
  function _userFolder(id) {
    if (root._greeter || !Themes.validId(id) || root._isRepo(id)) return ""
    const folder = root._configDir() + "/themes/" + id
    return root._peek(folder + "/theme.json") !== "" ? folder : ""
  }

  // what is wrong with the user's theme goes to the log; its picture is looked for
  function _checkTheme() {
    if (!root.made) return
    const problems = (root.own ? root.own.problems : []).concat(root.made.problems)
    if (problems.length) console.warn("Theme: " + root.name + ": " + problems.join("; "))
    Qt.callLater(root._lookForPictures)
  }

  // the lock screen's picture the user's theme asks for: a file of its folder, or one of Nagi's
  // by a name that isn't the base's; "": the base's
  readonly property string wantedLock: {
    if (!root.made) return ""
    if (root.made.lockImage !== "") return root.made.lockImage
    const name = root.made.tokens.lock ? root.made.tokens.lock.wallpaper : ""
    return !name || (root.baseTokens.lock && name === root.baseTokens.lock.wallpaper) ? ""
           : root.themesDir + "../default/wallpapers/lock/" + name + "/1920x1080.png"
  }

  function _lookForPictures() {
    if (!root.made || imageProbe.running) return
    const asked = [root.made.image, root.wantedLock]
    if (asked[0] === "" && asked[1] === "") return
    imageProbe.asked = asked
    imageProbe.running = true
  }

  // ---------------------------------------------------------------- fonts

  // the font files the user's theme wants, as it writes them
  function _fontFiles() {
    const out = []
    const fonts = root.made ? root.made.fonts : {}
    for (const role in fonts) for (const f of fonts[role].files || []) if (out.indexOf(f) < 0) out.push(f)
    return out
  }
  // what fontProbe said of them: { made, found: { "<file>": "ok <stamp>" | "missing" | "outside" } }
  property var _fontsSeen: null

  // Puts the theme read on the screen. With font files not looked at yet: asks, and draws when
  // the answer comes; the very first time, at once with the base's fonts (every token needs a
  // value from the start), and `ready` holds the windows
  function _draw() {
    const files = root._fontFiles()
    const seen = root._fontsSeen
    // an answer is for one reading of the theme: a file may have come or gone since
    const known = files.length === 0 || (seen !== null && seen.made === root.made)
    if (!known) {
      if (!fontProbe.running) {
        fontProbe.made = root.made
        fontProbe.command = ["sh", "-c", fontProbe.script, "nagi-fonts", root.userDirOf].concat(files)
        fontProbe.running = true
      }
      if (root.drawn.real) return
      root.ready = false
    }
    const names = {}
    const base = root.baseTokens.font || {}
    const asked = root.made ? root.made.fonts : {}
    for (const role of Themes.ROLES) {
      const own = known && asked[role] ? root._familyOf(asked[role], "font." + role) : ""
      names[role] = own !== "" ? own : typeof base[role] === "string" ? base[role] : ""
    }
    root.drawn = { tokens: root.accented.tokens, fonts: names, real: root.ok }
    if (known) root.ready = true
  }

  // the family of a font asked for ({ family } | { files }), "" (and a warning) when it can't be had
  function _familyOf(asked, at) {
    const says = text => console.warn("Theme: " + root.name + ": " + at + ": " + text)
    if (asked.family) {
      const found = root.installedFamily(asked.family)
      if (found === "") says("\"" + asked.family + "\" is not installed: the base's font")
      return found
    }
    let family = ""
    for (const f of asked.files) {
      const state = root._fontsSeen.found[f] || "missing"
      if (state.indexOf("ok ") !== 0) {
        says(f + (state === "outside" ? " leads out of the theme's folder" : ": no such file") + ": not used")
        continue
      }
      const name = root._load(root.userDirOf + "/" + f, state.slice(3))
      if (name === "") says(f + " is not a font that opens: not used")
      else if (family === "") family = name
      else if (family !== name) says(f + " is of another family (" + name + ", not " + family + "): not used")
    }
    if (family === "") says("the base's font")
    return family
  }

  // Nagi's own fonts, by the name a theme.json gives them
  readonly property var _bundled: ({ "Shippori Mincho": displayMedium, "Zen Kaku Gothic New": textRegular,
                                     "Departure Mono": monoRegular, "JetBrains Mono": smallMono })

  // a family as Qt has it (Nagi's, or installed), whatever the case it is written in; "": none
  function installedFamily(name) {
    const want = String(name).toLowerCase()
    for (const own in root._bundled) if (own.toLowerCase() === want) return own
    return Qt.fontFamilies().find(f => f.toLowerCase() === want || f.toLowerCase().indexOf(want + " [") === 0) || ""
  }

  // a font file → its family, now (a FontLoader reads a local file at once); "": it doesn't open.
  // `stamp` (its time and size) makes a file that was changed another one. Once in, it stays: Qt
  // has no way to take one out
  property var _loaded: ({})
  function _load(path, stamp) {
    const url = "file://" + path.split("/").map(encodeURIComponent).join("/") + "?" + stamp
    if (!root._loaded[url]) root._loaded[url] = ownFont.createObject(root, { source: url })
    const loader = root._loaded[url]
    return loader.status === FontLoader.Ready ? loader.name : ""
  }
  Component {
    id: ownFont
    FontLoader {}
  }

  Process {
    id: fontProbe
    property var made: null
    // for each file, one line: where it leads must be inside the folder, wherever that one is
    readonly property string script: 'dir=$(realpath -- "$1") || dir=/nowhere; root=$1; shift; for f; do '
      + 'r=$(realpath -e -- "$root/$f" 2>/dev/null) || { echo missing; continue; }; '
      + 'case $r in "$dir"/*) [ -f "$r" ] && [ -r "$r" ] && echo "ok $(stat -Lc %Y-%s -- "$r")" || echo missing ;; *) echo outside ;; esac; done'
    stdout: StdioCollector { id: fontAnswer }
    onExited: {
      const lines = fontAnswer.text.split("\n")
      const found = {}
      fontProbe.command.slice(5).forEach((f, i) => found[f] = lines[i] || "missing")
      root._fontsSeen = { made: fontProbe.made, found: found }
      root._draw()   // asks again when the theme changed meanwhile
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
    const color = root.tokens.color
    if (!root.ok || !color || typeof color[key] !== "string") {
      if (root.ok && root.drawn.real) console.warn("Theme: missing color." + key + ", using magenta")
      return "magenta"
    }
    return color[key]
  }

  function _num(group, key) {
    const g = root.tokens[group]
    if (!g || typeof g[key] !== "number") {
      if (root.ok && root.drawn.real) console.warn("Theme: missing " + group + "." + key)
      return 0
    }
    return g[key]
  }

  function _str(group, key) {
    const g = root.tokens[group]
    return g && typeof g[key] === "string" ? g[key] : ""
  }

  // ---------------------------------------------------------------- tokens

  // the theme's own wallpaper (a name of Nagi's, default/wallpapers): Settings shows it while
  // the user has chosen none (settings.json / <config>/theme.json `wallpaper`). "" when unset
  // (a user's theme may name a picture of its own folder: its full path)
  readonly property string wallpaper: !root.ok ? ""
    : root.made && root.made.image !== "" && root.made.image === root.foundImage ? root.foundImage
    : typeof root.tokens.wallpaper === "string" ? root.tokens.wallpaper : ""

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
    // the active color as text on a card
    readonly property color activeText: root._color("activeText")
    // danger, never the accent (53a): what deletes or ends, a refusal, an error, a critical
    // notification, an urgent workspace, a low battery, a recording that runs. `dangerText`: as
    // text on a card (Akane's is lighter); `dangerFg`: text on a fill of it
    readonly property color danger: root._color("danger")
    readonly property color dangerText: root._color("dangerText")
    readonly property color dangerFg: root._color("dangerFg")
    // the big time on the lock screen (valueBigTop up to lock.timeStop of its width, then bottom)
    readonly property color valueBigTop: root._color("valueBigTop")
    readonly property color valueBigBottom: root._color("valueBigBottom")
    // the capture selection's frame and corner handles (44e: Shizuka stamp red, Akane white)
    readonly property color selection: root._color("selection")
    // the greeter's password field's border with the focus in layout.greeter akane (44f)
    readonly property color fieldLine: root._color("fieldLine")
    // the launcher (shell/launcher): its action panel; layout.launcher akane: a key
    // cap (vertical gradient, top → bottom) and its light top edge
    readonly property color raised: root._color("raised")
    // the launcher's quiet text (labels, subtitles, accessories): one of the theme's greys,
    // so a user theme's own follows
    readonly property color launcherNote: root.layout.launcher === "akane" ? off : fgSubtle
    readonly property color keyTop: root._color("keyTop")
    readonly property color keyBottom: root._color("keyBottom")
    readonly property color sheen: root._color("sheen")
    // the settings window (46a): a row's name; a page's icon (its `tint`), never the stamp red
    readonly property color label: root._color("label")
    readonly property color tintNeutral: root._color("tintNeutral")
    readonly property color tintBlue: root._color("tintBlue")
    readonly property color tintCyan: root._color("tintCyan")
    readonly property color tintPurple: root._color("tintPurple")
    readonly property color tintGreen: root._color("tintGreen")
    readonly property color tintOrange: root._color("tintOrange")
    readonly property color tintYellow: root._color("tintYellow")
    readonly property color warning: root._color("warning")
    readonly property color charging: root._color("charging")
    // behind system dialogs and the power menu, at dialog.scrimOpacity; dark in a light theme too
    readonly property color scrim: root._color("scrim")
    // what is written on the scrim itself (the capture's hints and its "W × H", top → bottom)
    readonly property color scrimText: root._color("scrimText")
    // … and quieter: alt-tab's key hints, their text and their box
    readonly property color scrimHint: root._color("scrimHint")
    readonly property color scrimBorder: root._color("scrimBorder")
    readonly property color scrimValueTop: root._color("scrimValueTop")
    readonly property color scrimValueBottom: root._color("scrimValueBottom")
    // the overview's cover (overview.scrimOpacity): its text is the theme's, so in a light theme it is light
    readonly property color backdrop: root._color("backdrop")
  }

  // "dark" or "light": which one the theme is (`nagi theme apps` gives GTK the same)
  readonly property string scheme: root.tokens.scheme === "light" ? "light" : "dark"

  // The four roles: a font of Nagi's (its name as Qt registered it), or, in a theme of the
  // user's, one installed or a file of its folder (see _draw). A glyph the font hasn't
  // (kanji, arrows) comes from the others: Nagi's own are always loaded
  readonly property QtObject font: QtObject {
    readonly property string display: root._family("display")
    readonly property int displayWeight: root._num("font", "displayWeight")
    readonly property int displayBoldWeight: root._num("font", "displayBoldWeight")
    readonly property string text: root._family("text")
    readonly property int textWeight: root._num("font", "textWeight")
    readonly property int textMediumWeight: root._num("font", "textMediumWeight")
    readonly property string mono: root._family("mono")
    // small mono text (the menu's commands, section labels, key caps)
    readonly property string monoSmall: root._family("monoSmall")
    // the block bars (BlockMeter): always Departure Mono, their drawing depends on it
    readonly property string blocks: monoRegular.status === FontLoader.Ready ? monoRegular.name : "Departure Mono"
    // font.renderType "native" → Text.NativeRendering, "qt" → Text.QtRendering
    readonly property int renderType: root._renderType()
  }

  // Unknown or missing value → native (crisp greyscale glyphs at scale 1.5).
  function _renderType() {
    const v = root._str("font", "renderType")
    if (v === "qt") return Text.QtRendering
    if (v !== "native" && root.ok && root.drawn.real) console.warn("Theme: font.renderType \"" + v + "\" is not \"native\" or \"qt\", using native")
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

  // a level's bar (components/BlockMeter): blocks | bar | slider; of the last two, how thick the
  // line is and its corners, the knob's side and corners, and how tall the area that takes the
  // pointer is
  readonly property QtObject meter: QtObject {
    readonly property string style: Themes.METERS.indexOf(root._str("meter", "style")) >= 0 ? root._str("meter", "style") : "blocks"
    readonly property int height: root._num("meter", "height")
    readonly property int radius: root._num("meter", "radius")
    readonly property int knob: root._num("meter", "knob")
    readonly property int knobRadius: root._num("meter", "knobRadius")
    readonly property int hit: root._num("meter", "hit")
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
    readonly property string settings: root._layout("settings", ["plain", "akane"], ["plain", "akane"])
  }

  property var _layoutWarned: ({})

  // the value of layout.<key> that the pieces draw: `valid` are the names the theme format
  // knows, `drawn` the ones drawn now (the first is today's). Missing → today's, silently.
  function _layout(key, valid, drawn) {
    const g = root.tokens.layout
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
    readonly property bool enabled: root.tokens.motion ? root.tokens.motion.enabled === true : false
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
    // the overview: a window going to its new place; how long a refusal stays at the foot
    readonly property int overviewMove: root._num("motion", "overviewMove")
    readonly property int overviewNotice: root._num("motion", "overviewNotice")
    readonly property int layerCloseWait: root._num("motion", "layerCloseWait")
    readonly property int launcherCopied: root._num("motion", "launcherCopied")
    // after a drag that came back: the launcher takes its focus grab again this much later
    readonly property int launcherRegrab: root._num("motion", "launcherRegrab")
    readonly property int launcherUndo: root._num("motion", "launcherUndo")
    readonly property int captureHide: root._num("motion", "captureHide")
    readonly property int captureSettle: root._num("motion", "captureSettle")
    // a restarted shell (services/Startup.qml): what it holds to show whole, its wallpaper
    readonly property int shellSettle: root._num("motion", "shellSettle")
    readonly property int wallpaperIn: root._num("motion", "wallpaperIn")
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
    // how much of color.bg goes over the picture, so dark text reads on a dark one (0: none)
    readonly property real veil: root._num("lock", "veil")
    readonly property int offsetY: root._num("lock", "offsetY")
    // drawn behind the lock screen (layout.lock akane): a name of Nagi's (default/wallpapers/lock/<name>),
    // or the full path of a picture of the user's theme, once seen to be there; "": none
    readonly property string wallpaper: root.wantedLock === "" ? root._str("lock", "wallpaper")
      : root.foundLock === root.wantedLock ? root.wantedLock
      : root.baseTokens.lock && typeof root.baseTokens.lock.wallpaper === "string" ? root.baseTokens.lock.wallpaper : ""
    // it is a picture of the user theme's own folder: it wins over the wallpaper the user chose
    readonly property bool ownPicture: !!root.made && root.made.lockImage !== "" && root.foundLock === root.made.lockImage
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
    readonly property int accessoryIcon: root._num("launcher", "accessoryIcon")
    readonly property int bandInset: root._num("launcher", "bandInset")
    readonly property int markRadius: root._num("launcher", "markRadius")
    readonly property int listTop: root._num("launcher", "listTop")
    readonly property int heroInset: root._num("launcher", "heroInset")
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
    readonly property int footerGlyph: root._num("launcher", "footerGlyph")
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
    readonly property int selectGap: root._num("launcher", "selectGap")
    readonly property int inputWidth: root._num("launcher", "inputWidth")
    readonly property int heroHeight: root._num("launcher", "heroHeight")
    readonly property int heroSize: root._num("launcher", "heroSize")
    readonly property int heroMinSize: root._num("launcher", "heroMinSize")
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
    // the row of windows that can't be seen where they are, under the monitor's miniature: a
    // cell, its two lines of text, the gap above the row, between cells
    readonly property int asideWidth: root._num("overview", "asideWidth")
    readonly property int asideHeight: root._num("overview", "asideHeight")
    readonly property int asideLabel: root._num("overview", "asideLabel")
    readonly property int asideGap: root._num("overview", "asideGap")
    readonly property int asideSpacing: root._num("overview", "asideSpacing")
    // how wide the strip that takes hold of an edge between two windows is
    readonly property int edgeGrab: root._num("overview", "edgeGrab")
    // a window's name, from its picture's edges
    readonly property int labelInset: root._num("overview", "labelInset")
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
      let parsed = null
      try {
        parsed = JSON.parse(text())
      } catch (e) {
        root._fail("invalid JSON in " + path + ": " + e.message)
        return
      }
      root.baseTokens = parsed
      root.ok = true
      if (root.usingFallback) {
        console.warn("Theme: using fallback theme (magenta backgrounds, black text) until " + root.activePath + " is fixed")
      } else {
        if (!root.everLoaded) console.info("Theme: loaded " + path)
        root.everLoaded = true
      }
    }

    onLoadFailed: error => root._fail("can't read " + path + ": " + FileViewError.toString(error))
  }

  // the chosen theme of the user's: live on save; deleted while in use, the choice is made again
  FileView {
    id: userFile
    path: root.userActive ? root.userDirOf + "/theme.json" : ""
    blockLoading: true
    blockAllReads: true
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoadFailed: if (root.userActive) Qt.callLater(() => root.picks++)
  }

  // a theme folder that appears (the one chosen, made again)
  FileView {
    path: root.userThemesDir
    watchChanges: true
    printErrors: false
    onFileChanged: root.picks++
  }

  Process {
    id: imageProbe
    property var asked: ["", ""]     // the wallpaper's, the lock screen's ("": none wanted)
    command: ["sh", "-c", 'for f; do [ -f "$f" ] && echo yes || echo no; done', "nagi-pictures"].concat(asked)
    stdout: StdioCollector { id: imageAnswer }
    onExited: {
      const there = imageAnswer.text.split("\n")
      const what = ["wallpaper", "lock picture"]
      const found = asked.map((f, i) => {
        if (f !== "" && there[i] !== "yes") console.warn("Theme: " + root.name + ": no picture " + f + ": the base's " + what[i])
        return there[i] === "yes" ? f : ""
      })
      root.foundImage = found[0]
      root.foundLock = found[1]
      // the theme changed while it was asked
      if (root.made && (root.made.image !== asked[0] || root.wantedLock !== asked[1])) root._lookForPictures()
    }
  }

  // a theme asked for, read once to know that it exists (blocking)
  Component {
    id: peek
    FileView {
      blockLoading: true
      printErrors: false
    }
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
      onAppearanceChanged: root._repick()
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

  function _family(role) {
    const family = root.drawn.fonts[role] || ""
    const file = root._bundled[family]
    return file && file.status === FontLoader.Ready ? file.name : family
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
    readonly property int itemHeight: root._num("settings", "itemHeight")
    readonly property int itemPaddingX: root._num("settings", "itemPaddingX")
    readonly property int itemIconGap: root._num("settings", "itemIconGap")
    readonly property int contentPaddingX: root._num("settings", "contentPaddingX")
    readonly property int contentPaddingY: root._num("settings", "contentPaddingY")
    readonly property int titleSize: root._num("settings", "titleSize")
    readonly property int titleGap: root._num("settings", "titleGap")
    readonly property int commandGap: root._num("settings", "commandGap")
    readonly property int sectionGap: root._num("settings", "sectionGap")
    readonly property int sectionTitleGap: root._num("settings", "sectionTitleGap")
    readonly property int fadeHeight: root._num("settings", "fadeHeight")
    readonly property int overFade: root._num("settings", "overFade")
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
    readonly property int pickerWidth: root._num("settings", "pickerWidth")   // LayoutPicker
    readonly property int appIcon: root._num("settings", "appIcon")            // an app in a select
    readonly property int footerGap: root._num("settings", "footerGap")
    readonly property int flash: root._num("settings", "flash")
    readonly property int listPad: root._num("settings", "listPad")
    readonly property int headlineTop: root._num("settings", "headlineTop")
    readonly property int headlineSize: root._num("settings", "headlineSize")
    readonly property int headlineSmallSize: root._num("settings", "headlineSmallSize")
    readonly property int headlineHeight: root._num("settings", "headlineHeight")
    readonly property int levelNumberSize: root._num("settings", "levelNumberSize")
    readonly property int levelBlockSize: root._num("settings", "levelBlockSize")
    readonly property int levelMeterWidth: root._num("settings", "levelMeterWidth")
    readonly property int levelColumn: root._num("settings", "levelColumn")
    readonly property int listRowHeight: root._num("settings", "listRowHeight")
    readonly property int spin: root._num("settings", "spin")
    readonly property int noticeHold: root._num("settings", "noticeHold")
    readonly property int thumbWidth: root._num("settings", "thumbWidth")
    readonly property int thumbHeight: root._num("settings", "thumbHeight")
    readonly property int thumbGap: root._num("settings", "thumbGap")
    readonly property int screenMargin: root._num("settings", "screenMargin")
    readonly property real offOpacity: root._num("settings", "offOpacity")
    readonly property int checkSize: root._num("settings", "checkSize")
    readonly property int tableRowHeight: root._num("settings", "tableRowHeight")
    readonly property int tableHeadHeight: root._num("settings", "tableHeadHeight")
    readonly property int tableGap: root._num("settings", "tableGap")
    readonly property int tableStackBelow: root._num("settings", "tableStackBelow")
    readonly property int aliasWidth: root._num("settings", "aliasWidth")
    readonly property int aliasNarrowWidth: root._num("settings", "aliasNarrowWidth")
    readonly property int hotkeyWidth: root._num("settings", "hotkeyWidth")
    readonly property int hotkeyNarrowWidth: root._num("settings", "hotkeyNarrowWidth")
    readonly property int promptWidth: root._num("settings", "promptWidth")          // a button row's text box
    readonly property int heroTop: root._num("settings", "heroTop")
    readonly property int heroSymbol: root._num("settings", "heroSymbol")
    readonly property int heroSize: root._num("settings", "heroSize")
    readonly property int heroGap: root._num("settings", "heroGap")
    readonly property int heroBottom: root._num("settings", "heroBottom")
    readonly property int sidebarPaddingX: root._num("settings", "sidebarPaddingX")
    readonly property int sidebarPaddingY: root._num("settings", "sidebarPaddingY")
    readonly property int itemGap: root._num("settings", "itemGap")
    readonly property int itemSize: root._num("settings", "itemSize")
    readonly property int markGap: root._num("settings", "markGap")
    readonly property int searchHeight: root._num("settings", "searchHeight")
    readonly property int searchPaddingX: root._num("settings", "searchPaddingX")
    readonly property int searchGap: root._num("settings", "searchGap")
    readonly property int searchIcon: root._num("settings", "searchIcon")
    readonly property int userTop: root._num("settings", "userTop")
    readonly property int userBottom: root._num("settings", "userBottom")
    readonly property int userGap: root._num("settings", "userGap")
    readonly property int avatarSize: root._num("settings", "avatarSize")
    readonly property int avatarGlyph: root._num("settings", "avatarGlyph")
    readonly property int userSize: root._num("settings", "userSize")
    readonly property int hostSize: root._num("settings", "hostSize")
    readonly property int groupSize: root._num("settings", "groupSize")
    readonly property int groupTop: root._num("settings", "groupTop")
    readonly property int groupBottom: root._num("settings", "groupBottom")
    readonly property int dividerGap: root._num("settings", "dividerGap")
    readonly property int tileSize: root._num("settings", "tileSize")
    readonly property int tileRadius: root._num("settings", "tileRadius")
    readonly property int tileGlyph: root._num("settings", "tileGlyph")
    readonly property real tileStroke: root._num("settings", "tileStroke")
    readonly property int columnWidth: root._num("settings", "columnWidth")
    readonly property int titleHeight: root._num("settings", "titleHeight")
    readonly property int kanjiSize: root._num("settings", "kanjiSize")
    readonly property int sectionTitleSize: root._num("settings", "sectionTitleSize")
    readonly property int rowSpacing: root._num("settings", "rowSpacing")
    readonly property int rowSize: root._num("settings", "rowSize")
    readonly property int detailSize: root._num("settings", "detailSize")
    readonly property int detailGap: root._num("settings", "detailGap")
    readonly property int leadGap: root._num("settings", "leadGap")
    readonly property int controlSize: root._num("settings", "controlSize")
    readonly property int chevronSize: root._num("settings", "chevronSize")
    readonly property int chevronGap: root._num("settings", "chevronGap")
    readonly property real chevronStroke: root._num("settings", "chevronStroke")
    readonly property int buttonHeight: root._num("settings", "buttonHeight")
    readonly property int buttonPaddingX: root._num("settings", "buttonPaddingX")
    readonly property int buttonSize: root._num("settings", "buttonSize")
    readonly property int switchWidth: root._num("settings", "switchWidth")
    readonly property int switchHeight: root._num("settings", "switchHeight")
    readonly property int keysGap: root._num("settings", "keysGap")
    readonly property int segmentPaddingX: root._num("settings", "segmentPaddingX")
    readonly property int resultHeight: root._num("settings", "resultHeight")
    readonly property int leadWidth: root._num("settings", "leadWidth")
    readonly property int leadHeight: root._num("settings", "leadHeight")
    readonly property int themeWidth: root._num("settings", "themeWidth")
    readonly property int themeHeight: root._num("settings", "themeHeight")
    readonly property int themeGap: root._num("settings", "themeGap")
    readonly property int themeLabelGap: root._num("settings", "themeLabelGap")
    readonly property int themeBorder: root._num("settings", "themeBorder")
    readonly property int themeOffset: root._num("settings", "themeOffset")
    readonly property int miniBar: root._num("settings", "miniBar")
    readonly property int miniInset: root._num("settings", "miniInset")
    readonly property int miniCard: root._num("settings", "miniCard")
    readonly property int miniNumber: root._num("settings", "miniNumber")
    readonly property int miniMeter: root._num("settings", "miniMeter")
    readonly property int miniMeterThin: root._num("settings", "miniMeterThin")
    readonly property int miniLine: root._num("settings", "miniLine")
    readonly property int miniGap: root._num("settings", "miniGap")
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
