#!/usr/bin/env node
// nagi install tui|webapp, nagi remove tui|webapp: programs of the terminal and web sites as
// apps, each a .desktop in ~/.local/share/applications that the launcher and the dock read.
// docs/agents/system.md, "Installers".
//
//   nagi-shortcuts.mjs install tui [command] [name] | install webapp [url] [name]
//   nagi-shortcuts.mjs remove tui|webapp [name…]
//   nagi-shortcuts.mjs _browser <url>     the command that opens it as an app (JSON argv)
//   nagi-shortcuts.mjs _tui <shortcut>    [the window's app id, the command] of a TUI (JSON)
//   nagi-shortcuts.mjs _kind <file>       tui or webapp when that .desktop is Nagi's, else exit 1
//
// A shortcut is Nagi's when its file has the key X-Nagi-Shortcut: only those are listed,
// replaced or deleted. Icons Nagi stored: $XDG_DATA_HOME/nagi/icons/<the file's name>.<ext>.
// Exit: 0 done, 1 an error, 130 cancelled. The questions are bin/nagi-ui.sh's (fzf, gum).
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { fileURLToPath } from "node:url"

const ROOT = process.env.NAGI_PATH || path.dirname(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))))
const HOME = process.env.HOME || os.homedir()
const DATA = process.env.XDG_DATA_HOME || path.join(HOME, ".local/share")
const APPS = path.join(DATA, "applications")
const ICONS = path.join(DATA, "nagi/icons")
const KEY = "X-Nagi-Shortcut"
const CANCELLED = 130
const KINDS = {
  tui: { title: "TUI", noun: "TUI", icon: "utilities-terminal" },
  webapp: { title: "Web App", noun: "web app", icon: "web-browser" },
}

class Stop extends Error {
  constructor(status, message) { super(message || ""); this.status = status }
}
const die = message => { throw new Stop(1, message) }
const say = line => console.log(line)

// ── values ──────────────────────────────────────────────────────────────

// control and line-breaking characters, and the ones that reorder text
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/

function checkText(what, text) {
  if (CONTROL.test(text)) die(what + " has a line break or a control character")
  return text
}

function checkName(raw) {
  const name = checkText("The name", String(raw)).trim()
  if (!name) die("The name is empty")
  if (name.length > 80) die("The name is too long (80 characters at most)")
  return name
}

// "Google Maps" → google-maps; a name with no Latin letter or digit: a hash of it
export function slug(name) {
  const s = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
  return s.slice(0, 48).replace(/-+$/, "") || "app-" + createHash("sha256").update(name).digest("hex").slice(0, 10)
}

export function webUrl(raw) {
  let text = checkText("The address", String(raw)).trim()
  if (!text) die("The address is empty")
  // host:port is not a scheme
  if (!/^[a-z][a-z0-9+.-]*:(?!\d+(\/|$))/i.test(text)) text = "https://" + text
  let url
  try { url = new URL(text) } catch (e) { die("Not a web address: " + text) }
  if (url.protocol !== "https:" && url.protocol !== "http:") die("Only http and https addresses: " + text)
  if (!url.hostname) die("Not a web address: " + text)
  if (url.username || url.password) die("An address with a user or a password in it is not stored")
  return url.href
}

// Desktop Entry spec, "string" values: \ and the characters a line can't hold
export const entryValue = text => text.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t").replace(/^ /, "\\s")
const entryRead = text => text.replace(/\\([snrt\\])/g, (m, c) => ({ s: " ", n: "\n", r: "\r", t: "\t", "\\": "\\" })[c])

// The Exec key's own quoting, under the value's: "…", with \ before " ` $ \, and %% for a %
export const execArg = text => "\"" + text.replace(/[\\"`$]/g, "\\$&").replace(/%/g, "%%") + "\""

// ── the .desktop files ──────────────────────────────────────────────────

export function entryKeys(text) {
  const keys = {}
  let inside = false
  for (const line of text.split("\n")) {
    if (line[0] === "[") { inside = line.trim() === "[Desktop Entry]"; continue }
    const at = line.indexOf("=")
    if (inside && at > 0 && line[0] !== "#") {
      const key = line.slice(0, at).trim()
      if (!(key in keys)) keys[key] = entryRead(line.slice(at + 1).trim())
    }
  }
  return keys
}

const stat = file => { try { return fs.lstatSync(file) } catch (e) { return null } }

// a regular file with Nagi's key for this kind; null when it is anything else
function own(file, kind) {
  const st = stat(file)
  if (!st || !st.isFile() || st.size > 65536) return null
  let keys
  try { keys = entryKeys(fs.readFileSync(file, "utf8")) } catch (e) { return null }
  if (keys[KEY] !== kind) return null
  const name = (keys.Name || path.basename(file, ".desktop")).replace(new RegExp(CONTROL, "g"), "?")
  return { file, name, id: path.basename(file, ".desktop"), command: keys["X-Nagi-Command"] || "", wmClass: keys.StartupWMClass || "", url: keys["X-Nagi-Url"] || "" }
}

function shortcuts(kind) {
  let files
  try { files = fs.readdirSync(APPS) } catch (e) { return [] }
  return files.filter(f => f.endsWith(".desktop")).map(f => own(path.join(APPS, f), kind)).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name))
}

// into place at once: a reader never sees half a file, and a link is never followed
function writeFile(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const st = stat(file)
  if (st && !st.isFile()) die(file + (st.isSymbolicLink() ? " is a link" : " is not a file") + ": not written")
  const tmp = path.join(path.dirname(file), "." + path.basename(file) + "." + process.pid + ".tmp")
  try {
    fs.writeFileSync(tmp, data, { flag: "wx", mode: 0o644 })
    fs.renameSync(tmp, file)
  } catch (e) {
    fs.rmSync(tmp, { force: true })
    die("could not write " + file + ": " + e.code)
  }
}

const EXTENSIONS = ["png", "svg", "jpg", "webp", "ico", "gif"]
function storedIcons(id) {
  return EXTENSIONS.map(e => path.join(ICONS, id + "." + e)).filter(f => stat(f)?.isFile())
}

// ── questions ───────────────────────────────────────────────────────────

function ui(fn, args, input) {
  const r = spawnSync("bash", [path.join(ROOT, "bin/nagi-ui.sh"), "ui_" + fn, ...args],
    { stdio: [input === undefined ? "inherit" : "pipe", "pipe", "inherit"], input, encoding: "utf8", maxBuffer: 1 << 26 })
  if (r.status !== 0) throw new Stop(r.status === null ? CANCELLED : r.status)
  return r.stdout.replace(/\n$/, "")
}

const tty = process.stdout.isTTY && !process.env.NO_COLOR
const dim = t => tty ? t.split("\n").map(l => l && "\x1b[2m" + l + "\x1b[0m").join("\n") : t
const bold = t => tty ? "\x1b[1m" + t + "\x1b[0m" : t

function header(verb, kind) { say(bold("凪  " + verb + " › " + KINDS[kind].title) + "\n") }

// asks until the answer is good; a value from the command line is not asked again: it is good or it ends
function ask(given, label, value, placeholder, check) {
  if (given !== undefined) return check(given)
  for (;;) {
    const answer = ui("input", [label, value || "", placeholder || ""])
    try { return check(answer) } catch (e) {
      if (!(e instanceof Stop) || e.status !== 1) throw e
      say(e.message)
      value = answer.replace(new RegExp(CONTROL, "g"), "")
    }
  }
}

// ── the web ─────────────────────────────────────────────────────────────

// → { data, url } (url: where it ended), or null. connect, total: how long it may take, in seconds
function fetch(url, tmp, [connect, total] = [5, 12]) {
  const file = path.join(tmp, "body")
  fs.rmSync(file, { force: true })
  const r = spawnSync("curl", ["-fsSL", "--proto", "=http,https", "--proto-redir", "=http,https", "--max-redirs", "8",
    "--connect-timeout", String(connect), "--max-time", String(total), "--max-filesize", "8388608", "-A", "Mozilla/5.0", "-o", file,
    "-w", "%{url_effective}", "--", url], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
  if (r.signal === "SIGINT") throw new Stop(CANCELLED)
  if (r.status !== 0 || !stat(file)?.isFile()) return null
  return { data: fs.readFileSync(file), url: r.stdout.trim() || url }
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", middot: "·", ndash: "–", mdash: "—", bull: "•", raquo: "»", laquo: "«" }
const decode = t => t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ""
})

export function pageTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  if (!m) return ""
  return decode(m[1]).replace(/\s+/g, " ").replace(new RegExp(CONTROL, "g"), "").trim().slice(0, 60).trim()
}

// the site's apple-touch-icon, the largest it says; "" when it names none
export function touchIcon(html, base) {
  let best = "", size = -1
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const attr = name => {
      const m = tag.match(new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"))
      return m ? decode(m[1] ?? m[2] ?? m[3]) : ""
    }
    if (!/(^|\s)apple-touch-icon(-precomposed)?(\s|$)/i.test(attr("rel")) || !attr("href")) continue
    const n = parseInt(attr("sizes"), 10) || 0
    if (n <= size) continue
    try {
      const u = new URL(attr("href"), base)
      if (u.protocol === "https:" || u.protocol === "http:") { best = u.href; size = n }
    } catch (e) { /* not an address */ }
  }
  return best
}

// by its first bytes, not by its name
export function pictureType(data) {
  const hex = data.subarray(0, 12).toString("hex")
  if (hex.startsWith("89504e470d0a1a0a")) return "png"
  if (hex.startsWith("ffd8ff")) return "jpg"
  if (hex.startsWith("47494638")) return "gif"
  if (hex.startsWith("52494646") && hex.slice(16) === "57454250") return "webp"
  if (hex.startsWith("00000100")) return "ico"
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(data.subarray(0, 4096).toString("utf8").replace(/^\ufeff/, ""))) return "svg"
  return ""
}

function picture(url, tmp, times) {
  const got = fetch(url, tmp, times)
  const type = got && pictureType(got.data)
  return type ? { data: got.data, type } : null
}

// what was typed for an icon: nothing, a name of the icon theme, a file or an address
function iconFrom(ref, fallback, tmp) {
  const text = checkText("The icon", ref).trim()
  if (!text) return { name: fallback }
  if (/^https?:\/\//i.test(text)) {
    say("Getting the icon…")
    const got = fetch(webUrl(text), tmp)
    if (!got) die("Could not get " + text)
    const type = pictureType(got.data)
    return type ? { data: got.data, type } : die("That link is not a picture: " + text + "\nOn the site, copy the link of the PNG or SVG itself.")
  }
  if (/^(~?\/|\.{1,2}\/)/.test(text) || text.includes("/")) {
    const file = path.resolve(text.replace(/^~(?=\/)/, HOME))
    let data
    try {
      if (fs.statSync(file).size > 8388608) die("Too big for an icon: " + text)
      data = fs.readFileSync(file)
    } catch (e) { if (e instanceof Stop) throw e; die("Could not read " + text) }
    const type = pictureType(data)
    return type ? { data, type } : die("Not a picture: " + text)
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(text)) die("Not an icon's name: " + text)
  return { name: text }
}

// The one icon Nagi looks for in a service that is not the app's: a terminal program has no site
// to ask. Dashboard Icons (homarr-labs), by the program's name alone: never its folder, the
// arguments or the rest of the command
const ICON_SITE = "https://dashboardicons.com"
const NOT_AN_APP = /^((ba|z|fi|da|k|mk|c|tc|a|pw)?sh|nu|elvish|xonsh|env|sudo|doas|exec|command|nohup|time)$/

export function iconUrl(prog) {
  const base = path.basename(prog)
  const name = base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
  return !name || NOT_AN_APP.test(base) ? "" : "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/" + name + ".png"
}

// Icon, the last question of both: suggested (a picture found already) is what Enter takes
function askIcon(kind, suggested, prog, tmp) {
  const empty = { tui: "the terminal icon", webapp: "a globe" }[kind]
  say("\n" + bold("Icon"))
  if (suggested) {
    say(`  Found “${path.basename(prog)}” in Dashboard Icons (${ICON_SITE}). Enter uses it.\n`)
    say("  Or paste here the link of another PNG or SVG.")
    say(dim(`  Also works: a file (~/icon.png) or an icon theme name (docker)\n  For ${empty}: ${KINDS[kind].icon}\n`))
  } else {
    say(`  1. Open ${ICON_SITE} and search for the app\n  2. Copy the link of the PNG or SVG\n  3. Paste it here\n`)
    say(dim(`  Also works: a file (~/icon.png) or an icon theme name (docker)\n  Empty: ${empty}\n`))
  }
  return ask(undefined, "Link", "", suggested ? "Enter: the one found" : "", raw => suggested && !raw.trim() ? suggested : iconFrom(raw, KINDS[kind].icon, tmp))
}

// ── browsers ────────────────────────────────────────────────────────────

const CHROMIUM = /(^|[^a-z])(chromium|google-chrome|chrome|brave|microsoft-edge|msedge|vivaldi|opera|helium|thorium|cromite)/i

function desktopEntry(id) {
  const dirs = process.env.NAGI_APP_DIRS ? process.env.NAGI_APP_DIRS.split(":")
    : [DATA, ...(process.env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(":")]
  for (const d of dirs.filter(Boolean)) {
    try { return entryKeys(fs.readFileSync(path.join(d, "applications", id + ".desktop"), "utf8")) } catch (e) { /* the next */ }
  }
  return null
}

// an Exec key's words, without its field codes (%U…)
export function execWords(exec) {
  const out = []
  for (const m of exec.matchAll(/"((?:[^"\\]|\\.)*)"|(\S+)/g)) {
    if (m[2] !== undefined && /^%[a-zA-Z]$/.test(m[2])) continue
    out.push((m[1] !== undefined ? m[1].replace(/\\(.)/g, "$1") : m[2]).replace(/%%/g, "%"))
  }
  return out
}

// the default browser when it is a Chromium, else Chromium itself, else Brave: { id, words } or null
function webBrowser() {
  const own = spawnSync(path.join(ROOT, "bin/nagi"), ["default-app", "browser"], { encoding: "utf8" }).stdout.trim().replace(/\.desktop$/, "")
  for (const id of [own, "chromium", "org.chromium.Chromium", "brave-browser"]) {
    if (!id || !/^[A-Za-z0-9._ -]+$/.test(id)) continue
    const words = execWords(desktopEntry(id)?.Exec || "")
    // a web app of another browser (chrome-…-Default) is not a browser
    if (words.length && !words.some(w => w.startsWith("--app")) && (CHROMIUM.test(id) || CHROMIUM.test(path.basename(words[0])))) return { id, words }
  }
  return null
}

const NO_BROWSER = "web apps need Chromium or a browser based on it: nagi install package chromium"

// the app id Chromium gives an --app window: the prefix, the host, "_", the path (what a file's
// name can't have becomes _), the profile
export function webappClass(url, browser) {
  const u = new URL(url)
  const prefix = /brave/i.test(browser) ? "brave" : /edge/i.test(browser) ? "msedge" : /vivaldi/i.test(browser) ? "vivaldi" : "chrome"
  const app = (u.hostname + "_" + u.pathname).replace(/["*/:<>?\\|]/g, "_").replace(/^[\s.]|[\s.]$/g, "_")
  return prefix + "-" + app + "-Default"
}

// ── install ─────────────────────────────────────────────────────────────

// the file of a name; one of Nagi's already there is replaced only on a yes
function place(kind, name) {
  const id = "nagi-" + kind + "-" + slug(name)
  const file = path.join(APPS, id + ".desktop")
  const st = stat(file)
  if (st) {
    const old = own(file, kind)
    if (!old) die(file + (st.isSymbolicLink() ? " is a link" : " is there and is not Nagi's") + ": not replaced")
    ui("confirm", [`Replace the ${KINDS[kind].noun} “${old.name}” there is?`, "Replace"])
  }
  return { id, file }
}

function store({ kind, id, file, name, comment, exec, icon, wmClass, extra }) {
  let iconValue = icon.name
  const before = storedIcons(id)
  if (icon.data) {
    iconValue = path.join(ICONS, id + "." + icon.type)
    writeFile(iconValue, icon.data)
  }
  const lines = [["Type", "Application"], ["Name", name], ["Comment", comment], ["Exec", exec], ["Icon", iconValue],
    ["Terminal", "false"], ["StartupNotify", "false"], ["StartupWMClass", wmClass], [KEY, kind], ...extra]
  for (const [k, v] of lines) checkText(k, v)
  writeFile(file, "[Desktop Entry]\n" + lines.map(([k, v]) => k + "=" + entryValue(v) + "\n").join(""))
  for (const f of before) if (f !== iconValue) fs.rmSync(f, { force: true })
  say(`\nAdded “${name}”: it is in the launcher, and can be pinned to the dock.`)
}

// the program a command starts: past VAR=value, "~/" opened; "" when it is not a plain word
export function program(command) {
  for (const w of command.trim().split(/\s+/)) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) continue
    return /^[A-Za-z0-9_@%+.,:/~-]+$/.test(w) ? w.replace(/^~(?=\/)/, HOME) : ""
  }
  return ""
}
const found = prog => {
  const r = spawnSync("bash", ["-c", "command -v -- \"$1\"", "bash", prog], { encoding: "utf8" })
  return r.status === 0 ? r.stdout.trim() : ""
}
const packages = (...args) => spawnSync(path.join(ROOT, "bin/nagi-packages"), args, { stdio: "inherit" })

function installTui([givenCommand, givenName]) {
  const command = ask(givenCommand, "Command", "", "btop", raw => {
    const text = checkText("The command", raw).trim()
    if (!text) die("The command is empty")
    const prog = program(text)
    if (prog && !found(prog)) {
      if (!/^[A-Za-z0-9@_+][A-Za-z0-9@._+-]*$/.test(prog) || packages("_in-repos", prog).status !== 0)
        die(`“${prog}” is not installed, and the repositories have no package with that name`)
    }
    return text
  })
  const prog = program(command)
  if (prog && !found(prog)) {
    say(`“${prog}” is not installed, but the repositories have it.\n`)
    const r = packages("install", "package", prog)
    if (r.status !== 0) throw new Stop(r.status === null ? CANCELLED : r.status)
    if (!found(prog)) die(`the package “${prog}” has no program with that name: no shortcut was made`)
    say("")
  }
  const name = ask(givenName, "Name", prog ? path.basename(prog) : "", "btop", checkName)
  const { id, file } = place("tui", name)
  const windowed = ui("choose", ["Window", "Float", "Tile"]).toLowerCase()
  if (windowed !== "float" && windowed !== "tile") throw new Stop(CANCELLED)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nagi-icon-"))
  try {
    const url = prog && iconUrl(prog)
    if (url) say("Looking for its icon…")
    const icon = askIcon("tui", url && picture(url, tmp, [2, 4]), prog, tmp)
    // no part of an app id starts with a digit
    const appId = "org.nagi.tui." + windowed + "." + slug(name).replace(/^(?=\d)/, "_")
    store({ kind: "tui", id, file, name, icon, comment: "Terminal program", wmClass: appId,
      // the command is not in Exec: Quickshell leaves a quoted %% as it is
      exec: "nagi launch tui " + id, extra: [["X-Nagi-Command", command]] })
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

function installWebapp([givenUrl, givenName]) {
  const browser = webBrowser()
  if (!browser) die(NO_BROWSER)
  const url = ask(givenUrl, "Address", "", "https://example.com", webUrl)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nagi-icon-"))
  try {
    say("Looking at the site…")
    const page = fetch(url, tmp)
    const html = page ? page.data.subarray(0, 1 << 20).toString("utf8") : ""
    if (!page) say("The site did not answer: check the address.")
    const name = ask(givenName, "Name", pageTitle(html) || new URL(url).hostname.replace(/^www\./, ""), "", checkName)
    const { id, file } = place("webapp", name)
    let base = url
    try { base = webUrl(page?.url || url) } catch (e) { /* where it ended is no address: the one asked for */ }
    const named = touchIcon(html, base)
    const icon = (named && picture(named, tmp)) || (page && picture(new URL("/apple-touch-icon.png", base).href, tmp))
      || askIcon("webapp", null, "", tmp)
    store({ kind: "webapp", id, file, name, icon, comment: "Web app: " + new URL(url).hostname, wmClass: webappClass(url, browser.id),
      exec: "nagi launch webapp " + execArg(url), extra: [["X-Nagi-Url", url]] })
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

// ── remove ──────────────────────────────────────────────────────────────

function remove(kind, names) {
  const { title, noun } = KINDS[kind]
  const all = shortcuts(kind)
  if (!all.length && !names.length) return say(`No ${noun} was added with nagi install ${kind}.`)
  let chosen
  const missing = []
  if (names.length) {
    chosen = []
    for (const n of names) {
      const hit = all.find(s => s.id === n) || all.find(s => s.name === n) || all.find(s => s.name.toLowerCase() === n.toLowerCase())
      if (hit) { if (!chosen.includes(hit)) chosen.push(hit) } else missing.push(n)
    }
  } else {
    const lines = all.map((s, i) => [i, s.name.padEnd(32), s.command || s.url].join("\t").replace(/[\r\n]/g, " ")).join("\n")
    const out = ui("pick", ["凪  Remove › " + title, "remove", "--name=2", "--delimiter=\t", "--with-nth=2..", "--nth=1..", "--tabstop=2"], lines + "\n")
    chosen = out.split("\n").map(l => all[parseInt(l, 10)]).filter(Boolean)
  }
  for (const n of missing) say(`No ${noun} of Nagi's is called “${n.replace(new RegExp(CONTROL, "g"), "?")}”.`)
  if (!chosen.length) throw new Stop(1)
  for (const s of chosen) say("    " + s.name)
  say("")
  ui("confirm", ["--danger", `Remove ${chosen.length === 1 ? "this " + noun : chosen.length + " " + noun + "s"}?`, "Remove"])
  for (const s of chosen) {
    // what was listed may have changed while the question was open
    if (!own(s.file, kind)) { say(`${s.file} is not Nagi's any more: left there`); continue }
    fs.unlinkSync(s.file)
    for (const f of storedIcons(s.id)) fs.unlinkSync(f)
  }
  say(`Removed (${chosen.length})`)
  for (const s of chosen) say("    " + s.name)

  if (kind === "tui") {
    const used = new Set(shortcuts("tui").map(s => program(s.command)))
    const owners = new Set()
    for (const prog of new Set(chosen.map(s => program(s.command)))) {
      const file = prog && !used.has(prog) && !/^(ba|z|fi)?sh$|^env$|^sudo$/.test(path.basename(prog)) && found(prog)
      if (!file || file[0] !== "/") continue
      const r = spawnSync(path.join(ROOT, "bin/nagi-packages"), ["_owner", file], { encoding: "utf8" })
      const pkg = r.stdout.trim()
      if (r.status === 0 && pkg && !pkg.includes("\n")) owners.add(pkg)
    }
    if (owners.size) {
      say(`\n${owners.size === 1 ? "The program is" : "The programs are"} still installed. To keep ${owners.size === 1 ? "it" : "them"}, choose Cancel.\n`)
      // the shortcuts are gone whatever is answered here
      packages("remove", "package", ...owners)
    }
  }
  if (missing.length) throw new Stop(1)
}

// ── main ────────────────────────────────────────────────────────────────

function main([verb, kind, ...rest]) {
  if (verb === "_tui" && kind && !rest.length) {
    const s = /^nagi-tui-[a-z0-9-]+$/.test(kind) && own(path.join(APPS, kind + ".desktop"), "tui")
    if (!s || !s.command || !/^org\.nagi\.tui\.(float|tile)\.[a-z0-9_-]+$/.test(s.wmClass)) die("no TUI of Nagi's called " + kind)
    return say(JSON.stringify([s.wmClass, s.command]))
  }
  if (verb === "_kind" && kind && !rest.length) {
    const file = path.resolve(kind)
    const mine = path.dirname(file) === path.resolve(APPS) && Object.keys(KINDS).find(k => own(file, k))
    return mine ? say(mine) : die("not a shortcut of Nagi's")
  }
  if (verb === "_browser" && kind && !rest.length) {
    // Quickshell hands over the %% of an Exec key as it is; an address never has one before two digits
    const url = webUrl(kind.replace(/%%(?=[0-9a-f]{2})/gi, "%")), browser = webBrowser()
    if (!browser) die(NO_BROWSER)
    return say(JSON.stringify([...browser.words, "--app=" + url]))
  }
  const usage = "usage: nagi install tui [command] [name] | nagi install webapp [url] [name] | nagi remove tui|webapp [name…]"
  if (!["install", "remove"].includes(verb) || !Object.hasOwn(KINDS, kind || "") || (verb === "install" && rest.length > 2)) die(usage)
  header(verb === "install" ? "Install" : "Remove", kind)
  if (verb === "remove") return remove(kind, rest)
  return kind === "tui" ? installTui(rest) : installWebapp(rest)
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try { main(process.argv.slice(2)) } catch (e) {
    if (!(e instanceof Stop)) throw e
    if (e.message) console.error("nagi: " + e.message)
    else if (e.status === CANCELLED) say("Cancelled.")
    process.exitCode = e.status
  }
}
