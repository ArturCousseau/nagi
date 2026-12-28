// The greeter's copy starts (40a2: an import the copy didn't carry left the login screen to
// tuigreet at boot, and nothing here noticed). The copy is made by the installer's own
// functions (install/greeter-files.sh: greeter_copy, greeter_modes) in a temporary folder,
// then greeter_check starts its greeter.qml offscreen with the pretend greetd: no Wayland,
// no Hyprland, nothing of the session (env -i).
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, readFileSync, writeFileSync, chmodSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const repo = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "")
const quickshell = spawnSync("sh", ["-c", "command -v quickshell"], { encoding: "utf8" }).stdout.trim()

const bash = (script, ...args) => spawnSync("bash", ["-c", '. "$1/install/greeter-files.sh"; shift; ' + script, "-", repo, ...args],
  { encoding: "utf8", timeout: 120000 })

// a copy as `nagi greeter install` lays it out
function copy(t) {
  const dir = mkdtempSync(join(tmpdir(), "nagi-greeter-start-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const c = join(dir, "copy")
  const r = bash('greeter_copy "$1" "$2" && greeter_modes "$2"', repo, c)
  assert.equal(r.status, 0, r.stderr)
  return c
}

const check = c => bash('greeter_check "$2" "$1"', repo, c)

test("the installed copy starts: every import it needs is in it, every file readable", { skip: !quickshell && "no quickshell" }, t => {
  const r = check(copy(t))
  assert.equal(r.status, 0, "greeter_check:\n" + r.stdout + r.stderr)
  assert.equal(r.stdout, "")
})

test("the check fails on the 19df4cf break: components/ importing what the copy lacks", { skip: !quickshell && "no quickshell" }, t => {
  const c = copy(t)
  const body = join(c, "shell/components/PanelBody.qml")
  chmodSync(body, 0o644)
  writeFileSync(body, readFileSync(body, "utf8").replace("import qs\n", "import qs\nimport qs.applets\n"))
  const r = check(c)
  assert.equal(r.status, 1)
  assert.match(r.stdout, /module "qs\.applets" is not installed/)
  assert.match(r.stdout, /Type PanelBody unavailable/)
})

test("the check fails on a ReferenceError in what the greeter shows (Settings is not in the copy)", { skip: !quickshell && "no quickshell" }, t => {
  const c = copy(t)
  const border = join(c, "shell/components/SurfaceBorder.qml")
  chmodSync(border, 0o644)
  writeFileSync(border, readFileSync(border, "utf8").replace(/border\.width: .*/, "border.width: Settings.surfaceBorders ? 1 : 0"))
  const r = check(c)
  assert.equal(r.status, 1)
  assert.match(r.stdout, /ReferenceError: Settings is not defined/)
})

test("the check fails on a file or folder the greeter user can't read, and on a link", t => {
  const c = copy(t)
  chmodSync(join(c, "shell/Theme.qml"), 0o640)
  chmodSync(join(c, "branding"), 0o750)
  spawnSync("ln", ["-s", "/nonexistent", join(c, "shell/link")])
  const r = check(c)
  assert.equal(r.status, 1)
  assert.match(r.stdout, /^not readable by the greeter user: shell\/Theme\.qml$/m)
  assert.match(r.stdout, /^not readable by the greeter user: branding$/m)
  assert.match(r.stdout, /^a link in the copy: shell\/link$/m)
})

test("the check fails when the greeter leaves by itself", t => {
  const dir = mkdtempSync(join(tmpdir(), "nagi-greeter-qs-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const qs = join(dir, "quickshell")
  writeFileSync(qs, "#!/bin/sh\necho 'ERROR: Failed to load configuration'\nexit 255\n", { mode: 0o755 })
  const c = copy(t)
  const r = spawnSync("bash", ["-c", '. "$1/install/greeter-files.sh"; greeter_check "$2" "$1"', "-", repo, c],
    { encoding: "utf8", env: { ...process.env, NAGI_QS: qs } })
  assert.equal(r.status, 1)
  assert.match(r.stdout, /^the greeter left by itself \(exit 255\)$/m)
  assert.match(r.stdout, /Failed to load configuration/)
})

// 40a2: the demo held the screen. Without input it leaves by itself: here greeter.demoTimeout
// is 1.5 s in the copy's theme, nothing moves (offscreen, no pointer), and it must exit 0.
// The first try saw HoverHandler's pointChanged arrive with the pointer at rest, forever.
test("the demo leaves by itself after greeter.demoTimeout without input", { skip: !quickshell && "no quickshell" }, t => {
  const c = copy(t)
  const theme = join(c, "themes/nagi-shizuka/theme.json")
  chmodSync(theme, 0o644)
  writeFileSync(theme, readFileSync(theme, "utf8").replace(/"demoTimeout": \d+/, '"demoTimeout": 1500'))
  const dir = mkdtempSync(join(tmpdir(), "nagi-greeter-idle-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  chmodSync(dir, 0o700)
  const started = Date.now()
  const r = spawnSync(quickshell, ["-p", join(c, "shell/greeter.qml")], { encoding: "utf8", timeout: 20000,
    env: { PATH: process.env.PATH, HOME: dir, XDG_RUNTIME_DIR: dir, LANG: "C.UTF-8", QT_QPA_PLATFORM: "offscreen",
      QS_DISABLE_CRASH_HANDLER: "1", NAGI_GREETER_DEMO: "1", NAGI_GREETER_WINDOWED: "1", NAGI_GREETER_STATE: join(dir, "state.json"),
      NAGI_GREETER_PASSWD: join(repo, "default/greeter/demo/passwd"), NAGI_GREETER_SHELLS: join(repo, "default/greeter/demo/shells") } })
  const log = (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, "")
  assert.equal(r.signal, null, "still running after 20 s:\n" + log)
  assert.equal(r.status, 0, log)
  assert.match(log, /greeter demo: leaving \(no input for 2 s\)/)
  assert.ok(Date.now() - started >= 1500)
})

// 44f: the theme the copy shows is its appearance.json's (install/greeter.sh copies appearance.theme)
function themed(t, appearance, { dropAkane = false } = {}) {
  const c = copy(t)
  chmodSync(c, 0o755)
  if (appearance !== null) writeFileSync(join(c, "appearance.json"), JSON.stringify(appearance), { mode: 0o644 })
  if (dropAkane) rmSync(join(c, "themes/nagi-akane"), { recursive: true, force: true })
  const log = join(c, "..", "greeter.log")
  const r = spawnSync("bash", ["-c", '. "$1/install/greeter-files.sh"; greeter_check "$2" "$1"', "-", repo, c],
    { encoding: "utf8", timeout: 120000, env: { ...process.env, NAGI_GREETER_CHECK_LOG: log } })
  assert.equal(r.status, 0, "greeter_check:\n" + r.stdout + r.stderr)
  const text = readFileSync(log, "utf8")
  return { theme: (/greeter: theme (\S+)/.exec(text) || [])[1], text }
}

test("the copy starts in the theme of its appearance.json: Akane, Shizuka, the old id, none", { skip: !quickshell && "no quickshell" }, t => {
  assert.equal(themed(t, { appearance: { theme: "nagi-akane" } }).theme, "nagi-akane")
  assert.equal(themed(t, { appearance: { theme: "nagi-shizuka" } }).theme, "nagi-shizuka")
  assert.equal(themed(t, { appearance: { theme: "nagi-dark" } }).theme, "nagi-shizuka")
  assert.equal(themed(t, {}).theme, "nagi-shizuka")
  assert.equal(themed(t, null).theme, "nagi-shizuka")
})

// 49d: the clock follows the copied clock.format; none: the locale (greeter_check's is C: 24-hour)
test("the greeter's clock: 12h and 24h from appearance.json, else the locale's", { skip: !quickshell && "no quickshell" }, t => {
  const clock = a => (/greeter: clock (.+)/.exec(themed(t, a).text) || [])[1]
  assert.equal(clock({ clock: { format: "12h" } }), "4:45 pm")
  assert.equal(clock({ clock: { format: "24h" } }), "16:45")
  assert.equal(clock({}), "16:45")
})

test("a theme the copy doesn't carry: the greeter falls back to Shizuka, with a warning", { skip: !quickshell && "no quickshell" }, t => {
  const r = themed(t, { appearance: { theme: "nagi-akane" } }, { dropAkane: true })
  assert.equal(r.theme, "nagi-shizuka")
  assert.match(r.text, /asks for theme "nagi-akane", which is not installed/)
})
