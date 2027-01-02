// `nagi applet check <id|folder> [--settings <json>] [--data <file.json>] [--theme <id>]… [--out <file.png>]`:
// is an applet fit for the bar, before it goes there. Its manifest, its backend run once, and its real
// Widget.qml and Panel.qml loaded in a Quickshell of their own with no screen (shell/applet-check.qml),
// without data and then with the backend's. Says each problem with its file and line, and draws a PNG.
// It runs the applet's code and clicks on nothing. The backend runs as on the bar: in the user's
// environment. The QML gets a home, a runtime folder and a config of its own, all in /tmp, and no
// session or system bus: the shell in use isn't asked and doesn't see it, no setting can be written,
// and the battery, Bluetooth, network and audio services have nothing to show.
// Every process started carries NAGI_APPLET_CHECK=<token>: they are all ended, whatever they did since.
// Env (tests): NAGI_PATH (the repo), NAGI_CONFIG_DIR, NAGI_QS (the quickshell to run),
// NAGI_CHECK_BACKEND_MS, NAGI_CHECK_DRAW_MS (the deadlines).
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { randomBytes } from "node:crypto"
import { spawn } from "node:child_process"
import { pathToFileURL } from "node:url"
import { root, configDir, read, readJson } from "./nagi-theme-lib.mjs"
import { pathProblem } from "./nagi-applet-preview.mjs"
import { activeTheme, load, rules, settingsFile } from "./nagi-theme-user.mjs"

const USAGE = "usage: nagi applet check <id|folder> [--settings <json>] [--data <file.json>] [--theme <id>]… [--out <file.png>]"
const MOST = 6, LINES_MOST = 60
const BACKEND_MS = Number(process.env.NAGI_CHECK_BACKEND_MS) || 20000
const DRAW_MS = Number(process.env.NAGI_CHECK_DRAW_MS) || 30000
const OUTPUT_MOST = 8 * 1024 * 1024
const ID = /^[a-z0-9][a-z0-9-]*$/
const SCALE = "1.5"

const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v)
const show = v => { const s = JSON.stringify(v) ?? String(v); return s.length > 60 ? s.slice(0, 57) + "…" : s }
const sleep = ms => new Promise(r => setTimeout(r, ms))

function fail(m) {
  console.error("nagi: applet: " + m)
  process.exit(1)
}

// the first line of `text` that `what` (a RegExp or a text) is on; 0: none
export function lineOf(text, what) {
  const i = typeof what === "string" ? text.indexOf(what) : text.search(what)
  return i < 0 ? 0 : text.slice(0, i).split("\n").length
}
const quoted = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

// ── the manifest ────────────────────────────────────────────────────────

const TINTS = ["neutral", "blue", "cyan", "purple", "green", "orange", "yellow"]
const text = [v => typeof v === "string", "a text"], flag = [v => typeof v === "boolean", "true or false"]
const oneOf = list => [v => list.includes(v), `"${list.join('", "')}"`]
// each field and what it holds (applets/README.md). `OPTIONAL` may be left out with nothing said
const FIELDS = {
  id: text, name: text, description: text, icon: text, tint: oneOf(TINTS), version: text,
  requires: [v => Array.isArray(v) && v.every(c => typeof c === "string" && c !== ""), "a list of commands"],
  mode: oneOf(["none", "poll", "stream"]), section: oneOf(["left", "center", "right"]), collapsible: flag,
  settings: [isObject, "an object"],
  interval: [v => typeof v === "number" && v > 0, "a number of seconds"],
  fixed: flag, status: oneOf(["wip"]),
}
const OPTIONAL = ["interval", "fixed", "status"]

// what is wrong with a manifest.json's text goes to `say(level, line, message)`; its object, or null
export function readManifest(source, folder, icons, files, say) {
  let m
  try { m = JSON.parse(source) } catch (e) {
    const at = e.message.match(/position (\d+)/)
    return void say("error", at ? source.slice(0, +at[1]).split("\n").length : source.split("\n").length, "not valid JSON: " + e.message) || null
  }
  if (!isObject(m)) return void say("error", 1, "not an object") || null
  const at = key => lineOf(source, new RegExp(`"${quoted(key)}"\\s*:`)) || 1
  for (const key of Object.keys(m)) {
    if (!Object.hasOwn(FIELDS, key)) say("warning", at(key), `unknown field "${key}"`)
    else if (!FIELDS[key][0](m[key])) say("error", at(key), `${key}: ${show(m[key])} is not ${FIELDS[key][1]}`)
  }
  const missing = Object.keys(FIELDS).filter(k => !OPTIONAL.includes(k) && !Object.hasOwn(m, k))
  if (missing.includes("id")) say("error", 1, "no id")
  if (missing.some(k => k !== "id")) say("warning", 1, "not there: " + missing.filter(k => k !== "id").join(", "))
  if (typeof m.id === "string" && m.id !== folder) say("error", at("id"), `id: "${m.id}" is not the folder's name, "${folder}"`)
  if (!ID.test(folder)) say("error", at("id"), `"${folder}" can't be an applet's id: lowercase letters, digits and -`)
  if (typeof m.icon === "string" && !(typeof icons[m.icon] === "string" && !m.icon.startsWith("_")))
    say("error", at("icon"), `icon: Nagi has none called ${show(m.icon)} (shell/icons/icons.json)`)
  const mode = m.mode || "none"
  if (mode === "poll" && m.interval === undefined) say("warning", at("mode"), "no interval: the backend runs every 5 s")
  if (mode !== "poll" && m.interval !== undefined) say("warning", at("interval"), `interval: only "poll" uses it`)
  if ((mode === "poll" || mode === "stream") && !files.includes("backend.sh")) say("error", at("mode"), `mode "${mode}" needs a backend.sh`)
  if (mode === "none" && files.includes("backend.sh")) say("warning", at("mode"), `mode "none": backend.sh never runs`)
  return m
}

// ── processes ───────────────────────────────────────────────────────────

const token = randomBytes(12).toString("hex")
const MARK = "NAGI_APPLET_CHECK"

// what this check started and is still there, in whatever group or session it put itself
function ours() {
  return fs.readdirSync("/proc").filter(p => /^\d+$/.test(p) && +p !== process.pid).filter(p => {
    try { return fs.readFileSync(`/proc/${p}/environ`, "latin1").includes(MARK + "=" + token) } catch (e) { return false }
  }).map(Number)
}
const signal = (pids, name) => { for (const p of pids) try { process.kill(p, name) } catch (e) { /* gone */ } }

async function endAll() {
  signal(ours(), "SIGTERM")
  for (let i = 0; i < 20 && ours().length; i++) await sleep(50)
  for (let i = 0; i < 20 && ours().length; i++) { signal(ours(), "SIGKILL"); await sleep(50) }
}

// runs until it exits, `enough(out)` or the deadline → { out, err, code, late, cut }; then ends it and what it left
async function run(command, args, { ms, enough, ...options }) {
  const child = spawn(command, args, { ...options, detached: true, stdio: ["ignore", "pipe", "pipe"] })
  const r = { out: "", err: "", code: null, signal: null, late: false, error: null }
  child.stdout.setEncoding("utf8"); child.stderr.setEncoding("utf8")
  await new Promise(done => {
    const timer = setTimeout(() => { r.late = true; done() }, ms)
    const end = () => { clearTimeout(timer); done() }
    child.stdout.on("data", d => { r.out += d; if (r.out.length > OUTPUT_MOST || enough?.(r.out)) end() })
    child.stderr.on("data", d => { if (r.err.length < OUTPUT_MOST) r.err += d })
    child.on("error", e => { r.error = e; end() })
    child.on("exit", (code, sig) => {
      r.code = code; r.signal = sig
      // what it wrote last; something it left behind may hold the pipe open
      child.on("close", end)
      setTimeout(end, 500)
    })
  })
  // a stream that ends by itself right after its line says so here
  if (enough && r.code === null && !r.late && !r.error) await sleep(300)
  const before = { ...r }
  await endAll()
  child.stdout.destroy(); child.stderr.destroy()
  return before
}

// ── the backend ─────────────────────────────────────────────────────────

const lastLine = s => s.trim().split("\n").at(-1).slice(0, 200)

// backend.sh once, as AppletSlot runs it → its answer, undefined with none
async function backend(dir, mode, settings, say) {
  const stream = mode === "stream"
  const firstLine = out => out.split("\n").slice(0, -1).find(l => l.trim() !== "")
  const r = await run("bash", [path.join(dir, "backend.sh")], {
    cwd: dir, ms: BACKEND_MS, enough: stream ? out => firstLine(out) !== undefined : undefined,
    env: { ...process.env, NAGI_APPLET_SETTINGS: JSON.stringify(settings), [MARK]: token },
  })
  const line = Number(r.err.match(/backend\.sh: line (\d+):/)?.[1]) || 0
  const why = r.err.trim() ? ": " + lastLine(r.err).replace(/^.*backend\.sh: line \d+: /, "") : ""
  if (r.error) return void say("error", 0, "can't run: " + r.error.message)
  const said = (stream ? firstLine(r.out) ?? (r.late ? "" : r.out) : r.out).trim()
  if (r.late) return void say("error", line, `no ${stream ? "line" : "answer"} after ${BACKEND_MS / 1000} s${why}`)
  if (!stream && r.code !== 0) return void say("error", line, `ended with ${r.signal || r.code}${why}`)
  if (said === "") return void say("error", line, (stream ? "ended without a line" : "printed nothing") + why)
  let data
  try { data = JSON.parse(said) } catch (e) {
    return void say("error", line, `not one JSON value${stream ? " a line" : ""}: ${show(said)}`)
  }
  if (!isObject(data)) say("warning", 0, `prints ${show(data)}: an object is expected`)
  if (stream && (r.code !== null || r.signal)) say("warning", line, `ended by itself (${r.signal || r.code}): a stream stays, the bar would start it again and again`)
  return data
}

// ── the drawing ─────────────────────────────────────────────────────────

const plain = s => s.replace(/\x1b\[[0-9;]*m/g, "")
const BROKEN = /is not a type|is not installed|[Uu]navailable|Error\b|Cannot |Unable to assign|[Bb]inding loop|not available|Syntax|Expected token|Unexpected token|Invalid|Could not|non-existent|Duplicate|no such file|No such file|mismatch/

// Quickshell's log → what is the applet's, each { level, file, line, message, state }. What Quickshell,
// the services or the missing screen have to say isn't
export function readLog(log, dir, sources) {
  const found = [], seen = { looks: [], done: false, stage: "" }
  let state = 0
  const inDir = encodeURI(dir)
  // `name: "x"` in the applet's files → [file, line]
  const where = word => {
    for (const [file, text] of Object.entries(sources)) { const l = lineOf(text, word); if (l) return [file, l] }
    return ["", 0]
  }
  for (const raw of plain(log).split(/\n(?= *(?:INFO|WARN|ERROR|DEBUG|FATAL)\b)/)) {
    const [, level, category, message] = raw.match(/^ *(INFO|WARN|ERROR|DEBUG|FATAL)(?: ([\w.]+))?: ([\s\S]*)$/) || []
    if (!level) continue
    if (category === "qml" && message.startsWith("nagi-check ")) {
      const it = JSON.parse(message.slice(11))
      if (it.at === "widget" || it.at === "panel") { state = it.state; seen.stage = it.at }
      else if (it.at === "look") seen.looks.push(it)
      else if (it.at === "done") seen.done = it.saved
      continue
    }
    if (level !== "WARN" && level !== "ERROR") continue
    const text = message.trim().replace(/\s*\n\s*/g, " ")
    const add = (kind, file, line, said) => found.push({ level: kind, file, line, message: said, state })
    const at = text.match(/^(?:QML (\S+) at )?(?:file:\/\/)?(\/.*?\.(?:qml|js|mjs))(?:\?[^\s[:]*)?(?:\[(-?\d+):-?\d+\]|:(\d+)(?::\d+)?)?: ([\s\S]*)$/)
    if (at) {
      const [, , file, a, b, said] = at
      const own = [dir, inDir].find(d => file.startsWith(d + "/"))
      const line = Math.max(0, Number(a ?? b) || 0)
      if (own) add(BROKEN.test(said) ? "error" : "warning", decodeURIComponent(file.slice(own.length + 1)), line, said)
      // a part of Nagi's given something it can't take; its own services aren't the applet's
      else if (/\/shell\/components\//.test(file) && BROKEN.test(said)) add("warning", "", 0, `in Nagi's ${path.basename(file)}, line ${line}, with what the applet gives it: ${said}`)
      continue
    }
    if (category !== "qml") continue
    const icon = text.match(/^Icons: unknown icon "(.*)"$/)
    if (icon) { add("error", ...where(new RegExp(`(["'\`])${quoted(icon[1])}\\1`)), `Nagi has no icon "${icon[1]}" (shell/icons/icons.json)`); continue }
    // the applet's own console.warn / console.error
    const word = level === "WARN" ? "warn" : "error"
    const calls = Object.entries(sources).flatMap(([file, t]) => t.split("\n").flatMap((l, i) =>
      [...l.matchAll(new RegExp(`console\\.${word}\\(\\s*(?:(["'\`])(.*?)\\1)?`, "g"))].map(m => ({ file, line: i + 1, start: (m[2] || "").split("${")[0] }))))
    const mine = calls.find(c => c.start && text.startsWith(c.start))
    if (mine) add("warning", mine.file, mine.line, `console.${word}: ${text}`)
    // a message it puts together; Nagi's own begin with who says it
    else if (calls.some(c => !c.start) && !/^[A-Za-z]+: /.test(text)) { const c = calls.find(c => !c.start); add("warning", c.file, c.line, `console.${word}: ${text}`) }
  }
  return { found, ...seen }
}

// the applet's QML and JS, for the lines
function sourcesOf(dir) {
  const out = {}
  const walk = (at, deep) => {
    for (const e of fs.readdirSync(path.join(dir, at), { withFileTypes: true })) {
      const rel = path.join(at, e.name)
      if (e.isDirectory() && deep < 3) walk(rel, deep + 1)
      else if (/\.(qml|m?js)$/.test(e.name)) out[rel] = read(path.join(dir, rel)) ?? ""
    }
  }
  walk("", 0)
  return out
}

// a config folder with the user's looks (theme, accent, clock) and nothing that could be written back
function makeConfig(to, theme) {
  const user = readJson(settingsFile)
  const appearance = { ...(isObject(user.appearance) ? user.appearance : {}), theme: theme.id }
  delete appearance.auto
  const settings = { appearance }
  for (const k of ["clock", "workspaces"]) if (user[k] !== undefined) settings[k] = user[k]
  fs.mkdirSync(path.join(to, "themes"), { recursive: true })
  fs.writeFileSync(path.join(to, "settings.json"), JSON.stringify(settings))
  if (theme.user) fs.symlinkSync(fs.realpathSync(theme.dir), path.join(to, "themes", theme.id))
}

// the user's own fonts, by links: the theme may ask for one
function makeHome(home) {
  const data = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local/share")
  for (const [from, to] of [[path.join(data, "fonts"), ".local/share/fonts"], [path.join(os.homedir(), ".fonts"), ".fonts"],
    [path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "fontconfig"), ".config/fontconfig"]]) {
    fs.mkdirSync(path.dirname(path.join(home, to)), { recursive: true })
    if (fs.existsSync(from)) fs.symlinkSync(from, path.join(home, to))
  }
}

async function draw(tmp, job, theme, index) {
  const at = path.join(tmp, String(index)), home = path.join(at, "home"), run_ = path.join(at, "run"), config = path.join(at, "config")
  fs.mkdirSync(home, { recursive: true }); fs.mkdirSync(run_, { mode: 0o700 })
  makeHome(home)
  makeConfig(config, theme)
  const spec = path.join(at, "check.json")
  fs.writeFileSync(spec, JSON.stringify({ ...job, theme: theme.id }))
  const env = {
    PATH: process.env.PATH, HOME: home, XDG_RUNTIME_DIR: run_, NAGI_CONFIG_DIR: config, NAGI_PATH: root, NAGI_CHECK: spec, [MARK]: token,
    // no bus: nothing of the session or the system hears of it
    DBUS_SESSION_BUS_ADDRESS: "unix:path=" + run_ + "/none", DBUS_SYSTEM_BUS_ADDRESS: "unix:path=" + run_ + "/none",
    // a net: `nagi system …` only says what it would do
    NAGI_NESTED: "1", NAGI_DRY_RUN: "1",
    QT_QPA_PLATFORM: "offscreen", QT_SCALE_FACTOR: SCALE, QS_DISABLE_CRASH_HANDLER: "1", QS_NO_RELOAD_POPUP: "1",
  }
  for (const k of ["LANG", "LC_ALL", "LC_TIME", "TZ", "XDG_DATA_DIRS", "USER", "NAGI_FIXED_TIME"]) if (process.env[k]) env[k] = process.env[k]
  const qs = process.env.NAGI_QS || ["quickshell", "qs"].find(c => onPath(c))
  if (!qs) fail("check: needs quickshell (not in PATH)")
  return run(qs, ["--no-color", "-p", path.join(root, "shell/applet-check.qml")], { ms: DRAW_MS, env, cwd: at })
}

const onPath = (command, dirs = process.env.PATH || "") => dirs.split(":").some(d => {
  try { const f = path.join(d, command); fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile() } catch (e) { return false }
})

// ── the command ─────────────────────────────────────────────────────────

function folderOf(spec) {
  if (ID.test(spec)) for (const dir of [path.join(configDir, "applets", spec), path.join(root, "applets", spec)])
    if (fs.existsSync(path.join(dir, "manifest.json"))) return { dir, onBar: true }
  const dir = path.resolve(spec)
  let stat = null
  try { stat = fs.statSync(dir) } catch (e) { fail(`check: no applet or folder "${spec}" (nagi applet list)`) }
  if (!stat.isDirectory()) fail(`check: ${spec} is a file: give the applet's folder`)
  const own = path.join(configDir, "applets", path.basename(dir))
  return { dir, onBar: fs.existsSync(own) && fs.realpathSync(own) === fs.realpathSync(dir) }
}

// the applet's entry in the bar.json in use: its settings ({} with none)
function barSettings(id) {
  const user = read(path.join(configDir, "bar.json"))
  const bar = user === null ? readJson(path.join(root, "default/nagi/bar.json")) : readJson(path.join(configDir, "bar.json"))
  const entry = ["left", "center", "right"].flatMap(s => Array.isArray(bar[s]) ? bar[s] : []).find(e => isObject(e) && e.id === id)
  const { id: _, ...settings } = entry || {}
  return settings
}

function jsonArg(name, source) {
  try { return JSON.parse(source) } catch (e) { fail(`check: ${name} is not valid JSON: ${e.message}`) }
}

async function check(args) {
  let spec = "", settings = null, dataFile = "", out = ""
  const asked = []
  for (let i = 0; i < args.length; i++) {
    const next = () => args[i + 1] === undefined ? fail(USAGE) : args[++i]
    if (args[i] === "--settings") settings = jsonArg("--settings", next())
    else if (args[i] === "--data") dataFile = next()
    else if (args[i] === "--theme") asked.push(next())
    else if (args[i] === "--out") out = path.resolve(next())
    else if (args[i].startsWith("-") || spec) fail(USAGE)
    else spec = args[i]
  }
  if (!spec) fail(USAGE)
  if (settings !== null && !isObject(settings)) fail("check: --settings takes an object, as the applet's entry in bar.json")
  if (out && !/\.png$/i.test(out)) fail("check: --out takes a .png file")
  if (asked.length > MOST) fail(`check: ${MOST} themes at most`)
  const themes = (asked.length ? asked : [load(activeTheme()) ? activeTheme() : rules.DEFAULT]).map(id => load(id) || fail(`check: no theme "${id}" (nagi theme list)`))
  const { dir, onBar } = folderOf(spec)
  const id = path.basename(dir)
  let data, hasData = false
  if (dataFile) {
    const source = read(dataFile)
    if (source === null) fail("check: can't read " + dataFile)
    data = jsonArg(dataFile, source)
    hasData = true
  }

  const problems = new Map()
  // the same thing said again (the other state, another theme) is one problem
  const say = (level, file, line, message, state = "", theme = "") => {
    const key = [level, file, line, message].join("\0")
    if (!problems.has(key)) problems.set(key, { level, file, line, message, states: new Set(), themes: new Set() })
    problems.get(key).states.add(state)
    problems.get(key).themes.add(theme)
  }

  console.log(`Checking ${id}: ${dir}`)
  const files = fs.readdirSync(dir)
  const icons = readJson(path.join(root, "shell/icons/icons.json"))
  const source = read(path.join(dir, "manifest.json"))
  let manifest = null
  if (source === null) say("error", "manifest.json", 0, "there is none")
  else manifest = readManifest(source, id, icons, files, (level, line, m) => say(level, "manifest.json", line, m))
  if (onBar && dir.startsWith(configDir) && fs.existsSync(path.join(root, "applets", id))) say("warning", "manifest.json", lineOf(source || "", /"id"/), `"${id}" is one of Nagi's applets: this one takes its place on the bar`)

  const requires = Array.isArray(manifest?.requires) ? manifest.requires.filter(c => typeof c === "string") : []
  const missing = requires.filter(c => !onPath(c, `${process.env.PATH}:${os.homedir()}/.local/bin`))
  for (const c of missing) say("error", "manifest.json", lineOf(source, /"requires"/), `requires: "${c}" is not installed: the bar won't load the applet`)

  const merged = { ...(isObject(manifest?.settings) ? manifest.settings : {}), ...(settings ?? (onBar ? barSettings(id) : {})) }
  const mode = manifest?.mode || "none"
  if (hasData && mode === "none") fail(`check: --data: this applet's mode is "none": it gets no data`)
  if (!hasData && (mode === "poll" || mode === "stream") && files.includes("backend.sh") && !missing.length) {
    data = await backend(dir, mode, merged, (level, line, m) => say(level, "backend.sh", line, m))
    hasData = data !== undefined
  }

  let drawn = ""
  if (!files.includes("Widget.qml")) say("error", "Widget.qml", 0, "there is none")
  else {
    const url = f => files.includes(f) ? pathToFileURL(path.join(dir, f)).href : ""
    const sources = sourcesOf(dir)
    const names = ["without data", "with data"]
    // Qt says nothing of a drawing it can't read: the icon is only not there
    for (const [file, t] of Object.entries(sources)) for (const m of t.matchAll(/\bIcon\s*\{[^{}]*?\bpath:\s*"([^"\\]+)"/g)) {
      const problem = pathProblem(m[1])
      if (problem) say("error", file, lineOf(t.slice(m.index), m[1]) + lineOf(t, m[0]) - 1, "Icon's path: " + problem)
    }
    for (const [i, theme] of themes.entries()) {
      const sheet = path.join(tmp, i + ".png")
      const r = await draw(tmp, { widget: url("Widget.qml"), panel: url("Panel.qml"), settings: merged, data: data ?? null, hasData, above: drawn && pathToFileURL(drawn).href, out: sheet }, theme, i)
      if (r.error) fail("check: can't run quickshell: " + r.error.message)
      const log = readLog(r.out + "\n" + r.err, dir, sources)
      for (const f of log.found) say(f.level, f.file, f.line, f.message, names[f.state], theme.id)
      for (const look of log.looks) for (const [part, file] of [["widget", "Widget.qml"], ["panel", "Panel.qml"]]) {
        const it = look[part]
        if (!it) continue
        const on = (level, what, m) => say(level, file, lineOf(sources[file], what), m, names[look.state], theme.id)
        if (!it.loaded) { if (![...problems.values()].some(p => p.level === "error" && /\.(qml|m?js)$/.test(p.file))) on("error", "", "didn't load") }
        else if (!it.contract) on("error", /^\w[\w.]* *\{/m, `the root is not an ${part === "widget" ? "AppletWidget" : "AppletPanel"}: it doesn't get backendData, settings, theme, screen and panelOpen`)
        // one that waits for its data with no width is fine
        else if (look.state === (hasData ? 1 : 0) && !it.hidden && !(it.width > 0 && it.height > 0)) on("warning", /^\w[\w.]* *\{/m, "takes no room: set implicitWidth and implicitHeight")
      }
      if (log.done) drawn = sheet
      else {
        const file = log.stage === "panel" ? "Panel.qml" : "Widget.qml"
        if (!log.stage) fail("check: Quickshell didn't start: " + (lastLine(plain(r.out + "\n" + r.err)) || r.signal || "no word from it"))
        say("error", file, 0, r.late ? `still busy after ${DRAW_MS / 1000} s: a loop that doesn't end?` : `Quickshell ended while it was drawn (${r.signal || r.code})`, "", theme.id)
        break
      }
    }
  }

  const list = [...problems.values()]
  for (const p of list.slice(0, LINES_MOST)) {
    const when = [hasData && p.states.size === 1 ? [...p.states][0] : "", themes.length > 1 && !p.themes.has("") && p.themes.size < themes.length ? [...p.themes].join(", ") : ""].filter(Boolean).join(", ")
    console.log(`${p.file ? id + "/" + p.file + (p.line ? ":" + p.line : "") : id}: ${p.level}: ${p.message}${when ? ` (${when})` : ""}`)
  }
  if (list.length > LINES_MOST) console.log(`… and ${list.length - LINES_MOST} more`)
  const count = (level, n = list.filter(p => p.level === level).length) => `${n} ${level}${n === 1 ? "" : "s"}`
  console.log(list.length ? `${count("error")}, ${count("warning")}` : "No problems found")
  if (drawn) {
    if (!out) out = path.join(os.tmpdir(), `nagi-check-${id}-${randomBytes(3).toString("hex")}.png`)
    try {
      fs.mkdirSync(path.dirname(out), { recursive: true })
      fs.copyFileSync(drawn, out)
    } catch (e) { fail(`check: can't write ${out}: ${e.message}`) }
    console.log("Drawn: " + out)
  }
  return list.some(p => p.level === "error") ? 1 : 0
}

// ── start and end ───────────────────────────────────────────────────────

let tmp = ""
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname)) {
  // however it ends (fail() too), nothing stays
  process.on("exit", () => {
    for (let i = 0; i < 20 && ours().length; i++) signal(ours(), "SIGKILL")
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 })
  })
  for (const [name, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) process.on(name, () => process.exit(code))
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nagi-check-"))
  process.exitCode = await check(process.argv.slice(2))
}
