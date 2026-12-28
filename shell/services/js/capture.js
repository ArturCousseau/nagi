// Screen capture and recording, the pure part: arguments, file names, geometry, the
// recorder's command line and the recording's state file. bin/nagi calls it through
// bin/nagi-capture.mjs; docs/agents/capture.md. Plain JS, no Qt globals, no imports.

var CAPTURE_MODES = ["region", "window", "screen"]
var RECORD_MODES = ["region", "screen"]
var RECORDERS = ["gpu-screen-recorder", "wf-recorder"]
var PACKAGES = {
  "grim": "grim",
  "slurp": "slurp",
  "satty": "satty",
  "wl-copy": "wl-clipboard",
  "notify-send": "libnotify",
  "gpu-screen-recorder": "gpu-screen-recorder",
  "wf-recorder": "wf-recorder",
  "hyprctl": "hyprland",
  "jq": "jq",
  "mpv": "mpv",
  "pactl": "libpulse"
}

function missingMessage(cmd) {
  return "needs '" + cmd + "' (not in PATH; package: " + (PACKAGES[cmd] || cmd) + ")"
}

// ── geometry ────────────────────────────────────────────────────────────

// "X,Y WxH" (slurp's and grim's form; X and Y may be negative) → { x, y, w, h } or null
function parseGeometry(text) {
  const m = /^\s*(-?\d+),(-?\d+) +(\d+)x(\d+)\s*$/.exec(String(text || ""))
  if (!m) return null
  const g = { x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]) }
  return g.w > 0 && g.h > 0 ? g : null
}

function formatGeometry(g) { return g.x + "," + g.y + " " + g.w + "x" + g.h }

// gpu-screen-recorder's -region form
function gsrRegion(g) { return g.w + "x" + g.h + "+" + g.x + "+" + g.y }

// a client of `hyprctl -j clients` / `activewindow`, with `hyprctl -j monitors`
// → { geometry } or { error }. Only what is on screen can be captured.
function windowTarget(client, monitors) {
  if (!client || !client.address) return { error: "no window to capture" }
  const ws = client.workspace ? client.workspace.id : undefined
  const shown = (monitors || []).some(m =>
    (m.activeWorkspace && m.activeWorkspace.id === ws) ||
    (m.specialWorkspace && m.specialWorkspace.id === ws && ws !== 0))
  if (client.hidden || client.mapped === false || !shown)
    return { error: "window " + client.address + " is not on screen" }
  if (!client.at || !client.size || !(client.size[0] > 0) || !(client.size[1] > 0))
    return { error: "window " + client.address + " has no size" }
  return { geometry: formatGeometry({ x: client.at[0], y: client.at[1], w: client.size[0], h: client.size[1] }) }
}

// the named monitor, else the focused one → { output } or { error }
function monitorTarget(monitors, name) {
  const list = monitors || []
  const m = list.find(x => name ? x.name === name : x.focused)
  if (m) return { output: m.name }
  const names = list.map(x => x.name).join(", ")
  return { error: name ? "no monitor '" + name + "' (there is: " + names + ")" : "no focused monitor" }
}

// ── arguments ───────────────────────────────────────────────────────────

// walks args; flags: name → option key; values: name → option key (takes the next arg)
function readArgs(args, o, flags, values) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (Object.prototype.hasOwnProperty.call(flags, a)) o[flags[a][0]] = flags[a][1]
    else if (Object.prototype.hasOwnProperty.call(values, a)) {
      if (i + 1 >= args.length || args[i + 1] === "") return a + " needs a value"
      o[values[a]] = args[++i]
    } else return "unknown option '" + a + "'"
  }
  return ""
}

function onlyFor(o, key, flag, mode) {
  return o[key] !== "" && o.mode !== mode ? flag + " is only for " + mode : ""
}

const CAPTURE_USAGE = "usage: nagi capture region|window|screen [--geometry \"X,Y WxH\"] [--address 0x…] [--output <monitor>] [--delay <s>] [--copy|--no-copy] [--no-save] [--edit] [--frozen <dir>] [--opened <monitor>:<ws>@<time>] [--confirmed <monitor>:<ws>@<epoch ms>] | ui [region|window|screen] [--record] [--audio] [--mic] [--freeze|--no-freeze] | config get|set … | cancel | folder"

function parseCapture(args) {
  const mode = args[0] || ""
  if (mode === "folder" || mode === "cancel") return args.length === 1 ? { mode: mode } : { error: CAPTURE_USAGE }
  if (mode === "ui") return parseUi(args.slice(1))
  if (CAPTURE_MODES.indexOf(mode) < 0) return { error: CAPTURE_USAGE }
  // copy null: as configured (settings.json capture.copy; with --no-save: yes)
  const o = { mode: mode, geometry: "", address: "", output: "", delay: "", copy: null, save: true, edit: false, frozen: "", opened: "", confirmed: "", confirmedAt: "" }
  let err = readArgs(args.slice(1), o,
    { "--copy": ["copy", true], "--no-copy": ["copy", false], "--no-save": ["save", false], "--edit": ["edit", true] },
    { "--geometry": "geometry", "--address": "address", "--output": "output", "--delay": "delay", "--frozen": "frozen", "--opened": "opened", "--confirmed": "confirmedAt" })
  // a window's rectangle, as the selection layer showed it: what is shot, even if the window goes
  err = err || (o.mode === "window" && o.address !== "" ? "" : onlyFor(o, "geometry", "--geometry", "region")) || onlyFor(o, "address", "--address", "window") ||
    onlyFor(o, "output", "--output", "screen")
  if (!err && o.geometry !== "") {
    const g = parseGeometry(o.geometry)
    if (g) o.geometry = formatGeometry(g)
    else err = "bad geometry '" + o.geometry + "' (\"X,Y WxH\")"
  }
  if (!err && o.address !== "" && !/^0x[0-9a-fA-F]+$/.test(o.address)) err = "bad address '" + o.address + "' (0x…)"
  err = err || delayError(o.delay)
  // a frozen frame is cut by rectangle or by monitor, and was taken before any delay
  if (!err && o.frozen !== "" && (mode === "window" || (mode === "region" && o.geometry === "") || o.delay !== ""))
    err = "--frozen goes with region --geometry or screen, without --delay"
  // 43a: where the selection layer opened (only for the log)
  if (!err && o.opened !== "" && !parseOpened(o.opened)) err = "bad --opened '" + o.opened + "' (<monitor>:<ws>@HH:MM:SS.mmm)"
  // when and where it was confirmed; the command goes on with the time alone
  if (!err && o.confirmedAt !== "") {
    const c = parseConfirmed(o.confirmedAt)
    if (c) o.confirmed = String(c.at)
    else err = "bad --confirmed '" + o.confirmedAt + "' (<monitor>:<ws>@<epoch ms>)"
  }
  if (!err && o.copy === false && !o.save && !o.edit) err = "--no-copy with --no-save: nothing would be left of the capture"
  return err ? { error: err } : o
}

// the selection layer's opening, as the shell passes it: "<monitor>:<ws id>@HH:MM:SS.mmm"
function parseOpened(v) {
  const m = /^([A-Za-z0-9._-]+):(-?\d+)@(\d\d:\d\d:\d\d\.\d{3})$/.exec(v || "")
  return m ? { monitor: m[1], workspace: Number(m[2]), at: m[3] } : null
}

// the moment it was confirmed: "<monitor>:<ws id>@<epoch ms>"
function parseConfirmed(v) {
  const m = /^([A-Za-z0-9._-]+):(-?\d+)@(\d{13})$/.exec(v || "")
  return m ? { monitor: m[1], workspace: Number(m[2]), at: Number(m[3]) } : null
}

function formatOpened(monitor, workspace, at) {
  return monitor + ":" + workspace + "@" + at
}

// epoch ms as local HH:MM:SS.mmm (the log's clock)
function clockOf(ms) {
  const d = new Date(Number(ms))
  const two = n => (n < 10 ? "0" : "") + n
  const ms3 = d.getMilliseconds()
  return two(d.getHours()) + ":" + two(d.getMinutes()) + ":" + two(d.getSeconds()) + "." + (ms3 < 10 ? "00" : ms3 < 100 ? "0" : "") + ms3
}

function delayError(d) {
  if (d === "" || (/^\d+(\.\d+)?$/.test(d) && Number(d) <= 3600)) return ""
  return "bad delay '" + d + "' (seconds, 0–3600)"
}

const RECORD_USAGE = "usage: nagi record region|screen [--geometry \"X,Y WxH\"] [--output <monitor>] [--audio] [--mic] [--camera] [--delay <s>] | stop | pause | resume | discard | confirm-discard | status [--json] | folder"

var RECORD_ACTIONS = ["stop", "pause", "resume", "discard", "confirm-discard", "folder"]

function parseRecord(args) {
  const first = args[0] || ""
  if (RECORD_ACTIONS.indexOf(first) >= 0) return args.length === 1 ? { action: first } : { error: RECORD_USAGE }
  if (first === "status") {
    if (args.length > 2 || (args.length === 2 && args[1] !== "--json")) return { error: RECORD_USAGE }
    return { action: "status", json: args.length === 2 }
  }
  if (RECORD_MODES.indexOf(first) < 0) return { error: RECORD_USAGE }
  const o = { action: "start", mode: first, geometry: "", output: "", delay: "", audio: false, mic: false, camera: false }
  let err = readArgs(args.slice(1), o, { "--audio": ["audio", true], "--mic": ["mic", true], "--camera": ["camera", true] },
    { "--geometry": "geometry", "--output": "output", "--delay": "delay" })
  err = err || onlyFor(o, "geometry", "--geometry", "region") || onlyFor(o, "output", "--output", "screen")
  if (!err && o.geometry !== "") {
    const g = parseGeometry(o.geometry)
    if (g) o.geometry = formatGeometry(g)
    else err = "bad geometry '" + o.geometry + "' (\"X,Y WxH\")"
  }
  err = err || delayError(o.delay)
  return err ? { error: err } : o
}

// ── files ───────────────────────────────────────────────────────────────

// stamp: "2026-12-04_14-03-27" (local time); n: 1, 2… when the name is taken
function fileName(kind, stamp, n) {
  const ext = kind === "recording" ? ".mp4" : ".png"
  return kind + "-" + stamp + (n > 1 ? "-" + n : "") + ext
}

// where satty writes: next to the capture, which stays as it was. n: the edit's number, 2… for
// the ones after the first (satty writes over what is there)
function editedName(path, n) {
  return String(path).replace(/(\.[^./]*)?$/, ext => "-edited" + (n > 1 ? "-" + n : "") + (ext || ".png"))
}

// where files go: the override (NAGI_*_DIR, tests), else the configured folder (settings.json
// capture.*; "~/" is home), else <xdg folder>/<sub>. xdg-user-dir answers $HOME for a folder
// that isn't set up: then ~/Pictures, ~/Videos
function mediaDir(override, configured, xdg, home, fallback, sub) {
  if (override) return override
  const strip = s => String(s || "").replace(/\/+$/, "")
  const own = String(configured || "")
  if (own === "~" || own.indexOf("~/") === 0) return strip(strip(home) + own.slice(1))
  if (own.charAt(0) === "/") return strip(own) || "/"
  const base = strip(xdg) !== "" && strip(xdg) !== strip(home) ? strip(xdg) : strip(home) + "/" + fallback
  return base + "/" + sub
}

// ── configuration (`nagi capture config`) ───────────────────────────────

var CONFIG = {
  "folder": { key: "capture.folder", folder: "captures" },
  "recordings-folder": { key: "capture.recordingsFolder", folder: "recordings" },
  "copy": { key: "capture.copy" },
  "copy-recordings": { key: "capture.recordingCopy" },
  "freeze": { key: "capture.freeze" },
  "camera": { key: "capture.camera" },
  "camera-device": { key: "capture.cameraDevice", text: true },
  "camera-corner": { key: "capture.cameraCorner", text: true },
  "camera-size": { key: "capture.cameraSize", text: true },
  "camera-mirror": { key: "capture.cameraMirror" }
}
const CONFIG_USAGE = "usage: nagi capture config get [<key>] [--json] | set <key> <value|default> [--json] (keys: " + Object.keys(CONFIG).join(", ") + ")"

function parseConfig(args) {
  const rest = args.filter(a => a !== "--json")
  const o = { json: rest.length !== args.length, action: rest[0] || "", key: rest[1] || "", value: rest.length > 2 ? rest[2] : "" }
  const known = Object.prototype.hasOwnProperty.call(CONFIG, o.key)
  if (o.action === "get" && rest.length <= 2 && (o.key === "" || known)) return o
  if (o.action === "set" && rest.length === 3 && known) return o
  return { error: CONFIG_USAGE }
}

// a file as a clipboard's text/uri-list (a recording: file managers paste the file)
function fileUri(path) {
  return "file://" + String(path).split("/").map(p => encodeURIComponent(p)).join("/")
}

// ── debug log ($XDG_STATE_HOME/nagi/capture.log) ────────────────────────

// one line per capture: what was asked, where it fell, what each of those monitors showed
// and where the pixels came from. Never anything of the image or a window's title.
// e: { time, kind: shot|record, mode, geometry, output, source: fresh|frozen, frameAt },
// monitors: `hyprctl -j monitors` (frozen: as when the frame was taken)
function logLine(e, monitors) {
  const g = parseGeometry(e.geometry || "")
  const hit = (monitors || []).filter(m => e.output ? m.name === e.output : g && overlap(g, logicalRect(m)))
  const seen = hit.map(m => m.name + " ws " + (m.activeWorkspace ? m.activeWorkspace.id : "?") +
    (m.specialWorkspace && m.specialWorkspace.id ? " special " + m.specialWorkspace.id : "") + " scale " + m.scale)
  const focused = (monitors || []).find(m => m.focused)
  return [e.time, e.kind, e.mode, "region " + (e.geometry || (e.output ? "whole " + e.output : "?")),
    "on " + (seen.join(", ") || "no monitor"), "focused " + (focused ? focused.name : "?"),
    "source " + e.source + (e.source === "frozen" ? " (frame of " + e.frameAt + ")" : "")].concat(logTiming(e), logTail(e)).join(" | ")
}

// 43a, "an image of another workspace": where the layer opened (monitor, workspace, when), when it was
// confirmed and on which workspace ("asked" for a command: no layer), when grim was started and had the
// image (fresh), how long after, and when the last workspace switch before it was over (the settle
// file). What the image shows is the "on" of the line. No window names
function logTiming(e) {
  const t = []
  const o = parseOpened(e.opened)
  if (o) t.push("opened " + o.monitor + " ws " + o.workspace + " at " + o.at)
  const c = parseConfirmed(e.confirmedAt)
  if (Number(e.confirmed) > 0 && (c || Number(e.imageStart) > 0)) t.push((c ? "confirmed " + c.monitor + " ws " + c.workspace : "asked") + " at " + clockOf(e.confirmed) +
    (Number(e.imageEnd) > 0 ? " (" + (Number(e.imageEnd) - Number(e.confirmed)) + " ms later)" : ""))
  if (Number(e.imageStart) > 0) t.push("image " + clockOf(e.imageStart) + (Number(e.imageEnd) > 0 ? "-" + clockOf(e.imageEnd) : "") +
    (e.again ? " (taken again: a switch got into the first)" : ""))
  if (Number(e.settled) > 0) t.push("switch over " + clockOf(e.settled) +
    (Number(e.imageEnd) > 0 && Number(e.imageEnd) < Number(e.settled)
      ? Number(e.switched) >= Number(e.imageEnd) ? " (it began after the image)" : " (AFTER the image)" : ""))
  return t
}

// 38b: what was made and what went where, as short hashes (sha256, 12 hex): the file and its
// path, the frame it was cut from (frozen: the frames of the selection's start, fresh: grim's
// own output, so the file), what the notice previews. Only when e has them. Never the image.
function logTail(e) {
  const t = []
  if (e.file) t.push("file " + e.file + " sha " + (e.fileHash || "?"))
  if (e.frameHash) t.push("frame " + e.frameHash + (e.frameDir ? " " + e.frameDir : ""))
  if (e.previewHash) t.push("preview " + e.previewHash)
  if (e.camera) t.push("camera " + e.camera)
  return t
}

// the clipboard read back after wl-copy (a later line, same file): "match" when it holds what
// was copied. A "DIFFERENT" there is the first thing to look at when a paste is the wrong picture.
// newer: another capture was copied since, so something else there is right
function clipLine(time, file, copiedHash, readHash, newer) {
  const same = !!readHash && readHash === copiedHash
  return [time, "clipboard", "file " + file, "copied " + copiedHash, "read back " + (readHash || "nothing"),
    same ? "match" : newer ? "newer capture" : "DIFFERENT"].join(" | ")
}

// ── frozen frames ───────────────────────────────────────────────────────

function overlap(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y)
  const w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y
  return w > 0 && h > 0 ? { x: x, y: y, w: w, h: h } : null
}

// how `geometry` is cut out of the frames, as grim composes a rectangle: at the greatest
// scale of the monitors under it. frames: [{ name, x, y, w, h (logical), pw, ph (pixels) }]
// → { w, h, pieces: [{ name, dx, dy, dw, dh (in the result), sx, sy, step (in the frame) }] }
// or { error }
function cropPlan(frames, geometry) {
  const g = parseGeometry(geometry)
  if (!g) return { error: "bad geometry '" + geometry + "'" }
  const under = (frames || []).map(f => ({ f: f, o: overlap(g, f) })).filter(p => p.o)
  if (under.length === 0) return { error: "the region is on no monitor" }
  const scale = Math.max(...under.map(p => p.f.pw / p.f.w))
  const pieces = under.map(p => {
    const s = p.f.pw / p.f.w
    const dx = Math.round((p.o.x - g.x) * scale), dy = Math.round((p.o.y - g.y) * scale)
    return { name: p.f.name, dx: dx, dy: dy,
      dw: Math.round((p.o.x + p.o.w - g.x) * scale) - dx, dh: Math.round((p.o.y + p.o.h - g.y) * scale) - dy,
      sx: (p.o.x - p.f.x) * s, sy: (p.o.y - p.f.y) * s, step: s / scale }
  })
  // grim cuts a fraction of a pixel off the size
  return { w: Math.floor(g.w * scale), h: Math.floor(g.h * scale), pieces: pieces }
}

// ── recorder ────────────────────────────────────────────────────────────

// which recorder runs. have: { name: bool }. Nested: recording is refused unless
// allowNested (NAGI_ALLOW_NESTED_RECORD=1), and then only wf-recorder (it records the
// nested output): gpu-screen-recorder reads the real monitors (KMS), whatever
// WAYLAND_DISPLAY says.
function pickRecorder(forced, nested, have, allowNested) {
  if (forced && RECORDERS.indexOf(forced) < 0) return { error: "NAGI_RECORDER: '" + forced + "' (" + RECORDERS.join(" or ") + ")" }
  if (nested && forced === "gpu-screen-recorder")
    return { error: "nested: gpu-screen-recorder would record the real screen; it is always refused here" }
  if (nested && !allowNested)
    return { error: "nested: recording is refused (NAGI_ALLOW_NESTED_RECORD=1 allows wf-recorder on the nested output; tests use a fake recorder)" }
  const order = forced ? [forced] : nested ? ["wf-recorder"] : RECORDERS
  const name = order.find(r => have[r])
  if (name) return { name: name }
  return { error: order.map(missingMessage).join(", or ") }
}

// ── the camera (38b, 38c) ───────────────────────────────────────────────
// A window of its own (mpv, app id CAMERA_APP_ID), above the others and draggable: it is in the
// recording because it is part of the screen. Nothing of it is drawn by the recorder.

var CAMERA_APP_ID = "nagi-camera"
var CAMERA_CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"]
// the window's width as a percentage of the monitor's (its height follows the camera's aspect)
var CAMERA_SIZES = { small: 15, medium: 25 }
// distance from the monitor's (or the region's) edges, logical px
var CAMERA_MARGIN = 24

// what a settings file holds → a valid camera setup (anything wrong: the default)
function cameraSetup(s) {
  s = s || {}
  return {
    device: /^\/dev\/video[0-9]+$/.test(s.device || "") ? s.device : "",
    corner: CAMERA_CORNERS.indexOf(s.corner) >= 0 ? s.corner : "bottom-right",
    size: Object.prototype.hasOwnProperty.call(CAMERA_SIZES, s.size) ? s.size : "small",
    mirror: s.mirror === true
  }
}

// the window's width in logical px for a monitor of width w
function cameraWidth(size, w) {
  const p = CAMERA_SIZES[Object.prototype.hasOwnProperty.call(CAMERA_SIZES, size) ? size : "small"]
  return Math.max(120, Math.round(Number(w) * p / 100))
}

// mpv's command line (without the binary): the source is "av://v4l2:/dev/video0" or, in tests,
// whatever NAGI_CAMERA_SOURCE says. Low latency, no border, no controls, the video's own aspect
// (mpv sizes the window to the video; autofit gives the width), Esc / q close it.
// o: { source, size ("small" | "medium"), monitorWidth (logical px), mirror, inputConf }
function cameraMpvArgv(o) {
  const a = [
    "--no-config", "--profile=low-latency", "--untimed", "--no-cache", "--no-audio",
    "--no-border", "--no-osc", "--no-osd-bar", "--osd-level=0", "--really-quiet", "--no-terminal",
    "--keepaspect-window", "--idle=no", "--no-input-default-bindings",
    "--no-input-builtin-bindings", "--window-dragging=yes",
    "--wayland-app-id=" + CAMERA_APP_ID, "--title=" + CAMERA_APP_ID,
    "--autofit=" + cameraWidth(o.size, o.monitorWidth), "--input-conf=" + o.inputConf
  ]
  if (o.mirror) a.push("--vf=hflip")
  a.push(o.source)
  return { argv: a }
}

// mpv's input.conf: a left press is left alone so mpv's own window dragging takes it; Esc and q
// close the window, through `nagi capture camera close` (nagi: its path), which first reads where
// the window is
function cameraInputConf(nagi) {
  const close = nagi ? 'run "' + String(nagi).replace(/(["\\])/g, "\\$1") + '" capture camera close' : "quit"
  return ["MBTN_LEFT ignore", "ESC " + close, "q " + close, "CLOSE_WIN " + close].join("\n") + "\n"
}

// the source mpv reads for a /dev/videoN
function cameraSource(device) {
  return "av://v4l2:" + device
}

// where the window goes when it opens. monitors: Hyprland's (name, x, y, width, height, scale,
// transform; focused); saved: the remembered { "<monitor>": { x, y } } (offsets from the
// monitor's corner, logical px); o: { monitor (name), area ({x,y,w,h}, global logical: a region
// being recorded, or null), corner, win: { w, h } } → { x, y, monitor } global logical, always inside it
function cameraPlace(monitors, saved, o) {
  const list = (monitors || []).map(m => {
    const rot = (Number(m.transform) || 0) % 2 === 1
    const sc = Number(m.scale) || 1
    return { name: m.name, x: m.x, y: m.y, w: (rot ? m.height : m.width) / sc, h: (rot ? m.width : m.height) / sc,
      focused: !!m.focused }
  })
  const mon = list.find(m => m.name === o.monitor) || list.find(m => m.focused) || list[0]
  if (!mon) return null
  const win = o.win || { w: 0, h: 0 }
  const clamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)))
  const r = o.area && o.area.w > 0 && o.area.h > 0 ? o.area : null
  const corner = () => {
    const a = r || { x: mon.x, y: mon.y, w: mon.w, h: mon.h }
    return { x: o.corner.endsWith("right") ? a.x + a.w - win.w - CAMERA_MARGIN : a.x + CAMERA_MARGIN,
      y: o.corner.startsWith("bottom") ? a.y + a.h - win.h - CAMERA_MARGIN : a.y + CAMERA_MARGIN }
  }
  const s = saved && saved[mon.name]
  let x, y
  if (s && isFinite(s.x) && isFinite(s.y)) {
    x = mon.x + s.x
    y = mon.y + s.y
    // recording a region: a remembered place outside it would leave the camera out of the video,
    // so this time the region's corner (the remembered place is kept, see the supervisor)
    if (r && (x < r.x || y < r.y || x + win.w > r.x + r.w || y + win.h > r.y + r.h)) ({ x, y } = corner())
  } else {
    ({ x, y } = corner())
  }
  return { x: clamp(x, mon.x, Math.max(mon.x, mon.x + mon.w - win.w)),
    y: clamp(y, mon.y, Math.max(mon.y, mon.y + mon.h - win.h)), monitor: mon.name }
}

// the window as Hyprland reports it ({ at: [x, y], size: [w, h] }) → the new remembered map:
// the monitor holding the window's centre gets its offset. Nothing changes when none does.
function cameraRemember(monitors, saved, win) {
  const out = Object.assign({}, saved || {})
  if (!win || !win.at || !win.size) return out
  const cx = win.at[0] + win.size[0] / 2, cy = win.at[1] + win.size[1] / 2
  for (const m of monitors || []) {
    const rot = (Number(m.transform) || 0) % 2 === 1
    const sc = Number(m.scale) || 1
    const w = (rot ? m.height : m.width) / sc, h = (rot ? m.width : m.height) / sc
    if (cx >= m.x && cx < m.x + w && cy >= m.y && cy < m.y + h) {
      out[m.name] = { x: Math.round(win.at[0] - m.x), y: Math.round(win.at[1] - m.y) }
      break
    }
  }
  return out
}

// `/sys/class/video4linux/*` entries → the cameras: [{ value: "/dev/video0", label: "Name" }].
// entries: [{ node: "video0", name, index }]; index 0 is the capture node of a device (the
// others of it are metadata). Nothing here opens a device.
function cameraList(entries) {
  return (entries || []).filter(e => /^video[0-9]+$/.test(e.node || "") && String(e.index) === "0")
    .sort((a, b) => Number(a.node.slice(5)) - Number(b.node.slice(5)))
    .map(e => ({ value: "/dev/" + e.node, label: (e.name || e.node).trim() + " (" + e.node + ")" }))
}

// why this region can't be recorded, or "". Both recorders take one monitor's picture: a region over
// two would lose a part (gpu-screen-recorder) or not start (wf-recorder)
function recordRegionError(geometry, monitors) {
  const g = parseGeometry(geometry)
  if (!g) return "no region to record"
  const on = (monitors || []).filter(m => overlap(g, logicalRect(m)))
  if (on.length === 0) return "the region is on no monitor"
  if (on.length > 1) return "the region is on two monitors (" + on.map(m => m.name).join(" and ") + "): a recording takes one. Draw it inside one of them"
  return ""
}

// o: { mode, geometry, output, audio, mic, file, sink, source } (sink / source: the default
// PipeWire devices, only wf-recorder needs their names) → { argv } or { error }. The camera is
// not here: it is a window of its own (38c)
function recorderArgv(recorder, o) {
  const g = o.mode === "region" ? parseGeometry(o.geometry) : null
  if (o.mode === "region" && !g) return { error: "no region to record" }
  if (recorder === "gpu-screen-recorder") {
    const a = [recorder, "-w", g ? "region" : o.output].concat(g ? ["-region", gsrRegion(g)] : [])
    a.push("-f", "60")
    const inputs = (o.audio ? ["default_output"] : []).concat(o.mic ? ["default_input"] : [])
    if (inputs.length) a.push("-a", inputs.join("|"))
    a.push("-o", o.file)
    return { argv: a }
  }
  if (o.audio && o.mic) return { error: "wf-recorder records one audio source: --audio or --mic (both need gpu-screen-recorder)" }
  const a = [recorder, "-x", "yuv420p"].concat(g ? ["-g", formatGeometry(g)] : ["-o", o.output])
  // yuv420p has no odd sizes (the encoder refuses them): a last odd pixel is left out
  a.push("-F", "crop=trunc(iw/2)*2:trunc(ih/2)*2")
  if (o.audio || o.mic) {
    const dev = o.audio ? (o.sink ? o.sink + ".monitor" : "") : o.source
    if (!dev) return { error: "no default audio " + (o.audio ? "output" : "input") }
    a.push("--audio=" + dev)
  }
  a.push("-f", o.file)
  return { argv: a }
}

// ── state ($XDG_STATE_HOME/nagi/record.json) ────────────────────────────

// pidStart: the process's start time (/proc/<pid>/stat), so a reused pid isn't ours
// geometry ("X,Y WxH", region) and output (screen): for the panel's summary
function makeState(pid, pidStart, started, file, mode, recorder, audio, mic, geometry, output, camera) {
  return { pid: pid, pidStart: String(pidStart), started: started, file: file, mode: mode, recorder: recorder, audio: !!audio, mic: !!mic, camera: !!camera,
    geometry: geometry || "", output: output || "", paused: false, pausedAt: 0, pausedTotal: 0 }
}

// the file's text → the state, or null (missing, broken or incomplete)
function parseState(text) {
  let s
  try { s = JSON.parse(text) } catch (e) { return null }
  if (!s || !Number.isInteger(s.pid) || s.pid <= 1) return null
  if (typeof s.file !== "string" || s.file === "" || !Number.isFinite(s.started)) return null
  return s
}

// what `nagi record status --json` prints. now and started: epoch seconds
function status(state, alive, now) {
  if (!state || !alive) return { recording: false }
  return { recording: true, pid: state.pid, started: state.started, elapsed: recordElapsed(state, now),
    file: state.file, mode: state.mode, recorder: state.recorder, audio: !!state.audio, mic: !!state.mic, camera: !!state.camera,
    geometry: state.geometry || "", output: state.output || "", paused: state.paused === true, canPause: canPause(state.recorder) }
}

function elapsedText(seconds) {
  const s = Math.max(0, Math.floor(seconds))
  const two = n => (n < 10 ? "0" : "") + n
  const h = Math.floor(s / 3600)
  return (h ? h + ":" + two(Math.floor(s / 60) % 60) : two(Math.floor(s / 60))) + ":" + two(s % 60)
}

// ── selection layer (shell/capture) ─────────────────────────────────────

var UI_DELAYS = [0, 3, 5, 10]
const UI_USAGE = "usage: nagi capture ui [region|window|screen] [--record] [--audio] [--mic] [--camera] [--delay <s>] [--copy|--no-copy] [--no-save] [--edit] [--freeze|--no-freeze]"

// what `nagi capture ui` asks for. mode "" / record null: as remembered; delay "": remembered.
// extra: flags handed to the screenshot as they are; mic: to the recording
function parseUi(args) {
  const named = CAPTURE_MODES.indexOf(args[0]) >= 0
  const o = { mode: "ui", target: named ? args[0] : "", record: named ? false : null, audio: false, mic: false, camera: false,
    delay: "", copy: null, save: true, edit: false, freeze: null }
  const err = readArgs(args.slice(named ? 1 : 0), o,
    { "--record": ["record", true], "--audio": ["audio", true], "--mic": ["mic", true], "--camera": ["camera", true],
      "--copy": ["copy", true], "--no-copy": ["copy", false], "--no-save": ["save", false], "--edit": ["edit", true],
      "--freeze": ["freeze", true], "--no-freeze": ["freeze", false] },
    { "--delay": "delay" }) || delayError(o.delay)
  if (err) return { error: err + "\n" + UI_USAGE }
  const extra = (o.copy === null ? [] : [o.copy ? "--copy" : "--no-copy"]).concat(o.save ? [] : ["--no-save"], o.edit ? ["--edit"] : [])
  return { mode: "ui", target: o.target, record: o.record, audio: o.audio, mic: o.mic, camera: o.camera, delay: o.delay, freeze: o.freeze, extra: extra }
}

// the remembered choices ($XDG_STATE_HOME/nagi/capture.json); anything wrong: the default
function parsePrefs(text) {
  let s
  try { s = JSON.parse(text) } catch (e) { s = null }
  s = s || {}
  return {
    mode: CAPTURE_MODES.indexOf(s.mode) >= 0 ? s.mode : "region",
    record: s.record === true,
    audio: s.audio === true,
    mic: s.mic === true,
    delay: UI_DELAYS.indexOf(s.delay) >= 0 ? s.delay : 0,
    region: validRect(s.region)
  }
}

// { x, y, w, h } of whole numbers with an area, or null
function validRect(r) {
  if (!r || typeof r !== "object") return null
  if (![r.x, r.y, r.w, r.h].every(Number.isInteger) || r.w < 1 || r.h < 1) return null
  return { x: r.x, y: r.y, w: r.w, h: r.h }
}

// the remembered region, when it still fits the monitors (else null: draw a new one)
function rememberedRegion(r, b) {
  r = validRect(r)
  if (!r || !b) return null
  return r.x >= b.x && r.y >= b.y && r.x + r.w <= b.x + b.w && r.y + r.h <= b.y + b.h ? r : null
}

// the layer's starting choices: the request (parseUi) over the remembered ones; freeze and
// camera: the request, else the setting. Those two are for this capture only (38b): changing
// them in the bar is never written back
function uiChoices(prefs, req, freeze, camera) {
  return {
    mode: req.target || prefs.mode,
    record: req.record === null || req.record === undefined ? prefs.record : req.record,
    audio: req.audio || prefs.audio,
    mic: req.mic === true || prefs.mic,
    camera: req.camera === true || camera === true,
    delay: req.delay !== "" && req.delay !== undefined ? Number(req.delay) : prefs.delay,
    freeze: req.freeze === true || req.freeze === false ? req.freeze : freeze === true,
    extra: req.extra || []
  }
}

function nextMode(mode) { return CAPTURE_MODES[(CAPTURE_MODES.indexOf(mode) + 1) % CAPTURE_MODES.length] }

function nextDelay(delay) {
  const next = UI_DELAYS.find(d => d > delay)
  return next === undefined ? UI_DELAYS[0] : next
}

// whether the still frame is what is shown and cut: a recording is live, and a delay is
// there to change the screen before the shot
function freezes(c) { return c.freeze === true && !c.record && !(c.delay > 0) }

// the `nagi` arguments for a confirmed choice. c.frozen: the folder of the frames taken when
// the selection began (only when freezes(c)): a window is then its rectangle in them target: { geometry } (region), { address,
// geometry } (window), { output } (screen) → [..] or null (nothing chosen)
function uiArgv(c, target) {
  if (!target) return null
  if (c.mode === "region" && !target.geometry) return null
  if (c.mode === "window" && !(target.address && target.geometry)) return null
  if (c.mode === "screen" && !target.output) return null
  let a
  if (c.record) {
    // `record` has no window mode: the window's rectangle, which it does not follow
    a = c.mode === "screen" ? ["record", "screen", "--output", target.output]
      : ["record", "region", "--geometry", target.geometry]
    if (c.audio) a.push("--audio")
    if (c.mic) a.push("--mic")
    if (c.camera) a.push("--camera")
  } else if (c.frozen && freezes(c)) {
    a = c.mode === "screen" ? ["capture", "screen", "--output", target.output]
      : ["capture", "region", "--geometry", target.geometry]
    a = a.concat(c.extra || [], ["--frozen", c.frozen])
  } else {
    a = c.mode === "region" ? ["capture", "region", "--geometry", target.geometry]
      : c.mode === "window" ? ["capture", "window", "--address", target.address].concat(c.delay > 0 ? [] : ["--geometry", target.geometry])
      : ["capture", "screen", "--output", target.output]
    a = a.concat(c.extra || [])
  }
  if (!c.record && c.opened) a.push("--opened", c.opened)
  if (!c.record && c.confirmed && !(c.delay > 0)) a.push("--confirmed", c.confirmed)
  if (c.delay > 0) a.push("--delay", String(c.delay))
  return a
}

// rectangles are { x, y, w, h } in whole logical px, in the compositor's global coordinates;
// bounds is the rectangle around every monitor
function boundsOf(rects) {
  if (!rects || rects.length === 0) return { x: 0, y: 0, w: 0, h: 0 }
  const x = Math.min(...rects.map(r => r.x)), y = Math.min(...rects.map(r => r.y))
  return { x: x, y: y, w: Math.max(...rects.map(r => r.x + r.w)) - x, h: Math.max(...rects.map(r => r.y + r.h)) - y }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }

// between two corners, inside bounds; null when it has no area
function dragRect(x1, y1, x2, y2, b) {
  const cx = v => clamp(Math.round(v), b.x, b.x + b.w)
  const cy = v => clamp(Math.round(v), b.y, b.y + b.h)
  const ax = cx(x1), ay = cy(y1), bx = cx(x2), by = cy(y2)
  const r = { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) }
  return r.w > 0 && r.h > 0 ? r : null
}

function moveRect(r, dx, dy, b) {
  return { x: clamp(r.x + Math.round(dx), b.x, b.x + b.w - r.w), y: clamp(r.y + Math.round(dy), b.y, b.y + b.h - r.h), w: r.w, h: r.h }
}

// the corner that stays put while `corner` ("nw", "ne", "sw", "se") is dragged
function anchorOf(r, corner) {
  return { x: corner.charAt(1) === "w" ? r.x + r.w : r.x, y: corner.charAt(0) === "n" ? r.y + r.h : r.y }
}

// the arrows: move, or (resize) move the right / bottom edge; never under 1 px
function nudgeRect(r, dx, dy, resize, b) {
  if (!resize) return moveRect(r, dx, dy, b)
  return { x: r.x, y: r.y, w: clamp(r.w + dx, 1, b.x + b.w - r.x), h: clamp(r.h + dy, 1, b.y + b.h - r.y) }
}

function contains(r, x, y) { return !!r && x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h }

// what a press at x,y takes hold of: a corner within `hit` px (the nearest), "inside", ""
function grabAt(r, x, y, hit) {
  if (!r) return ""
  let best = "", dist = Infinity
  for (const c of ["nw", "ne", "sw", "se"]) {
    const dx = Math.abs(x - (c.charAt(1) === "w" ? r.x : r.x + r.w)), dy = Math.abs(y - (c.charAt(0) === "n" ? r.y : r.y + r.h))
    if (dx <= hit / 2 && dy <= hit / 2 && dx + dy < dist) { best = c; dist = dx + dy }
  }
  return best || (contains(r, x, y) ? "inside" : "")
}

// `hyprctl -j clients` / `monitors` → the windows on screen, topmost first, cut to bounds:
// { address, x, y, w, h, geometry }. Hyprland gives no stacking order: a shown special
// workspace over fullscreen over floating over tiled, then the most recently focused
function windowsOnScreen(clients, monitors) {
  const b = boundsOf((monitors || []).map(logicalRect))
  const special = (monitors || []).map(m => m.specialWorkspace && m.specialWorkspace.id).filter(id => id)
  const rank = c => special.indexOf(c.workspace.id) >= 0 ? 3 : c.fullscreen ? 2 : c.floating || c.pinned ? 1 : 0
  return (clients || []).filter(c => !windowTarget(c, monitors).error)
    .sort((p, q) => rank(q) - rank(p) || p.focusHistoryID - q.focusHistoryID)
    .map(c => {
      const r = dragRect(c.at[0], c.at[1], c.at[0] + c.size[0], c.at[1] + c.size[1], b)
      return r && { address: c.address, x: r.x, y: r.y, w: r.w, h: r.h, geometry: formatGeometry(r) }
    })
    .filter(w => w)
}

// a monitor of `hyprctl -j monitors` in logical px (odd transforms are turned sideways)
function logicalRect(m) {
  const side = (m.transform || 0) % 2 === 1
  const s = m.scale > 0 ? m.scale : 1
  return { x: m.x || 0, y: m.y || 0, w: Math.round((side ? m.height : m.width) / s) || 0, h: Math.round((side ? m.width : m.height) / s) || 0 }
}

function windowAt(list, x, y) { return (list || []).find(w => contains(w, x, y)) || null }

// 44e (layout.capture akane): where the big "W × H" goes, in one monitor's local px. label: its
// { w, h }; sel: the selection (local); screen { w, h }; gap: between the two. Over the top left
// corner; no room above: under the bottom left corner; neither (a selection the screen's height):
// inside, at the top left. x stays on the screen (a selection at the right edge: the label's right
// on the screen's). { x, y, where: "above" | "below" | "inside" }
function sizeLabelPlace(sel, label, screen, gap) {
  const where = sel.y >= label.h + gap ? "above"
    : sel.y + sel.h + gap + label.h <= screen.h ? "below" : "inside"
  const x0 = where === "inside" ? sel.x + gap : sel.x
  const y = where === "above" ? sel.y - gap - label.h : where === "below" ? sel.y + sel.h + gap : sel.y + gap
  return { x: Math.max(0, Math.min(screen.w - label.w, x0)), y: Math.max(0, Math.min(screen.h - label.h, y)), where: where }
}

// where the mode bar goes, in one monitor's local px: centred, `margin` (+ `inset`, an
// autohide dock) above the bottom edge. block: the bar with its hints { w, h }. When the
// selection (local, or null) comes within `gap` of it, the bar goes over the selection
// instead, unless that is above `top`: then it stays (a selection that tall covers it anyway)
function barPlacement(screen, block, sel, margin, inset, gap, top) {
  const x = Math.round((screen.w - block.w) / 2)
  let y = Math.round(screen.h - margin - (inset || 0) - block.h)
  if (sel && sel.x < x + block.w + gap && sel.x + sel.w > x - gap && sel.y < y + block.h + gap && sel.y + sel.h > y - gap) {
    const above = Math.round(sel.y - gap - block.h)
    if (above >= top) y = above
  }
  return { x: x, y: y }
}

// ── recording chip and panel, finished-capture notice ───────────────────

// only gpu-screen-recorder pauses (SIGUSR2 toggles it)
function canPause(recorder) { return recorder === "gpu-screen-recorder" }

// seconds recorded: from the start, minus the pauses (a pause stops the clock)
function recordElapsed(s, now) {
  if (!s || !Number.isFinite(s.started)) return 0
  const end = s.paused === true && Number.isFinite(s.pausedAt) && s.pausedAt > 0 ? s.pausedAt : now
  return Math.max(0, Math.floor(end - s.started - (Number(s.pausedTotal) || 0)))
}

// the state after pause (true) or resume (false) at `now`
function pauseState(s, pause, now) {
  if (!s || pause === (s.paused === true)) return s
  if (pause) return Object.assign({}, s, { paused: true, pausedAt: now })
  return Object.assign({}, s, { paused: false, pausedAt: 0,
    pausedTotal: (Number(s.pausedTotal) || 0) + Math.max(0, now - (Number(s.pausedAt) || now)) })
}

// /proc/<pid>/stat → the start time (field 22), "" for a zombie or a bad line
function procStartTime(stat) {
  const text = String(stat || "")
  const i = text.lastIndexOf(")")
  if (i < 0) return ""
  const f = text.slice(i + 1).trim().split(/\s+/)
  if (f[0] === "Z" || f[0] === "X" || !/^\d+$/.test(f[19] || "")) return ""
  return f[19]
}

// "18 MB" (decimal, as file managers show it)
function sizeText(bytes) {
  const b = Math.max(0, Number(bytes) || 0)
  if (b < 1e6) return Math.round(b / 1e3) + " KB"
  if (b < 1e9) return Math.round(b / 1e6) + " MB"
  return (b / 1e9).toFixed(1) + " GB"
}

// the panel's line: "region 812 × 466 · with system audio"
function recordSummary(s) {
  if (!s) return ""
  const g = parseGeometry(s.geometry || "")
  const what = s.mode === "region" ? (g ? "region " + g.w + " × " + g.h : "region")
    : "screen" + (s.output ? " " + s.output : "")
  const sound = s.audio && s.mic ? "with system audio and mic" : s.audio ? "with system audio"
    : s.mic ? "with mic" : "no audio"
  return what + " · " + sound + (s.camera ? " · camera" : "")
}

// a path as people read it: $HOME → ~
function homePath(path, home) {
  const p = String(path || "")
  if (home && (p === home || p.indexOf(home + "/") === 0)) return "~" + p.slice(home.length)
  return p
}

// the finished capture's notice: { app, title, body }. kind: image | video
function doneNotice(kind, copied, file, home) {
  if (kind === "video") return { app: "Recording", title: copied ? "Recording copied" : "Recording saved", body: homePath(file, home) }
  return { app: "Capture", title: copied ? "Screenshot copied" : "Screenshot saved", body: homePath(file, home) }
}

// "1080 × 1920": a monitor of `hyprctl -j monitors` in logical px, as it is turned
function monitorSize(monitors, name) {
  const m = (monitors || []).find(x => x.name === name)
  if (!m) return ""
  const r = logicalRect(m)
  return r.w + " × " + r.h
}

// "812 × 466" from "X,Y WxH" ("" when it isn't one)
function sizeOfGeometry(text) {
  const g = parseGeometry(String(text || ""))
  return g ? g.w + " × " + g.h : ""
}
