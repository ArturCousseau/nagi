// The machine of the nagi apps tests (apps*.test.mjs), on the fake system: the packages of the list are the
// fake's, their desktop entries go to a temporary folder. Never the real pacman, sudo, xdg-mime.
import "../env-guard.mjs"
import { assertFakes, fakeBin } from "../fake-guard.mjs"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync, symlinkSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { terminal } from "../terminal.mjs"

export const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
export const nagi = join(repo, "bin/nagi")
export const { types, apps } = JSON.parse(readFileSync(join(repo, "default/nagi/apps.json"), "utf8"))
export const app = name => apps.find(a => a.name === name)
export const id = name => app(name).desktop
export const MIME = { files: ["inode/directory"], editor: ["text/plain"], image: ["image/png"], pdf: ["application/pdf"], video: ["video/mp4"], audio: ["audio/mpeg"], terminal: [],
  browser: ["x-scheme-handler/http", "x-scheme-handler/https"] }
const HELPERS = join(repo, "tests/fake-bin")

// the fake's packages: the list's (what the repositories lack only in the AUR), VS Code with no text/plain, as the real one
const entry = a => ({ package: a.package, desktop: { id: a.desktop, name: a.name, mime: a.name === "VS Code" ? ["application/x-code-oss-workspace"] : MIME[a.type],
  categories: a.type === "terminal" ? "System;TerminalEmulator;" : "", exec: "sh" } })

export function setup(t, { installed = [], defaults = {}, browser = "", helper = true, edit = () => {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-apps-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const home = join(dir, "home"), fake = join(dir, "fake"), data = join(dir, "data"), config = join(home, ".config"), state = join(dir, "state")
  for (const d of [home, fake, join(dir, "run"), join(data, "applications"), join(dir, "share")]) mkdirSync(d, { recursive: true })
  const answers = join(dir, "answers.json")
  const env = { PATH: [fakeBin, process.env.PATH].join(":"), HOME: home, XDG_CONFIG_HOME: config, XDG_DATA_HOME: join(home, ".local/share"), XDG_DATA_DIRS: join(dir, "share"),
    XDG_STATE_HOME: join(home, ".local/state"), XDG_RUNTIME_DIR: join(dir, "run"), NAGI_CONFIG_DIR: join(config, "nagi"), NAGI_STATE_DIR: state,
    NAGI_FAKE_SYSTEM: fake, NAGI_APP_DIRS: data, NAGI_SYSROOT: join(dir, "root"), NAGI_FAKE_ANSWERS: answers, LANG: "C.UTF-8",
    NAGI_FAKE_TERMINAL_ID: installed.includes("Ghostty") ? G : "none.desktop" }
  assertFakes(env)
  spawnSync("sudo", ["pacman", "-S", "--noconfirm", "--", "yazi"], { env })   // makes the state
  const file = join(fake, "state.json")
  const read = () => JSON.parse(readFileSync(file, "utf8"))
  const change = f => { const s = read(); f(s, s.pkgdb); writeFileSync(file, JSON.stringify(s)) }
  change((s, db) => {
    delete db.installed["zen-browser-bin"]
    db.aur = db.aur.filter(p => p.name !== "zen-browser-bin")
    for (const a of apps) {
      const e = entry(a)
      if (a.source === "repos") db.sync.push({ repo: "extra", name: a.package, version: "1-1", size: 1000000, deps: [], desktop: e.desktop })
      else db.aur.push({ name: a.package, version: "1-1", votes: 8, deps: [], make: [], desktop: e.desktop })
    }
    for (const n of ["gvfs", "xdg-terminal-exec"]) db.sync.push({ repo: "extra", name: n, version: "1-1", size: 1000, deps: [] })
    s.mime = { defaults: {}, browser: "" }
  })
  const repos = installed.map(app).filter(a => a.source === "repos").map(a => a.package), aur = installed.map(app).filter(a => a.source === "aur").map(a => a.package)
  if (repos.length) spawnSync("sudo", ["pacman", "-S", "--noconfirm", "--", ...repos], { env })
  if (aur.length) spawnSync("yay", ["-S", "--noconfirm", ...aur.map(n => "aur/" + n)], { env })
  change((s, db) => {
    if (browser) s.mime.browser = id(browser)
    for (const [k, name] of Object.entries(defaults)) s.mime.defaults[MIME[k][0]] = id(name)
    edit(s, db)
  })
  rmSync(join(fake, "calls.log"), { force: true })
  if (!helper) {
    // a PATH with no yay nor paru: links to the other fakes and to the few real tools it needs
    const bin = join(dir, "bin")
    mkdirSync(bin)
    for (const n of readdirSync(HELPERS)) if (!["yay", "paru", "xdg-terminal-exec"].includes(n)) writeFileSync(join(bin, n), `#!/bin/bash\nexec node "${repo}/tests/fake-system.mjs" ${n} "$@"\n`, { mode: 0o755 })
    for (const n of ["bash", "sh", "node", "env", "dirname", "readlink", "sed", "awk", "grep", "cat", "tail", "head", "basename", "sort", "uname", "wc", "mktemp", "rm", "date", "stat", "mkdir", "tr", "cut", "tee", "fold", "numfmt", "sleep"])
      symlinkSync(spawnSync("sh", ["-c", "command -v " + n], { encoding: "utf8" }).stdout.trim(), join(bin, n))
    writeFileSync(join(bin, "xdg-terminal-exec"), "#!/bin/sh\necho " + env.NAGI_FAKE_TERMINAL_ID + "\n", { mode: 0o755 })
    env.PATH = bin
  }
  const run = (args, given = [], extra) => {
    writeFileSync(answers, JSON.stringify(given))
    const r = spawnSync(nagi, args, { env: { ...env, ...extra }, encoding: "utf8", input: "", timeout: 60000 })
    return { ...r, all: r.stdout + r.stderr, left: JSON.parse(readFileSync(answers, "utf8")) }
  }
  const log = () => existsSync(join(fake, "calls.log")) ? readFileSync(join(fake, "calls.log"), "utf8").trim().split("\n").map(l => JSON.parse(l)) : []
  const calls = () => log().filter(c => c.args).map(c => [c.tool, ...c.args].join(" "))
  const dock = () => JSON.parse(readFileSync(join(config, "nagi/dock.json"), "utf8")).pinned
  const json = () => Object.fromEntries(JSON.parse(run(["apps", "list", "--json"]).stdout).map(x => [x.id, x]))
  return { t, dir, home, config, data, env, run, read, change, log, calls, dock, json }
}

// nagi apps setup in a terminal, answered by what it shows. An answer: an app's id (or its name), "keep" (the
// row the cursor starts on), "none", "yes" / "no" (Chromium for web apps; the summary's Install / Back), "back"
// (Esc), "cancel" (Ctrl+C), a list of ids: marked, those only. → status; seen: each screen, as it was answered;
// stdout: what is left in the terminal
export async function go(s, given, { rows = 30, columns = 110, extra } = {}) {
  const m = terminal(s.t, [nagi, "apps", "setup"], { env: { ...s.env, ...extra }, rows, columns }), { screen } = m, seen = []
  const nameOf = x => apps.find(a => a.desktop === x)?.name || { yes: "Add Chromium", no: "No web apps", none: "None" }[x] || x
  const at = name => screen.lines.findIndex(l => new RegExp("^    [› ] (\\[.\\] )?" + name + "( |$)").test(l))
  const to = async name => {
    assert.ok(at(name) >= 0, name + " is not there:\n" + screen.text)
    while (screen.band !== at(name)) await m.step(screen.band < at(name) ? "down" : "up")
  }
  await m.until(() => screen.frames > 0, "the first screen")
  for (const answer of given) {
    seen.push(screen.text)
    const summary = screen.lines.some(l => /^  .*\S +Summary$/.test(l))
    if (answer === "cancel") { m.send("\x03"); break }
    if (answer === "back") await m.step("esc")
    else if (summary) {
      if (answer === "no") await m.step("right")
      await m.step("enter")
    } else if (Array.isArray(answer)) {
      for (const l of screen.lines) {
        const row = /^    [› ] \[(.)\] (.+?)  /.exec(l)
        if (!row || (row[1] === "✓") === answer.map(nameOf).includes(row[2])) continue
        if (/  (in use|installed)$/.test(l) || row[2] === "Ghostty") continue
        await to(row[2])
        await m.step("space")
      }
      await m.step("enter")
    } else {
      if (answer !== "keep" && !(answer === "none" && at("None") < 0)) await to(nameOf(answer))
      await m.step("enter")
    }
  }
  if (screen.alternate && screen.text.includes("Nothing to change.")) { seen.push(screen.text); m.send("\r") }
  const end = await m.ended()
  assert.ok(end.restored && !screen.alternate && screen.cursor && screen.wrap, "the terminal is back")
  const stdout = m.raw.slice(m.raw.lastIndexOf("\x1b[?1049l") + 8).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replaceAll("\r\n", "\n")
  return { status: end.status, stdout, stderr: stdout, all: stdout + seen.at(-1), seen }
}
export const changing = c => /^sudo|^yay -S |^xdg-mime default|^xdg-settings set|^systemctl/.test(c)
export const G = "com.mitchellh.ghostty.desktop"
export const KEEP = ["keep", "keep", "keep", "keep", "keep", "keep", "keep"]
export const SUGGESTED = [[G], id("Chromium"), id("Nautilus"), id("GNOME Text Editor"), id("Loupe"), id("Papers"), id("Showtime"), id("Decibels")]
export const ALL = { files: "Nautilus", editor: "Zed", image: "Loupe", pdf: "Papers", video: "Showtime", audio: "Decibels" }
export const files = d => readdirSync(d, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => join(e.parentPath, e.name)).sort()
  .map(f => f + " " + statSync(f).mtimeMs + " " + readFileSync(f, "utf8"))
