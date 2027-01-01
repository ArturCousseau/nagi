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
// Exit: 0 done, 1 an error, 130 cancelled. In a terminal the questions of install are one form
// (bin/nagi-form.mjs); the search, the question of remove, and everything without a terminal: bin/nagi-ui.sh (fzf, gum).
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { fileURLToPath } from "node:url"
import { CHROMIUM } from "./nagi-apps-lib.mjs"
import { BACK, runForm } from "./nagi-form.mjs"
import { interactive } from "./nagi-look.mjs"
import { ending, finale, say, title as heading } from "./nagi-setup-lib.mjs"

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

const titleOf = (verb, kind) => verb + " › " + KINDS[kind].title
// in a terminal the form, the search or the page has it
function header(verb, kind) { if (!live()) say(bold("凪  " + titleOf(verb, kind)) + "\n") }
const live = () => interactive()

// The questions, in both places. The form, in a terminal; gum and plain lines without one (a pipe, the tests), where
// there is no going back. ask() goes on until `check` takes the answer; a value from the command line is not asked
// again: it is good or it ends
const OK = raw => raw
const plainIo = {
  async ask(id, label, { given, value, placeholder, help, check = OK }) {
    if (given !== undefined) return check(given)
    if (help) for (const l of help.plain) say(l)
    for (;;) {
      const answer = ui("input", [label, value || "", placeholder || ""])
      try { return await check(answer) } catch (e) {
        if (!(e instanceof Stop) || e.status !== 1) throw e
        say(e.message)
        value = answer.replace(new RegExp(CONTROL, "g"), "")
      }
    }
  },
  async choose(id, label, names) { return ui("choose", [label, ...names]) },
  async confirm(question, yes) { ui("confirm", [question, yes]) },
  async busy(text, f) { say(text); return f() },
  outside(text, f) { say(text + "\n"); const r = f({}); say(""); return r },
  note: say, set() {},
}
const formIo = form => ({
  async ask(id, label, { given, value, placeholder, help, check = OK, shown = OK, back }) {
    if (given !== undefined) {
      const good = await check(given)
      form.set(id, shown(good, given))
      return good
    }
    for (;;) {
      const answer = await form.ask(id, { value, placeholder, help: help?.lines, back })
      if (answer === BACK) return BACK
      try {
        const good = await check(answer)
        form.set(id, shown(good, answer))
        return good
      } catch (e) {
        if (!(e instanceof Stop) || e.status !== 1) throw e
        form.wrong(e.message)
        value = answer
      }
    }
  },
  choose: (id, label, names, { back } = {}) => form.choose(id, names, { back }),
  async confirm(question, yes) { if (!await form.confirm(question, yes)) throw new Stop(CANCELLED) },
  busy: (text, f) => form.busy(text, f),
  outside: (text, f) => form.outside(() => f({ NAGI_SAID: text })),
  note: text => form.note(text), set: (id, text) => form.set(id, text),
})

// the questions one after the other. Each: async back => BACK, "none" (nothing was asked) or anything else.
// back: there is an earlier one to go to
async function inOrder(steps) {
  const asked = []
  for (let i = 0; i < steps.length;) {
    const r = await steps[i](asked.length > 0)
    if (r === BACK) { i = asked.pop(); continue }
    if (r !== "none") asked.push(i)
    i++
  }
}

// what `questions` finds out, with the form or without it, then `done` with the terminal as it was
async function answered(kind, phrase, fields, questions, done) {
  if (!live()) return done(await questions(plainIo))
  const { status, value, said } = await runForm({ title: titleOf("Install", kind), phrase, fields, last: "add" }, form => questions(formIo(form)))
  if (status !== "done") throw new Stop(CANCELLED)
  let text
  const lines = []
  try { text = done(value, lines) } catch (e) { heading(titleOf("Install", kind)); say(""); throw e }
  say("")
  finale(titleOf("Install", kind), false, () => {
    say("  " + phrase)
    say("")
    const at = Math.max(...fields.map(f => f.label.length)) + 2
    for (const f of fields) if (said[f.id] !== undefined) say("  ✓ " + f.label.padEnd(at) + said[f.id])
    say("")
    ending(true)
    for (const l of lines) say("  " + l)
  })
  return text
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
async function iconFrom(io, ref, fallback, tmp) {
  const text = checkText("The icon", ref).trim()
  if (!text) return { name: fallback }
  if (/^https?:\/\//i.test(text)) {
    const address = webUrl(text)
    const got = await io.busy("Getting the icon…", () => fetch(address, tmp))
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
function askIcon(io, kind, suggested, prog, tmp, back) {
  const empty = { tui: "the terminal icon", webapp: "a globe" }[kind], icon = KINDS[kind].icon
  const lines = suggested
    ? [`Found “${path.basename(prog)}” in Dashboard Icons (${ICON_SITE}). Enter uses it.`, "", "Or paste here the link of another PNG or SVG."]
    : [`1. Open ${ICON_SITE} and search for the app`, "2. Copy the link of the PNG or SVG", "3. Paste it here"]
  const also = ["Also works: a file (~/icon.png) or an icon theme name (docker)", suggested ? `For ${empty}: ${icon}` : `Empty: ${empty}`]
  const text = list => list.map(l => l && "  " + l).join("\n")
  const plain = ["\n" + bold("Icon"), ...(suggested ? [text(lines.slice(0, 2)), text(lines.slice(2))] : [text(lines) + "\n"]), dim(text(also) + "\n")]
  return io.ask("icon", "Link", { placeholder: suggested ? "Enter: the one found" : "", help: { plain, lines: [...lines, "", ...also] }, back,
    check: raw => suggested && !raw.trim() ? suggested : iconFrom(io, raw, icon, tmp),
    shown: (found, raw) => raw.trim() || (suggested ? "the one found" : empty) })
}

// ── browsers ────────────────────────────────────────────────────────────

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
async function place(io, kind, name) {
  const id = "nagi-" + kind + "-" + slug(name)
  const file = path.join(APPS, id + ".desktop")
  const st = stat(file)
  if (st) {
    const old = own(file, kind)
    if (!old) die(file + (st.isSymbolicLink() ? " is a link" : " is there and is not Nagi's") + ": not replaced")
    await io.confirm(`Replace the ${KINDS[kind].noun} “${old.name}” there is?`, "Replace")
  }
  return { id, file }
}

// told: where what was done goes, in a terminal
function store({ kind, id, file, name, comment, exec, icon, wmClass, extra }, told) {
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
  const added = `Added “${name}”: it is in the launcher, and can be pinned to the dock.`
  if (told) told.push(added); else say("\n" + added)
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
// extra: NAGI_SAID, what this one has to say before the page of that one covers it
const packages = (args, extra) => spawnSync(path.join(ROOT, "bin/nagi-packages"), args, { stdio: "inherit", env: { ...process.env, ...extra } })

// what is asked is in `said`; going back asks again, with the answer there was
async function installTui([givenCommand, givenName]) {
  const fields = [{ id: "command", label: "Command" }, { id: "name", label: "Name" }, { id: "window", label: "Window", waits: "Float or Tile" }, { id: "icon", label: "Icon", waits: "its own, if there is one" }]
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nagi-icon-"))
  const questions = async io => {
    const said = {}
    let found_ = null, looked = ""
    const command = async back => {
      const text = await io.ask("command", "Command", { given: givenCommand, value: said.command, placeholder: "btop", back, check: raw => {
        const text = checkText("The command", raw).trim()
        if (!text) die("The command is empty")
        const prog = program(text)
        if (prog && !found(prog)) {
          if (!/^[A-Za-z0-9@_+][A-Za-z0-9@._+-]*$/.test(prog) || packages(["_in-repos", prog]).status !== 0)
            die(`“${prog}” is not installed, and the repositories have no package with that name`)
        }
        return text
      } })
      if (text === BACK) return BACK
      if (text !== said.command) said.name = ""
      said.command = text
      const prog = said.prog = program(text)
      if (prog && !found(prog)) {
        const r = await io.outside(`“${prog}” is not installed, but the repositories have it.`, extra => packages(["install", "package", prog], extra))
        if (r.status !== 0) throw new Stop(r.status === null ? CANCELLED : r.status)
        if (!found(prog)) die(`the package “${prog}” has no program with that name: no shortcut was made`)
      }
      return givenCommand === undefined ? text : "none"
    }
    const name = async back => {
      const text = await io.ask("name", "Name", { given: givenName, value: said.name || (said.prog ? path.basename(said.prog) : ""), placeholder: "btop", back, check: checkName })
      if (text === BACK) return BACK
      said.name = text
      Object.assign(said, await place(io, "tui", text))
      return givenName === undefined ? text : "none"
    }
    const windowed = async back => {
      const answer = await io.choose("window", "Window", ["Float", "Tile"], { back })
      if (answer === BACK) return BACK
      said.windowed = answer.toLowerCase()
      if (said.windowed !== "float" && said.windowed !== "tile") throw new Stop(CANCELLED)
    }
    const icon = async back => {
      const url = said.prog && iconUrl(said.prog)
      if (looked !== url) {
        looked = url
        found_ = url ? await io.busy("Looking for its icon…", () => picture(url, tmp, [2, 4])) : null
      }
      said.icon = await askIcon(io, "tui", found_, said.prog, tmp, back)
      return said.icon
    }
    await inOrder([command, name, windowed, icon])
    return said
  }
  try {
    await answered("tui", "Let's make a terminal program into an app.", fields, questions, (said, lines) => {
      const { id, file, name, icon, command, windowed } = said
      // no part of an app id starts with a digit
      const appId = "org.nagi.tui." + windowed + "." + slug(name).replace(/^(?=\d)/, "_")
      store({ kind: "tui", id, file, name, icon, comment: "Terminal program", wmClass: appId,
        // the command is not in Exec: Quickshell leaves a quoted %% as it is
        exec: "nagi launch tui " + id, extra: [["X-Nagi-Command", command]] }, lines)
    })
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

async function installWebapp([givenUrl, givenName]) {
  const browser = webBrowser()
  if (!browser) die(NO_BROWSER)
  const fields = [{ id: "url", label: "Address" }, { id: "name", label: "Name" }, { id: "icon", label: "Icon", waits: "the site's own, if it has one" }]
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nagi-icon-"))
  const questions = async io => {
    const said = {}
    let page = null, html = "", looked = ""
    const address = async back => {
      const url = await io.ask("url", "Address", { given: givenUrl, value: said.url, placeholder: "https://example.com", back, check: webUrl })
      if (url === BACK) return BACK
      said.url = url
      if (looked !== url) {
        looked = url
        said.name = ""
        io.note("")
        page = await io.busy("Looking at the site…", () => fetch(url, tmp))
        html = page ? page.data.subarray(0, 1 << 20).toString("utf8") : ""
        if (!page) io.note("The site did not answer: check the address.")
      }
      return givenUrl === undefined ? url : "none"
    }
    const name = async back => {
      const text = await io.ask("name", "Name", { given: givenName, value: said.name || pageTitle(html) || new URL(said.url).hostname.replace(/^www\./, ""), back, check: checkName })
      if (text === BACK) return BACK
      said.name = text
      Object.assign(said, await place(io, "webapp", text))
      return givenName === undefined ? text : "none"
    }
    const icon = async back => {
      let base = said.url
      try { base = webUrl(page?.url || said.url) } catch (e) { /* where it ended is no address: the one asked for */ }
      const named = touchIcon(html, base)
      const its = page && await io.busy("Looking for its icon…", () => (named && picture(named, tmp)) || picture(new URL("/apple-touch-icon.png", base).href, tmp))
      if (its) {
        io.set("icon", "the site's own")
        said.icon = its
        return "none"
      }
      said.icon = await askIcon(io, "webapp", null, "", tmp, back)
      return said.icon
    }
    await inOrder([address, name, icon])
    return said
  }
  try {
    await answered("webapp", "Let's make a site into an app.", fields, questions, ({ id, file, name, icon, url }, lines) =>
      store({ kind: "webapp", id, file, name, icon, comment: "Web app: " + new URL(url).hostname, wmClass: webappClass(url, browser.id),
        exec: "nagi launch webapp " + execArg(url), extra: [["X-Nagi-Url", url]] }, lines))
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

// ── remove ──────────────────────────────────────────────────────────────

function remove(kind, names) {
  const { title, noun } = KINDS[kind]
  const all = shortcuts(kind), page = live(), put = page ? t => say(t && "  " + t) : say
  if (page && (names.length || !all.length)) process.stdout.write("\n")
  if (!all.length && !names.length) return put(`No ${noun} was added with nagi install ${kind}.`)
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
  for (const n of missing) put(`No ${noun} of Nagi's is called “${n.replace(new RegExp(CONTROL, "g"), "?")}”.`)
  if (!chosen.length) throw new Stop(1)
  const question = `Remove ${chosen.length === 1 ? "this " + noun : chosen.length + " " + noun + "s"}?`
  if (page) {
    const r = spawnSync("bash", [path.join(ROOT, "bin/nagi-ui.sh"), "ui_ask_lines", "--danger", "凪  " + titleOf("Remove", kind), "Ready to remove.", question, "Remove", ...chosen.map(s => "    " + s.name)], { stdio: "inherit" })
    if (r.status !== 0) throw new Stop(r.status === null ? CANCELLED : r.status)
  } else {
    for (const s of chosen) say("    " + s.name)
    say("")
    ui("confirm", ["--danger", question, "Remove"])
  }
  for (const s of chosen) {
    // what was listed may have changed while the question was open
    if (!own(s.file, kind)) { put(`${s.file} is not Nagi's any more: left there`); continue }
    fs.unlinkSync(s.file)
    for (const f of storedIcons(s.id)) fs.unlinkSync(f)
  }
  if (page) say("")
  ending(!missing.length)
  put(`Removed (${chosen.length})`)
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
      const still = `${owners.size === 1 ? "The program is" : "The programs are"} still installed. To keep ${owners.size === 1 ? "it" : "them"}, choose Cancel.`
      if (!page) say("\n" + still + "\n")
      // the shortcuts are gone whatever is answered here
      packages(["remove", "package", ...owners], { NAGI_LOGO: "1", ...(page ? { NAGI_SAID: still } : {}) })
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
  try { await main(process.argv.slice(2)) } catch (e) {
    if (!(e instanceof Stop)) throw e
    if (e.message && live() && ["install", "remove"].includes(process.argv[2])) {
      ending(false, false)
      for (const l of e.message.split("\n")) say("  " + l)
    } else if (e.message) console.error("nagi: " + e.message)
    else if (e.status === CANCELLED) say("Cancelled.")
    process.exitCode = e.status
  }
}
